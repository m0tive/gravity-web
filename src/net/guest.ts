/** A guest's side of a room: getting in, then linking up with the other guests. */
import { parseCode, randomText, type RandomBytes } from './code.ts';
import { RoomCore, type Member, type RoomDeps } from './core.ts';
import { hostId } from './host.ts';
import { PROTOCOL_VERSION, type MemberInfo, type Message } from './protocol.ts';
import type { Link } from './transport.ts';
import type { RoomProblem, Seat } from './types.ts';

export interface GuestOptions {
  code: string;
  build: string;
  /** Whether the game has this level. A host naming another is left. */
  knowsLevel?: (levelId: string) => boolean;
}

const RETRY_MS = 1500;
const MAX_EARLY = 4;
const MAX_EARLY_TEXTS = 16;

interface Early {
  link: Link;
  since: number;
  /** What it has said already. */
  texts: string[];
}

/** A peer id that nobody else will have. */
const guestId = (random: RandomBytes): string =>
  `gravity-web-g-${randomText(16, 'abcdefghijklmnopqrstuvwxyz0123456789', random)}`;

export class GuestRoom extends RoomCore {
  private readonly build: string;
  private readonly knows: (levelId: string) => boolean;
  private id = '';
  private join = -1;
  private tries = 0;
  /** Attempts that failed for another reason than a code nobody answers to. */
  private strikes = 0;
  /** When we first found nobody under the code. */
  private searching: number | null = null;
  private hostLink: Link | null = null;
  /** The host answered one of our tries. */
  private answered = false;
  private deadline = 0;
  private retryAt: number | null = null;
  private brokerReady = false;
  /** Guests that dialled before the host had told us about them. */
  private early = new Map<string, Early>();
  private epoch = -1;
  private saidLinked = -1;

  constructor(options: GuestOptions, deps: RoomDeps) {
    super('guest', deps);
    this.build = options.build;
    this.knows = options.knowsLevel ?? (() => true);
    const code = parseCode(options.code);
    this.code = code ?? '';
    if (code) this.tryToJoin();
    else this.close('no-such-room');
  }

  private tryToJoin(): void {
    const attempt = ++this.tries;
    this.retryAt = null;
    this.brokerReady = false;
    this.members = [];
    this.me = null;
    this.join = -1;
    this.epoch = this.saidLinked = -1;
    this.early.clear();
    this.hostLink = null;
    this.phase = 'opening';
    this.id = guestId(this.random);
    this.deadline = this.clock.now() + this.timing.connectMs;
    const current = () =>
      this.phase !== 'closed' && this.tries === attempt && this.retryAt === null;
    this.endpoint?.close();
    this.endpoint = this.transport.open(this.id, {
      ready: () => {
        if (current()) this.dialHost();
      },
      incoming: (link) => {
        if (this.phase !== 'closed') this.accept(link);
        else link.close();
      },
      idTaken: () => {
        if (current()) this.failed('broker');
      },
      noPeer: (id) => {
        if (current() && this.phase === 'joining' && id === hostId(this.code)) {
          this.failed('no-such-room');
        }
      },
      failed: () => {
        if (current()) this.failed('broker');
      },
      broker: () => {},
    });
    this.publish();
  }

  private failed(problem: RoomProblem): void {
    if (problem === 'no-such-room') {
      this.searching ??= this.clock.now();
      if (this.clock.now() - this.searching >= this.timing.searchMs) {
        this.close(problem);
        return;
      }
    } else {
      this.answered ||= !!(this.hostLink?.answered || this.hostLink?.open);
      if (++this.strikes > 1) {
        this.close(problem === 'cannot-connect' && !this.answered ? 'no-answer' : problem);
        return;
      }
    }
    this.retryAt = this.clock.now() + RETRY_MS;
    for (const m of this.members) m.link?.close();
    this.members = [];
    this.endpoint?.close();
    this.endpoint = null;
    this.publish();
  }

  private dialHost(): void {
    this.phase = 'joining';
    this.brokerReady = true;
    const link = this.endpoint!.dial(hostId(this.code));
    this.hostLink = link;
    // The host is a member from the start, in the host's seat.
    this.attach(this.member(0, hostId(this.code), 0, 'connecting'), link);
    this.publish();
  }

  protected override pathSettled(): void {
    if (this.phase === 'joining') {
      this.tell(this.hub, { t: 'hello', v: PROTOCOL_VERSION, build: this.build });
    } else this.reportLinked();
  }

  private reportLinked(): void {
    if (this.epoch === this.saidLinked) return;
    if (this.members.some((m) => m.path === 'connecting' && !m.gone)) return;
    this.saidLinked = this.epoch;
    this.tell(this.hub, { t: 'linked', epoch: this.epoch });
  }

  private accept(link: Link): void {
    const m = this.members.find((other) => other.id === link.id);
    if (m) {
      // Only the later of the two dials, and only once.
      if (m.join > this.join && m.path === 'connecting' && !m.link && !m.gone) this.attach(m, link);
      else link.close();
      return;
    }
    if (this.early.size >= MAX_EARLY) {
      link.close();
      return;
    }
    const texts: string[] = [];
    this.early.set(link.id, { link, since: this.clock.now(), texts });
    link.listen({
      open: () => {},
      text: (data) => {
        if (texts.length < MAX_EARLY_TEXTS) texts.push(data);
      },
      packet: () => {},
      down: () => this.early.delete(link.id),
    });
  }

  protected received(m: Member, message: Message): void {
    m.heard = this.clock.now();
    if (message.t === 'app') {
      this.app(m, message);
      return;
    }
    if (message.t === 'bye') {
      this.markGone(m);
      return;
    }
    // Everything else is the host's to say.
    if (m !== this.hub) return;
    // Only another version of the game could name a level we don't have.
    if ('levelId' in message && !this.knows(message.levelId)) {
      this.quit('version');
      return;
    }
    switch (message.t) {
      case 'welcome':
        if (this.phase !== 'joining') return;
        this.join = message.join;
        this.capacity = message.capacity;
        this.levelId = message.levelId;
        break;
      case 'refuse':
        this.close(message.reason);
        break;
      case 'seats':
        if (this.join >= 0) this.seatList(message.epoch, message.members);
        break;
      case 'level':
        this.levelId = message.levelId;
        this.publish();
        break;
      case 'start':
        if (this.phase !== 'lobby' || !this.me || !message.seats.includes(this.me.seat)) return;
        this.levelId = message.levelId;
        this.started({
          matchId: message.matchId,
          levelId: message.levelId,
          seed: message.seed,
          seats: message.seats,
        });
        break;
      case 'lobby':
        if (this.phase !== 'playing') return;
        this.phase = 'lobby';
        this.publish();
        break;
      default:
        break;
    }
  }

  private seatList(epoch: number, list: MemberInfo[]): void {
    const mine = list.find((info) => info.join === this.join);
    if (!mine) return;
    this.epoch = epoch;
    // Those the host no longer lists have left.
    for (const m of [...this.members]) {
      if (list.some((info) => info.join === m.join)) continue;
      this.markGone(m);
      this.members = this.members.filter((other) => other !== m);
    }
    const fresh: Member[] = [];
    for (const info of list) {
      let m = this.members.find((other) => other.join === info.join);
      if (!m) {
        m = this.member(info.join, info.id, info.seat, 'connecting');
        if (info === mine) {
          m.path = 'self';
          this.me = m;
        } else fresh.push(m);
      }
      m.seat = info.seat;
      m.ready = info.ready;
      if (info.gone) this.markGone(m);
    }
    if (this.phase === 'joining') this.phase = 'lobby';
    for (const m of fresh) {
      if (m.gone) continue;
      const early = this.early.get(m.id);
      this.early.delete(m.id);
      if (this.join > m.join) this.attach(m, this.endpoint!.dial(m.id));
      else if (early) {
        this.attach(m, early.link);
        for (const text of early.texts) this.receive(m, text);
      }
    }
    this.reportLinked();
    this.publish();
  }

  protected wentAway(m: Member): void {
    if (m.join !== 0) return;
    if (this.phase === 'playing') this.problem = 'lost';
    else if (this.phase === 'lobby') this.close('lost');
    else this.failed('cannot-connect');
  }

  setReady(ready: boolean): void {
    if (this.phase === 'lobby') this.tell(this.hub, { t: 'ready', ready });
  }

  moveTo(seat: Seat): void {
    if (this.phase === 'lobby') this.tell(this.hub, { t: 'move', seat });
  }

  /** The host's to choose. */
  setLevel(): void {}

  protected override deadlines(now: number): void {
    if (this.retryAt !== null) {
      if (now >= this.retryAt) this.tryToJoin();
      return;
    }
    if ((this.phase === 'opening' || this.phase === 'joining') && now >= this.deadline) {
      this.failed(this.brokerReady ? 'cannot-connect' : 'broker');
      return;
    }
    for (const [id, waiting] of this.early) {
      if (now - waiting.since < this.timing.helloMs) continue;
      this.early.delete(id);
      waiting.link.close();
    }
  }
}
