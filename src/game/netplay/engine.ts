/** The engine itself: see index.ts for what it offers. */
import { DT } from '../config.ts';
import { applyWorld, encodeWorld, hashWorld, startRecording } from '../sim/index.ts';
import type { GameEvent, ShipInput } from '../types.ts';
import { split } from './chunks.ts';
import { createClock, TICK_MS } from './clock.ts';
import { packInput } from './input.ts';
import { createInputLog, RING } from './inputLog.ts';
import { createLeaving } from './leaving.ts';
import { readMessage, type GoneEntry, type Message } from './messages.ts';
import { createDesync, HASH_EVERY } from './repair.ts';
import { createRepairIn, type Repair } from './repairIn.ts';
import { createSmoothing } from './smoothing.ts';
import { createStart } from './start.ts';
import { createTimeline, stepOn } from './timeline.ts';
import type { Netplay, NetplayOptions, NetStatus } from './types.ts';
import { decodePacket, encodePacket, MAX_CODES } from './wire.ts';

/** Own buttons take effect this many ticks later. */
export const DELAY = 2;
/** Never further than this ahead of the input of the slowest player. */
export const MAX_AHEAD = 12;
/** New ticks in one frame at most, when catching up. */
const MAX_STEPS = 5;
/** Ticks the world runs on after the end, for the explosion. */
const AFTERMATH = 90;
/**
 * Between packets, when there is something new to say: every frame. Frames are 60 a second, but a
 * 90 Hz screen gives them 11 and 22 ms apart.
 */
const SEND_MS = 10;
/** While the buttons are as they were: the others already guess that they are held. */
const SEND_SAME_MS = 31;
/** A change goes with every frame for this long, so that a lost packet or two hardly delays it. */
const REPEAT_MS = 40;
/** On a longer round trip than this nothing is held back: there is no slack for a lost packet. */
const FAR_MS = 200;
/**
 * Once over, or broken. The result goes by the reliable message and the room's own pings keep the
 * link, so this only says again what may have been lost.
 */
const SEND_OVER_MS = 500;
const REPAIR_TIMEOUT_MS = 10_000;
/** All the others lost within this long means that it is this phone that is cut off. */
const CUT_OFF_MS = 3000;

type Body = Message extends infer M ? (M extends Message ? Omit<M, 'm'> : never) : never;

export function createNetplay(options: NetplayOptions): Netplay {
  const { world, you, matchId } = options;
  const now = () => options.now();
  const log = (line: string) => (options.log ? options.log(line) : console.warn(line));
  const seats = world.ships.length;
  const everyone = [...world.ships.keys()];
  startRecording(world);

  const inputs = createInputLog(seats, DELAY);
  const timeline = createTimeline(world, inputs);
  const clock = createClock(seats);
  const leaving = createLeaving(you, seats, inputs);
  const desync = createDesync(log);
  const smoothing = createSmoothing(world, you);
  const repairIn = createRepairIn(world, you, log);
  const send = (to: number | 'all', body: Body) => options.sendMessage(to, { m: matchId, ...body });
  const start = createStart(
    you,
    (body) => send('all', body),
    (seat) => clock.trip(seat),
  );

  /** Ticks of my input that each of the others has. */
  const acked: number[] = everyone.map(() => DELAY);
  /** When the room said each seat had gone. */
  const lostAt = new Map<number, number>();
  let started = false;
  let broken: string | null = null;
  let over: NetStatus['result'] = null;
  /** Ticks left to run after the end. */
  let aftermath = AFTERMATH;
  let confirmed = 0;
  /** The score on the confirmed tick: nothing on it can be taken back. */
  let score = [...world.scores];
  /** The score on each tick hashed, to hold a repair up against. */
  const scored = new Map<number, number[]>();
  let hashed = 0;
  /** The first tick known to have been stepped wrongly. */
  let wrong = Infinity;
  /** The hash of the world on the tick the game ended, to compare phones by. */
  let endHash: number | null = null;
  let owed = 0;
  let blocked: number[] = [];
  let lastFrame = now();
  let lastSend = -Infinity;
  /** How many ticks of my buttons the last packet knew of, and the buttons on the last of them. */
  let sentTo = 0;
  let sentCode = 0;
  let changedAt = -Infinity;
  /** An incident whose world this phone has yet to send, or is waiting for. */
  let toSend: number[] = [];
  let repairSince: number | null = null;
  let status: NetStatus | null = null;
  const stats = { resimulated: 0, rewinds: 0, maxRewind: 0, waited: 0, repairs: 0 };

  const others = () => everyone.filter((s) => s !== you && !leaving.isGone(s));
  /** Those whose input still counts: the settled gone need none. */
  const counted = () => everyone.filter((s) => !leaving.isSettled(s));
  const slowest = () => Math.min(...counted().map((s) => inputs.known(s)));

  function fail(reason: string): void {
    broken ??= reason;
  }

  function rewindTo(tick: number): void {
    const before = smoothing.before();
    const depth = timeline.rewind(tick);
    if (depth === 0) return;
    smoothing.after(before);
    stats.rewinds++;
    stats.resimulated += depth;
    stats.maxRewind = Math.max(stats.maxRewind, depth);
  }

  function markWrong(seat: number, from: number): void {
    const tick = timeline.firstWrong(seat, from);
    if (tick !== null) wrong = Math.min(wrong, tick);
  }

  function settleLeavers(): void {
    leaving.decide((seat, tick, codes) => {
      const from = inputs.known(seat);
      for (const code of codes) inputs.add(seat, code);
      // A gap can only mean that the phones were further apart than they can be.
      if (inputs.known(seat) < tick) fail('lost touch with the others');
      timeline.leave(seat, tick);
      markWrong(seat, from);
      // Stepped past the tick agreed: those steps had the ship still flying.
      if (world.tick > tick) wrong = Math.min(wrong, tick);
    });
  }

  function report(entries: GoneEntry[] | null): void {
    if (entries) send('all', { k: 'gone', seats: entries });
    settleLeavers();
  }

  /** Buttons of `seat` from tick `first`: those that follow on from what is known are kept. */
  function takeInputs(seat: number, first: number, codes: readonly number[]): void {
    const known = inputs.known(seat);
    if (first > known || first + codes.length > world.tick + RING / 2) return;
    for (let i = known - first; i < codes.length; i++) inputs.add(seat, codes[i]!);
    markWrong(seat, Math.max(known, confirmed));
  }

  function takeWorld({ data, hash }: Repair): void {
    const { tick } = data;
    const was = world.tick;
    const before = smoothing.before();
    applyWorld(world, data);
    if (hashWorld(world) !== hash) return fail('out of step and the repair failed');
    timeline.reset();
    wrong = Infinity;
    confirmed = tick;
    score = [...world.scores];
    // What I said about ticks up to here is withdrawn.
    const withdrawn = Math.max(tick, hashed);
    hashed = tick - (tick % HASH_EVERY);
    // Back to where I was, but not so far that one frame has too much to do.
    const target = Math.min(was, tick + MAX_AHEAD * 3);
    while (world.tick < target) timeline.step();
    stats.resimulated += Math.max(0, target - tick);
    stats.repairs++;
    smoothing.after(before);
    desync.repaired(you, withdrawn);
    repairSince = null;
    send('all', { k: 'repaired', t: withdrawn });
  }

  /** Takes the world of the one who is right, once this phone knows that it is wrong. */
  function repair(): void {
    const tick = desync.agreed();
    for (const old of scored.keys()) if (old < tick) scored.delete(old);
    const found = repairIn.take({
      you,
      open: desync.open(),
      confirmed,
      mine: inputs.known(you),
      agreed: { tick, scores: scored.get(tick) ?? [] },
      isGone: leaving.isGone,
    });
    if (found) takeWorld(found);
  }

  /** Sends the confirmed world to those who have come apart from it. */
  function sendWorld(to: number[]): void {
    const present = world.tick;
    const tick = confirmed;
    // Go back to the confirmed tick to encode it, then forward again to the same place.
    let text = '';
    let hash = 0;
    const encode = () => {
      text = JSON.stringify(encodeWorld(world));
      hash = hashWorld(world);
    };
    if (tick === present) encode();
    else timeline.rewind(tick, encode);
    const parts = split(text);
    for (const seat of to) {
      parts.forEach((s, i) => send(seat, { k: 'snap', t: tick, h: hash, i, n: parts.length, s }));
    }
  }

  function compare(): void {
    const found = desync.check(everyone.filter((s) => !leaving.isGone(s)));
    if (found) {
      if (desync.count() >= 2) return fail('the phones fell out of step twice');
      if (found.sender === you) toSend = found.losers;
      if (found.losers.includes(you)) repairSince = now();
    }
    // If the one that was to send has gone, the next in line does.
    const open = desync.open();
    if (open && leaving.isGone(open.sender)) {
      const next = everyone.find((s) => !leaving.isGone(s) && !open.losers.includes(s));
      if (next !== undefined) open.sender = next;
      if (next === you) toSend = open.losers;
    }
  }

  function confirm(): void {
    const tick = Math.min(world.tick, slowest());
    if (tick < confirmed) return;
    // Hashes first, while the saves are there.
    for (let t = hashed + HASH_EVERY; t <= tick; t += HASH_EVERY) {
      const hash = timeline.hashAt(t);
      if (hash === null) continue;
      hashed = t;
      scored.set(t, timeline.scoresAt(t));
      desync.note(you, t, hash);
      if (others().length > 0) send('all', { k: 'hash', t, h: hash });
    }
    for (let t = confirmed; endHash === null && t <= tick; t++) {
      if (timeline.statusAt(t) !== 'playing') endHash = timeline.hashAt(t);
    }
    confirmed = tick;
    score = timeline.scoresAt(tick);
    timeline.confirm(tick);
    if (timeline.statusAt(tick) !== 'playing') {
      const end = timeline.endedAt() ?? tick;
      over = { winner: world.winner, scores: [...world.scores], time: end * DT };
      // The others need these to reach the end too, and this phone may soon be put away.
      const codes: number[] = [];
      const first = Math.max(0, inputs.known(you) - MAX_CODES);
      for (let t = first; t < inputs.known(you); t++) codes.push(inputs.get(you, t));
      send('all', { k: 'last', t: first, codes });
    }
  }

  function advance(elapsed: number, read: () => ShipInput) {
    const live = others();
    owed += (Math.min(elapsed, 100) / TICK_MS) * clock.rate(live);
    let steps = Math.floor(owed + 1e-6);
    owed = Math.max(0, owed - steps);
    // Well behind, say after a sleeping tab: run extra ticks until level.
    const behind = clock.behind(live, now(), world.tick + steps);
    if (live.length && behind > 5) steps += Math.floor(behind - 3);
    steps = Math.min(steps, MAX_STEPS);
    let done = 0;
    blocked = [];
    for (; done < steps; done++) {
      const late = counted().filter((s) => world.tick - inputs.known(s) >= MAX_AHEAD);
      if (late.length > 0) {
        blocked = late;
        owed = 0;
        stats.waited++;
        break;
      }
      if (inputs.known(you) <= world.tick + DELAY) inputs.add(you, packInput(read()));
      timeline.step();
    }
    return done;
  }

  /** Whether I have pressed or let go of something since the last packet. */
  function changed(): boolean {
    for (let t = sentTo; t < inputs.known(you); t++) {
      if (inputs.get(you, t) !== sentCode) return true;
    }
    return false;
  }

  /** The least time from the last packet to the next. */
  function sendWait(time: number): number {
    if (broken !== null || (over && aftermath <= 0)) return SEND_OVER_MS;
    const far = () => others().some((s) => (clock.trip(s) ?? Infinity) > FAR_MS);
    if (changed()) changedAt = time;
    return !started || time - changedAt < REPEAT_MS || far() ? SEND_MS : SEND_SAME_MS;
  }

  function sendPackets(time: number): void {
    if (time - lastSend < sendWait(time)) return;
    lastSend = time;
    sentTo = inputs.known(you);
    sentCode = inputs.get(you, sentTo - 1);
    for (const seat of others()) {
      const mine = inputs.known(you);
      const first = Math.min(mine, Math.max(acked[seat]!, mine - RING + 1));
      const codes: number[] = [];
      for (let t = first; t < mine && codes.length < MAX_CODES; t++) {
        codes.push(inputs.get(you, t));
      }
      options.sendPacket(
        seat,
        encodePacket({
          matchId,
          still: !started || over !== null || blocked.length > 0 || broken !== null,
          tick: world.tick + owed,
          ack: inputs.known(seat),
          time: Math.floor(time),
          ...clock.echo(seat, time),
          first,
          codes,
        }),
      );
    }
  }

  function phase(): NetStatus['phase'] {
    if (broken !== null) return 'broken';
    if (over) return 'over';
    if (!started) return 'counting';
    if (repairSince !== null) return 'out-of-step';
    return blocked.length > 0 ? 'waiting' : 'playing';
  }

  function currentStatus(): NetStatus {
    const at = start.at();
    const left = leaving.list();
    // Ended because everyone on the other side had gone.
    const walkover =
      over !== null &&
      over.winner !== null &&
      world.ships.every((ship, seat) => ship.team === over!.winner || left.includes(seat));
    const next: NetStatus = {
      phase: phase(),
      waitingFor: started ? blocked : others().filter((s) => !start.heard(s)),
      startsIn: started || at === null ? 0 : Math.max(0, Math.ceil((at - now()) / 1000)),
      gone: left,
      reason: broken ?? (walkover ? `the other ${seats > 2 ? 'team' : 'player'} left` : null),
      result: over,
      score,
    };
    if (!status || JSON.stringify(status) !== JSON.stringify(next)) status = next;
    return status;
  }

  return {
    frame(elapsedMs, read) {
      const time = now();
      lastFrame = time;
      let steps = 0;
      const rewinds = stats.rewinds;
      const events: GameEvent[] = [];
      smoothing.fade(elapsedMs);
      if (broken === null) {
        if (!started) {
          start.run(time, others(), clock);
          const at = start.at();
          // Alone, there is nobody to start together with.
          started = others().length === 0 || (at !== null && time >= at);
        }
        if (started && !over) {
          if (wrong < world.tick) rewindTo(wrong);
          wrong = Infinity;
          steps = advance(elapsedMs, read);
          confirm();
          compare();
          if (toSend.length > 0) sendWorld(toSend);
          toSend = [];
          if (broken === null && !over) repair();
          if (repairSince !== null && time - repairSince > REPAIR_TIMEOUT_MS) {
            fail('out of step and no repair came');
          }
        } else if (over && aftermath > 0) {
          owed += Math.min(elapsedMs, 100) / TICK_MS;
          for (; owed >= 1 && aftermath > 0; owed--, aftermath--, steps++) {
            events.push(...stepOn(world));
          }
        }
      }
      events.unshift(...timeline.take());
      sendPackets(time);
      world.events = events;
      return {
        steps,
        alpha: blocked.length > 0 ? 1 : Math.min(1, owed),
        events,
        corrected: stats.rewinds !== rewinds,
      };
    },

    packet(from, data) {
      const packet = decodePacket(data);
      if (!packet || packet.matchId !== matchId >>> 0) return;
      if (from === you || !others().includes(from)) return;
      const mine = inputs.known(you);
      // Nothing that a phone playing fair could send.
      const absurd = world.tick + RING / 2;
      if (
        packet.ack > mine ||
        packet.tick > absurd ||
        packet.first + packet.codes.length > absurd
      ) {
        return;
      }
      acked[from] = Math.max(acked[from]!, packet.ack);
      start.hello(from);
      // Someone is already flying, so the countdown is over.
      if (packet.tick >= 1) started = true;
      const time = now();
      clock.hear(from, packet, time, world.tick + owed + (time - lastFrame) / TICK_MS);
      takeInputs(from, packet.first, packet.codes);
    },

    message(from, data) {
      const message = readMessage(data, matchId);
      if (!message || from === you || from >= seats || from < 0 || leaving.isGone(from)) return;
      // Nothing that a phone playing fair could speak of yet.
      if ('t' in message && message.t > world.tick + RING / 2) return;
      switch (message.k) {
        case 'hello':
          return start.hello(from);
        case 'go':
          return start.go(from, message.in, now());
        case 'gone':
          if (over) return;
          if (message.seats.some((e) => e.seat === you)) {
            return fail('cut off: the others carried on without you');
          }
          return report(leaving.report(from, message.seats));
        case 'hash':
          return desync.note(from, message.t, message.h);
        case 'repaired':
          return desync.repaired(from, message.t);
        case 'last':
          return takeInputs(from, message.t, message.codes);
        case 'snap':
          return repairIn.part(from, message, desync.open());
      }
    },

    gone(seat) {
      if (over || broken !== null || seat === you || seat < 0 || seat >= seats) return;
      if (leaving.isGone(seat)) return;
      const time = now();
      lostAt.set(seat, time);
      const recent = [...lostAt.values()].filter((at) => time - at < CUT_OFF_MS).length;
      if (seats > 2 && recent === seats - 1) return fail('cut off from everybody else');
      report(leaving.lose([seat]));
    },

    status: currentStatus,
    tick: () => world.tick,
    confirmed: () => confirmed,
    drawn: (seat, alpha) => smoothing.drawn(seat, alpha),
    stats: () => ({
      ...stats,
      held: timeline.held() + desync.size(),
      desyncs: desync.count(),
      endHash,
    }),
  };
}
