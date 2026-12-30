/** Phones in one process, joined by a made-up network, in virtual time. */
import { createLimiter } from '../loop.ts';
import { generator } from '../sim/bits.ts';
import { createWorld, hashWorld, startRecording, stepWorld } from '../sim/index.ts';
import { box, fill } from '../sim/testing.ts';
import {
  Material,
  NO_INPUT,
  type GameEvent,
  type Level,
  type ShipInput,
  type World,
} from '../types.ts';
import { createNetplay, DELAY, quantize, type Netplay } from './index.ts';
import type { GoneEntry } from './messages.ts';

const FRAME = 1000 / 60;
const MATCH = 77;

/** A small cave with the pads close together and dirt between, so that there is always a fight. */
export function arena(): Level {
  const level = box(320, 240, {
    mode: 'duel',
    pads: [
      { x: 40, y: 220, width: 90, owner: 0 },
      { x: 190, y: 220, width: 90, owner: 1 },
    ],
    starts: [
      { x: 90, y: 213 },
      { x: 230, y: 213 },
    ],
  });
  fill(level, 0, 220, 320, 20);
  fill(level, 140, 140, 40, 80, Material.Dirt);
  fill(level, 0, 0, 320, 40, Material.Dirt);
  return level;
}

export interface Link {
  /** One way, in ms. */
  lat: number;
  jitter?: number;
  loss?: number;
  dup?: number;
}

/** Thumbs: hold a choice for a while, mostly turn towards the other ship and shoot. */
export function fighter(seed: number): (world: World, me: number) => ShipInput {
  const random = generator(seed);
  let held: ShipInput = { ...NO_INPUT };
  let left = 0;
  return (world, me) => {
    const ship = world.ships[me]!;
    if (--left > 0) return held;
    left = 3 + Math.floor(random() * 14);
    const foe = world.ships.find((s) => s.team !== ship.team && s.alive);
    let turn = Math.floor(random() * 3) - 1;
    let heading: number | null = null;
    if (foe && random() < 0.7) {
      const aim = Math.atan2(foe.x - ship.x, ship.y - foe.y) + (random() - 0.5) * 0.8;
      if (random() < 0.5) heading = aim;
      else turn = Math.sign(Math.sin(aim - ship.angle));
    }
    const low = ship.y > 160 || ship.landed;
    held = {
      turn,
      heading: low && random() < 0.6 ? (random() - 0.5) * 0.8 : heading,
      thrust: random() < (low ? 0.8 : 0.3),
      fire: random() < 0.45,
      bomb: random() < 0.12,
    };
    return held;
  };
}

/** Changes buttons as often, but only hops on its pad and harms nobody: for long runs. */
export function cruiser(seed: number): (world: World, me: number) => ShipInput {
  const random = generator(seed);
  let tick = 0;
  return (world, me) => ({
    ...NO_INPUT,
    turn: world.ships[me]!.landed ? Math.floor(random() * 3) - 1 : 0,
    thrust: tick++ % 90 < 8,
    fire: random() < 0.2,
  });
}

export interface Phone {
  seat: number;
  net: Netplay;
  world: World;
  events: GameEvent[];
  /** Hash sent for each confirmed tick. */
  hashes: Map<number, number>;
  /** Own inputs as used, from tick DELAY on. */
  inputs: ShipInput[];
  log: string[];
  alive: boolean;
  frames: number;
  /** When each packet of its own went out, one entry for each it was sent to. */
  sent: number[];
  /** The most ticks stepped in one frame. */
  most: number;
}

export interface RigOptions {
  players?: number;
  seed?: number;
  link?: Link | ((from: number, to: number) => Link);
  pilot?: (seed: number) => (world: World, me: number) => ShipInput;
  /** How fast each phone's clock runs. */
  drift?: number[];
  /**
   * The refresh rate of each phone's screen, in Hz. Its frames are then the refreshes that the
   * game's cap lets through, each a little off its time. Without it, a frame every 60th of a second.
   */
  screens?: number[];
  /** When each phone's engine is made, in ms. */
  joins?: number[];
  /** Defaults to the small cave above. */
  level?: () => Level;
}

interface Parcel {
  at: number;
  from: number;
  to: number;
  packet?: Uint8Array;
  message?: string;
}

export function createRig(options: RigOptions = {}) {
  const { players = 2, seed = 1, link = { lat: 40 }, pilot = fighter } = options;
  const { drift = [], joins = [], level = arena, screens } = options;
  const random = generator(seed * 997);
  const linkOf = typeof link === 'function' ? link : () => link;
  const mail: Parcel[] = [];
  /** Reliable messages from one to another keep their order. */
  const last = new Map<string, number>();
  const cut = new Set<string>();
  /** Pairs between which only the reliable channel still works. */
  const muted = new Set<string>();
  let time = 0;
  const haves = new Map<number, number>();

  const post = (from: number, to: number | 'all', body: Omit<Parcel, 'at' | 'from' | 'to'>) => {
    for (let seat = 0; seat < players; seat++) {
      if (seat === from || (to !== 'all' && to !== seat) || cut.has(`${from} ${seat}`)) continue;
      const { lat, jitter = 0, loss = 0, dup = 0 } = linkOf(from, seat);
      const due = () => time + lat + random() * jitter;
      if (body.message !== undefined) {
        const key = `${from} ${seat}`;
        const at = Math.max(due(), last.get(key) ?? 0);
        last.set(key, at);
        mail.push({ at, from, to: seat, ...body });
        continue;
      }
      if (muted.has(`${from} ${seat}`)) continue;
      if (random() >= loss) mail.push({ at: due(), from, to: seat, ...body });
      if (random() < dup) mail.push({ at: due() + random() * 40, from, to: seat, ...body });
    }
  };

  const make = (seat: number): Phone & { next: number; last: number; read: () => ShipInput } => {
    const world = createWorld(level(), seed, players);
    const phone = {
      seat,
      world,
      events: [] as GameEvent[],
      hashes: new Map<number, number>(),
      inputs: [] as ShipInput[],
      log: [] as string[],
      alive: true,
      frames: 0,
      sent: [] as number[],
      most: 0,
      next: (joins[seat] ?? 0) + seat * 5,
      /** When the frame before this one was. */
      last: 0,
    };
    const thumbs = pilot(seed * 31 + seat * 7);
    const read = () => {
      const input = thumbs(world, seat);
      phone.inputs.push(quantize(input));
      return input;
    };
    const net = createNetplay({
      world,
      you: seat,
      matchId: MATCH,
      // Each phone's clock is its own.
      now: () => time * (drift[seat] ?? 1) + seat * 100_000,
      sendPacket: (to, packet) => {
        phone.sent.push(time);
        post(seat, to, { packet });
      },
      sendMessage: (to, message) => {
        const m = message as { k: string; t: number; h: number; seats?: GoneEntry[] };
        if (m.k === 'hash') phone.hashes.set(m.t, m.h);
        for (const e of m.seats ?? []) haves.set(e.seat, Math.max(e.have, haves.get(e.seat) ?? 0));
        post(seat, to, { message: JSON.stringify(message) });
      },
      log: (line) => phone.log.push(line),
    });
    return Object.assign(phone, { net, read });
  };

  const phones = Array.from({ length: players }, (_, seat) => make(seat));

  /** For each phone: from the time of one frame, the time of the next. */
  const nextFrame = phones.map((phone) => {
    const hz = screens?.[phone.seat];
    if (hz === undefined) return (at: number) => at + FRAME;
    const use = createLimiter();
    const start = phone.next;
    let refresh = 0;
    let at = start;
    use(at);
    return () => {
      do {
        refresh++;
        at = start + (refresh * 1000) / hz + 0.5 * Math.sin(refresh * 12.9898);
      } while (!use(at));
      return at;
    };
  });

  function advance(to: number): void {
    for (;;) {
      let phone = null;
      for (const p of phones)
        if (p.alive && p.next <= to && !(phone && phone.next <= p.next)) phone = p;
      const until = phone ? phone.next : to;
      mail.sort((a, b) => a.at - b.at);
      while (mail.length && mail[0]!.at <= until) {
        const parcel = mail.shift()!;
        time = Math.max(time, parcel.at);
        const target = phones[parcel.to]!;
        if (!target.alive || time < (joins[parcel.to] ?? 0)) continue;
        if (parcel.packet) target.net.packet(parcel.from, parcel.packet);
        else target.net.message(parcel.from, JSON.parse(parcel.message!));
      }
      time = until;
      if (!phone) return;
      const elapsed = phone.frames ? phone.next - phone.last : FRAME;
      const result = phone.net.frame(elapsed * (drift[phone.seat] ?? 1), phone.read);
      phone.events.push(...result.events);
      phone.world.level.terrain.dirty.length = 0;
      phone.frames++;
      phone.most = Math.max(phone.most, result.steps);
      phone.last = phone.next;
      phone.next = nextFrame[phone.seat]!(phone.next);
    }
  }

  return {
    phones,
    time: () => time,
    run(ms: number) {
      advance(time + ms);
    },
    /** Runs until `done`, a tenth of a second at a time. Fails after `ms`. */
    until(done: () => boolean, ms = 20_000) {
      const end = time + ms;
      while (!done()) {
        if (time >= end) throw new Error('did not happen in time');
        advance(time + 100);
      }
    },
    /** The phone stops dead. The others are not told. */
    kill(seat: number) {
      phones[seat]!.alive = false;
    },
    /** Nothing more gets from one to the other. */
    sever(from: number, to: number) {
      cut.add(`${from} ${to}`);
    },
    /** Packets stop getting through; reliable messages still do. */
    mute(from: number, to: number) {
      muted.add(`${from} ${to}`);
    },
    restore(from: number, to: number) {
      cut.delete(`${from} ${to}`);
    },
    /** No frames for a while, as in a hidden tab. */
    sleep(seat: number, ms: number) {
      phones[seat]!.next += ms;
    },
    /** What `seat` was told of by every report sent so far: the most ticks of `gone` anyone had. */
    agreed: (gone: number): number | undefined => haves.get(gone),
    deliver(to: number, from: number, data: Uint8Array | object) {
      if (data instanceof Uint8Array) phones[to]!.net.packet(from, data);
      else phones[to]!.net.message(from, data);
    },
  };
}

/** The hashes of a run straight through with the same buttons, at every 30th tick. */
export function straight(
  phones: readonly Phone[],
  ticks: number,
  seed = 1,
  leaves: Record<number, number> = {},
  leave?: (world: World, seat: number) => void,
  level: () => Level = arena,
): Map<number, number> {
  const world = createWorld(level(), seed, phones.length);
  startRecording(world);
  const hashes = new Map<number, number>();
  for (let t = 0; t < ticks; t++) {
    if (t > 0 && t % 30 === 0) hashes.set(t, hashWorld(world));
    for (const [seat, at] of Object.entries(leaves)) if (at === t) leave!(world, Number(seat));
    stepWorld(
      world,
      phones.map((p) => (t < DELAY ? NO_INPUT : (p.inputs[t - DELAY] ?? NO_INPUT))),
    );
  }
  return hashes;
}

/** Every hash sent by these phones is the one a straight run gives. Returns how many were. */
export function agree(phones: readonly Phone[], expected: Map<number, number>, from = 0): number {
  let checked = 0;
  for (const phone of phones) {
    for (const [tick, hash] of phone.hashes) {
      if (tick <= from || !expected.has(tick)) continue;
      if (expected.get(tick) !== hash) throw new Error(`seat ${phone.seat} differs at ${tick}`);
      checked++;
    }
  }
  return checked;
}
