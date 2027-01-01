/**
 * What host and guest share: who is in the room, how to reach each of them (straight, or passed on by
 * the host), noticing who has gone, and the store that pages subscribe to. One timer drives every
 * deadline.
 */
import { count } from '../log/counts.ts';
import { cryptoBytes, type RandomBytes } from './code.ts';
import {
  BYE,
  DATA,
  DOWN,
  frame,
  frameTime,
  MAX_APP,
  MAX_PACKET,
  PING,
  PONG,
  timeFrame,
  UP,
  parseMessage,
  type Message,
} from './protocol.ts';
import { realClock, type Clock, type Endpoint, type Link, type Transport } from './transport.ts';
import type { Match, Room, RoomProblem, RoomState, Seat, SeatState } from './types.ts';

export interface Timing {
  /** One attempt to get in; there are two. */
  connectMs: number;
  /**
   * How long a guest keeps looking for a code nobody answers to. The host may still be in the chat
   * app they sent the link from, with their page asleep.
   */
  searchMs: number;
  /** Time two guests get to connect before the host passes their traffic on. */
  pairMs: number;
  /** Silence on a direct link between guests after which they try by way of the host. */
  detourMs: number;
  /** Silence after which a player is gone, in a match and in the lobby. */
  silenceMs: number;
  lobbySilenceMs: number;
  /** Time a newcomer gets to say hello once its link is open. */
  helloMs: number;
  pingMs: number;
}

export const TIMING: Timing = {
  connectMs: 15_000,
  searchMs: 20_000,
  pairMs: 4000,
  detourMs: 2500,
  silenceMs: 10_000,
  lobbySilenceMs: 15_000,
  helloMs: 10_000,
  pingMs: 500,
};

export interface RoomDeps {
  transport: Transport;
  clock?: Clock;
  random?: RandomBytes;
  /** Calls `fn` when the page is being closed; returns the way to stop listening. */
  onPageHide?: (fn: () => void) => () => void;
  timing?: Partial<Timing>;
}

export interface Member {
  id: string;
  join: number;
  seat: Seat;
  ready: boolean;
  /** How we reach them. 'self' is this phone. */
  path: 'self' | 'connecting' | 'direct' | 'relayed';
  gone: boolean;
  link: Link | null;
  since: number;
  heard: number;
  rtt: number | null;
  /** Reliable messages waiting for the path to be settled. */
  queue: unknown[];
}

const TICK_MS = 100;
/** A tick this late means that the page was asleep, so silence proves nothing. */
const ASLEEP_MS = 2000;
/** Time for a last message to leave before the connection is shut. */
export const FLUSH_MS = 200;
const DROP_ABOVE = 16_384;
const MAX_QUEUE = 64;

function pageHide(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('pagehide', fn);
  return () => window.removeEventListener('pagehide', fn);
}

class Listeners<A extends unknown[]> {
  private set = new Set<(...args: A) => void>();
  add = (fn: (...args: A) => void): (() => void) => {
    this.set.add(fn);
    return () => {
      this.set.delete(fn);
    };
  };
  emit(...args: A): void {
    for (const fn of [...this.set]) fn(...args);
  }
}

export abstract class RoomCore implements Room {
  protected readonly clock: Clock;
  protected readonly random: RandomBytes;
  protected readonly timing: Timing;
  protected readonly transport: Transport;
  protected endpoint: Endpoint | null = null;
  protected members: Member[] = [];
  protected me: Member | null = null;
  protected phase: RoomState['phase'] = 'opening';
  protected problem: RoomProblem | null = null;
  protected code = '';
  protected capacity: 2 | 4 = 2;
  protected levelId = '';
  protected joinFailed = false;

  private snapshot!: RoomState;
  private key = '';
  private changed = new Listeners<[]>();
  private starts = new Listeners<[Match]>();
  private packets = new Listeners<[Seat, Uint8Array]>();
  private apps = new Listeners<[Seat, unknown]>();
  private gones = new Listeners<[Seat]>();
  private stopTick: () => void = () => {};
  private stopPageHide: () => void = () => {};
  private readonly uncount = count('rooms');
  private lastTick = 0;
  private lastPing = 0;

  protected constructor(
    private readonly role: RoomState['role'],
    deps: RoomDeps,
  ) {
    this.transport = deps.transport;
    this.clock = deps.clock ?? realClock;
    this.random = deps.random ?? cryptoBytes;
    this.timing = { ...TIMING, ...deps.timing };
    this.lastTick = this.clock.now();
    this.stopTick = this.clock.every(TICK_MS, () => this.tick());
    this.stopPageHide = (deps.onPageHide ?? pageHide)(() => this.leave());
  }

  abstract setReady(ready: boolean): void;
  abstract moveTo(seat: Seat): void;
  abstract setLevel(levelId: string): void;
  start(): void {}
  backToLobby(): void {}

  // Store

  state = (): RoomState => this.snapshot;
  subscribe = (fn: () => void): (() => void) => this.changed.add(fn);
  onStart = (fn: (match: Match) => void) => this.starts.add(fn);
  onPacket = (fn: (from: Seat, packet: Uint8Array) => void) => this.packets.add(fn);
  onApp = (fn: (from: Seat, message: unknown) => void) => this.apps.add(fn);
  onGone = (fn: (seat: Seat) => void) => this.gones.add(fn);

  protected canStart(): boolean {
    return false;
  }

  protected publish(): void {
    const seats: SeatState[] = this.members
      .map((m) => ({
        seat: m.seat,
        you: m === this.me,
        host: m.join === 0,
        ready: m.ready,
        link: m.gone ? ('gone' as const) : m.path,
        rtt: m.rtt,
      }))
      .sort((a, b) => a.seat - b.seat);
    const next: RoomState = {
      role: this.role,
      phase: this.phase,
      code: this.code,
      capacity: this.capacity,
      levelId: this.levelId,
      seat: this.me?.seat ?? null,
      seats,
      problem: this.problem,
      joinFailed: this.joinFailed,
      canStart: this.canStart(),
    };
    const key = JSON.stringify(next);
    if (key === this.key) return;
    this.key = key;
    this.snapshot = next;
    this.changed.emit();
  }

  protected started(match: Match): void {
    const now = this.clock.now();
    for (const m of this.members) m.heard = now;
    this.phase = 'playing';
    this.publish();
    this.starts.emit(match);
  }

  // Members

  protected member(join: number, id: string, seat: Seat, path: Member['path']): Member {
    const now = this.clock.now();
    const m: Member = {
      id,
      join,
      seat,
      ready: false,
      path,
      gone: false,
      link: null,
      since: now,
      heard: now,
      rtt: null,
      queue: [],
    };
    this.members.push(m);
    return m;
  }

  /** The host, as a guest sees it. */
  protected get hub(): Member | undefined {
    return this.role === 'guest' ? this.members.find((m) => m.join === 0) : undefined;
  }

  private hubLink(): Link | null {
    const hub = this.hub;
    return hub && !hub.gone ? hub.link : null;
  }

  private at(seat: Seat): Member | undefined {
    return this.members.find((m) => m.seat === seat && !m.gone && m !== this.me);
  }

  /** Use `link` for this member from now on. */
  protected attach(m: Member, link: Link): void {
    m.link = link;
    const opened = () => {
      if (m.link !== link || m.gone || m.path !== 'connecting') return;
      m.path = 'direct';
      this.settled(m);
    };
    link.listen({
      open: opened,
      text: (data) => {
        if (m.link === link) this.receive(m, data);
      },
      packet: (data) => {
        if (m.link === link && !m.gone) this.packet(m, data);
      },
      down: () => {
        if (m.link === link && !m.gone) this.linkDown(m);
      },
    });
    if (link.open) opened();
  }

  protected receive(m: Member, data: string): void {
    const message = parseMessage(data);
    if (message && !m.gone) this.received(m, message);
  }

  private settled(m: Member): void {
    m.heard = this.clock.now();
    for (const message of m.queue.splice(0)) this.reliable(m, message);
    this.pathSettled();
    this.publish();
  }

  /** Give up on a direct link between two guests: the host passes their traffic on. */
  private relay(m: Member): void {
    const link = m.link;
    m.link = null;
    link?.close();
    m.path = 'relayed';
    this.settled(m);
  }

  private linkDown(m: Member): void {
    // Two guests that lose each other may both still reach the host.
    if (m !== this.hub && this.hubLink()) this.relay(m);
    else this.markGone(m);
  }

  protected markGone(m: Member): void {
    if (m.gone || m === this.me) return;
    m.gone = true;
    m.rtt = null;
    m.queue = [];
    const link = m.link;
    m.link = null;
    if (link) this.clock.after(FLUSH_MS, () => link.close());
    const inRoom = this.phase === 'lobby' || this.phase === 'playing';
    const seat = m.seat;
    this.wentAway(m, link);
    this.publish();
    if (inRoom) this.gones.emit(seat);
  }

  /** For host and guest to follow up. */
  protected abstract wentAway(m: Member, link: Link | null): void;
  protected abstract received(m: Member, message: Message): void;
  protected pathSettled(): void {}
  protected abstract deadlines(now: number): void;

  // Time

  private tick(): void {
    if (this.phase === 'closed') return;
    const now = this.clock.now();
    const slept = now - this.lastTick > ASLEEP_MS;
    this.lastTick = now;
    if (slept) for (const m of this.members) m.heard = m.since = now;
    const ping = now - this.lastPing >= this.timing.pingMs;
    if (ping) this.lastPing = now;
    const limit = this.phase === 'playing' ? this.timing.silenceMs : this.timing.lobbySilenceMs;
    for (const m of [...this.members]) {
      if (m === this.me || m.gone) continue;
      if (m.path === 'connecting') {
        const late = now - m.since >= this.timing.pairMs;
        if (late && m !== this.hub && this.hubLink()) this.relay(m);
        continue;
      }
      if (ping) this.sendFrame(m, timeFrame(PING, now));
      const quiet = now - m.heard;
      if (quiet >= limit) this.markGone(m);
      else if (m.path === 'relayed' && !this.hubLink()) this.markGone(m);
      else if (
        m.path === 'direct' &&
        m !== this.hub &&
        this.hubLink() &&
        quiet >= this.timing.detourMs
      ) {
        // The link may be dead while the player is not: try by way of the host.
        this.relay(m);
        m.heard = now - quiet;
      }
    }
    this.deadlines(now);
    this.publish();
  }

  // Receiving

  private packet(via: Member, data: Uint8Array): void {
    if (data.length === 0 || data.length > MAX_PACKET + 3) return;
    const kind = data[0];
    if (kind === UP) {
      // Only the host passes things on, and only between players.
      const to = this.role === 'host' && data.length > 2 ? this.at(data[1]!) : undefined;
      if (!to || to === via) return;
      via.heard = this.clock.now();
      if (to.link && to.link.buffered <= DROP_ABOVE) {
        to.link.sendPacket(frame([DOWN, via.seat], data.subarray(2)));
      }
    } else if (kind === DOWN) {
      if (via !== this.hub || data.length < 3) return;
      via.heard = this.clock.now();
      const from = this.at(data[1]!);
      if (from && from !== via) this.inner(from, data.subarray(2));
    } else this.inner(via, data);
  }

  private inner(from: Member, data: Uint8Array): void {
    const now = this.clock.now();
    from.heard = now;
    const kind = data[0];
    if (kind === DATA) this.packets.emit(from.seat, data.slice(1));
    else if (kind === BYE) this.markGone(from);
    else {
      const time = frameTime(data);
      if (time === null) return;
      if (kind === PING) this.sendFrame(from, timeFrame(PONG, time));
      else if (kind === PONG) {
        const sample = ((now >>> 0) - time) >>> 0;
        if (sample > 60_000) return;
        from.rtt = Math.round(from.rtt === null ? sample : from.rtt * 0.7 + sample * 0.3);
      }
    }
  }

  /** An `app` message: for us, or to be passed on. */
  protected app(via: Member, message: Extract<Message, { t: 'app' }>): void {
    if (message.to !== undefined) {
      const to = this.role === 'host' ? this.at(message.to) : undefined;
      if (to && to !== via)
        to.link?.sendText(JSON.stringify({ t: 'app', msg: message.msg, from: via.seat }));
      return;
    }
    let from: Member | undefined = via;
    if (message.from !== undefined) {
      if (via !== this.hub) return;
      from = this.at(message.from);
    }
    if (from) this.apps.emit(from.seat, message.msg);
  }

  // Sending

  private targets(to: Seat | 'all'): Member[] {
    return this.members.filter((m) => m !== this.me && !m.gone && (to === 'all' || m.seat === to));
  }

  private sendFrame(m: Member, data: Uint8Array): void {
    const link = m.path === 'direct' ? m.link : m.path === 'relayed' ? this.hubLink() : null;
    if (!link || link.buffered > DROP_ABOVE) return;
    link.sendPacket(m.path === 'relayed' ? frame([UP, m.seat], data) : data);
  }

  send = (to: Seat | 'all', packet: Uint8Array): void => {
    if (packet.length > MAX_PACKET) throw new Error('packet too big');
    if (this.phase === 'closed') return;
    const data = frame([DATA], packet);
    for (const m of this.targets(to)) this.sendFrame(m, data);
  };

  private reliable(m: Member, msg: unknown): void {
    if (m.path === 'connecting') {
      if (m.queue.length < MAX_QUEUE) m.queue.push(msg);
    } else if (m.path === 'direct') m.link?.sendText(JSON.stringify({ t: 'app', msg }));
    else this.hubLink()?.sendText(JSON.stringify({ t: 'app', msg, to: m.seat }));
  }

  sendApp = (to: Seat | 'all', message: unknown): void => {
    const text = JSON.stringify(message) as string | undefined;
    if (text === undefined || text.length > MAX_APP) throw new Error('message not sendable');
    if (this.phase === 'closed') return;
    // Its own copy, in case it waits in a queue and the caller changes it.
    const copy: unknown = JSON.parse(text);
    for (const m of this.targets(to)) this.reliable(m, copy);
  };

  protected tell(m: Member | undefined, message: Message): void {
    m?.link?.sendText(JSON.stringify(message));
  }

  buffered = (): number =>
    Math.max(0, ...this.members.map((m) => (m.gone ? 0 : (m.link?.buffered ?? 0))));

  // Leaving

  leave = (): void => this.quit(null);

  /** Say goodbye and close, with what went wrong if anything did. */
  protected quit(problem: RoomProblem | null): void {
    if (this.phase === 'closed') return;
    for (const m of this.targets('all')) {
      this.sendFrame(m, Uint8Array.of(BYE));
      this.tell(m, { t: 'bye' });
    }
    this.close(problem);
  }

  protected close(problem: RoomProblem | null): void {
    if (this.phase === 'closed') return;
    this.phase = 'closed';
    this.uncount();
    this.problem = problem;
    this.stopTick();
    this.stopPageHide();
    const endpoint = this.endpoint;
    this.endpoint = null;
    if (endpoint) this.clock.after(FLUSH_MS, () => endpoint.close());
    this.publish();
  }
}
