/** The host's side of a room: it gives out the seats and says when a match starts. */
import { makeCode } from './code.ts';
import { FLUSH_MS, RoomCore, type Member, type RoomDeps } from './core.ts';
import { parseMessage, PROTOCOL_VERSION, type Message, type Refusal } from './protocol.ts';
import type { Link } from './transport.ts';
import type { Seat } from './types.ts';

export const hostId = (code: string): string => `gravity-web-${code}`;

export interface HostOptions {
  capacity: 2 | 4;
  levelId: string;
  build: string;
  /** Whether the game has this level. Without it, any goes. */
  knowsLevel?: (levelId: string) => boolean;
}

const MAX_NEWCOMERS = 8;
const MAX_CODES = 5;
/** On top of what a guest allows: its offer took a while to get here. */
const OFFER_MARGIN_MS = 5000;

interface Newcomer {
  since: number;
  /** When its link opened, or null. */
  opened: number | null;
}

export class HostRoom extends RoomCore {
  private readonly build: string;
  private readonly knows: (levelId: string) => boolean;
  private newcomers = new Map<Link, Newcomer>();
  private admitted = -Infinity;
  /** Guests whose links to each other are settled. */
  private linked = new Set<Member>();
  private epoch = 0;
  private joins = 0;
  private matchId = 0;
  private codes = 0;
  private attempt = 0;
  private deadline = 0;

  constructor(options: HostOptions, deps: RoomDeps) {
    super('host', deps);
    this.capacity = options.capacity;
    this.levelId = options.levelId;
    this.build = options.build;
    this.knows = options.knowsLevel ?? (() => true);
    this.me = this.member(0, '', 0, 'self');
    this.open();
  }

  private open(): void {
    this.code = makeCode(this.random);
    const id = hostId(this.code);
    this.me!.id = id;
    this.deadline = this.clock.now() + this.timing.connectMs;
    this.endpoint?.close();
    const attempt = this.attempt;
    const codes = this.codes;
    const current = () =>
      this.phase !== 'closed' && this.attempt === attempt && this.codes === codes;
    this.endpoint = this.transport.open(id, {
      ready: () => {
        if (!current()) return;
        this.phase = 'lobby';
        this.publish();
      },
      incoming: (link) => {
        if (current()) this.greet(link);
        else link.close();
      },
      idTaken: () => {
        if (!current()) return;
        if (++this.codes >= MAX_CODES) this.close('broker');
        else this.open();
      },
      noPeer: () => {},
      failed: () => {
        if (current()) this.retry();
      },
      broker: (up) => {
        if (!current()) return;
        // Matches carry on without it; in the lobby nobody new can get in.
        this.problem = up ? null : 'broker';
        this.publish();
      },
    });
    this.publish();
  }

  private retry(): void {
    if (++this.attempt > 1) this.close('broker');
    else this.open();
  }

  /** A connection that has not said who it is yet. */
  private greet(link: Link): void {
    if (this.newcomers.size >= MAX_NEWCOMERS) {
      link.close();
      return;
    }
    const newcomer: Newcomer = { since: this.clock.now(), opened: null };
    this.newcomers.set(link, newcomer);
    const opened = () => {
      newcomer.opened ??= this.clock.now();
    };
    link.listen({
      open: opened,
      packet: () => {},
      down: () => {
        if (this.newcomers.delete(link)) this.lost(newcomer);
      },
      text: (data) => {
        const message = parseMessage(data);
        if (message?.t !== 'hello' || !this.newcomers.delete(link)) return;
        this.admit(link, message);
      },
    });
    if (link.open) opened();
  }

  /** A newcomer was given up. One that never got through is worth telling the host of. */
  private lost({ since, opened }: Newcomer): void {
    // Not a first try that is given up after the second one has got in.
    if (opened !== null || this.phase !== 'lobby' || since <= this.admitted) return;
    this.joinFailed = true;
    this.publish();
  }

  private admit(link: Link, hello: Extract<Message, { t: 'hello' }>): void {
    const seat = this.freeSeat();
    let refusal: Refusal | null = null;
    if (hello.v !== PROTOCOL_VERSION || hello.build !== this.build) refusal = 'version';
    else if (this.phase === 'playing') refusal = 'started';
    else if (seat === null) refusal = 'full';
    if (refusal || seat === null) {
      link.sendText(JSON.stringify({ t: 'refuse', reason: refusal }));
      this.clock.after(FLUSH_MS * 5, () => link.close());
      return;
    }
    this.admitted = this.clock.now();
    this.joinFailed = false;
    const m = this.member(++this.joins, link.id, seat, 'direct');
    this.attach(m, link);
    this.tell(m, { t: 'welcome', join: m.join, capacity: this.capacity, levelId: this.levelId });
    this.regroup();
  }

  private freeSeat(): Seat | null {
    for (let seat = 0; seat < this.capacity; seat++) {
      if (!this.members.some((m) => m.seat === seat)) return seat;
    }
    return null;
  }

  /** Somebody came or went: every pair has to be settled again. */
  private regroup(): void {
    this.epoch++;
    this.linked.clear();
    this.broadcast();
  }

  private broadcast(): void {
    const members = this.members.map(({ id, join, seat, ready, gone }) => ({
      id,
      join,
      seat,
      ready,
      gone,
    }));
    for (const m of this.members) {
      if (!m.gone) this.tell(m, { t: 'seats', epoch: this.epoch, members });
    }
    this.publish();
  }

  protected received(m: Member, message: Message): void {
    m.heard = this.clock.now();
    switch (message.t) {
      case 'app':
        this.app(m, message);
        break;
      case 'bye':
        this.markGone(m);
        break;
      case 'ready':
        if (this.phase !== 'lobby') return;
        m.ready = message.ready;
        this.broadcast();
        break;
      case 'move':
        this.move(m, message.seat);
        break;
      case 'linked':
        if (message.epoch !== this.epoch) return;
        this.linked.add(m);
        this.publish();
        break;
      default:
        break;
    }
  }

  private move(m: Member, seat: Seat): void {
    if (this.phase !== 'lobby' || seat >= this.capacity) return;
    if (this.members.some((other) => other.seat === seat)) return;
    m.seat = seat;
    m.ready = false;
    this.broadcast();
  }

  protected wentAway(m: Member, link: Link | null): void {
    // In case it was only quiet: it should know that it is out.
    link?.sendText(JSON.stringify({ t: 'bye' }));
    this.linked.delete(m);
    if (this.phase === 'playing') this.broadcast();
    else {
      this.members = this.members.filter((other) => other !== m);
      this.regroup();
    }
  }

  setReady(ready: boolean): void {
    if (this.phase !== 'lobby') return;
    this.me!.ready = ready;
    this.broadcast();
  }

  moveTo(seat: Seat): void {
    this.move(this.me!, seat);
  }

  setLevel(levelId: string): void {
    if (this.phase !== 'lobby' || levelId === this.levelId || !this.knows(levelId)) return;
    this.levelId = levelId;
    // Newcomers hear of it in their welcome.
    for (const m of this.members) if (!m.gone) this.tell(m, { t: 'level', levelId });
    this.publish();
  }

  protected override canStart(): boolean {
    const seats = this.members.map((m) => m.seat);
    const left = seats.filter((s) => s % 2 === 0).length;
    return (
      this.phase === 'lobby' &&
      (seats.length === 2 || seats.length === 4) &&
      left * 2 === seats.length &&
      this.members.every((m) => m === this.me || (m.ready && this.linked.has(m)))
    );
  }

  override start(): void {
    if (!this.canStart()) return;
    const bytes = new Uint8Array(4);
    this.random(bytes);
    const match = {
      matchId: ++this.matchId,
      levelId: this.levelId,
      seed: new DataView(bytes.buffer).getUint32(0),
      seats: this.members.map((m) => m.seat).sort((a, b) => a - b),
    };
    for (const m of this.members) this.tell(m, { t: 'start', ...match });
    this.started(match);
  }

  override backToLobby(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'lobby';
    this.members = this.members.filter((m) => !m.gone);
    for (const m of this.members) m.ready = false;
    for (const m of this.members) this.tell(m, { t: 'lobby' });
    this.regroup();
  }

  protected override deadlines(now: number): void {
    if (this.phase === 'opening' && now >= this.deadline) this.retry();
    const { connectMs, helloMs } = this.timing;
    for (const [link, newcomer] of this.newcomers) {
      const { since, opened } = newcomer;
      const due = opened === null ? since + connectMs + OFFER_MARGIN_MS : opened + helloMs;
      if (now < due) continue;
      this.newcomers.delete(link);
      link.close();
      this.lost(newcomer);
    }
  }
}
