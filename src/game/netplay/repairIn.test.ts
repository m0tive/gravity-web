import { expect, test } from 'vitest';
import { DUEL_KILLS } from '../config.ts';
import { encodeWorld, type WorldData } from '../sim/index.ts';
import { deepestContact } from '../sim/collide.ts';
import { split } from './chunks.ts';
import { arena, createRig } from './rig.testing.ts';

type Rig = ReturnType<typeof createRig>;

/** Sends a world as a hostile phone would, with whatever hash. */
function send(rig: Rig, to: number, from: number, data: WorldData, hash = 1): void {
  const parts = split(JSON.stringify(data));
  parts.forEach((s, i) => {
    const t = data.tick;
    rig.deliver(to, from, { m: 77, k: 'snap', t, h: hash, i, n: parts.length, s });
  });
}

/** The world of `phone`, on a tick it could honestly send, with something changed. */
function forged(rig: Rig, seat: number, spoil: (data: WorldData) => void): WorldData {
  const { world, net } = rig.phones[seat]!;
  const data = JSON.parse(JSON.stringify(encodeWorld(world))) as WorldData;
  data.tick = net.confirmed();
  spoil(data);
  return data;
}

const spoils: Record<string, (data: WorldData) => void> = {
  nothing: () => {},
  score: (d) => (d.scores = [0, DUEL_KILLS - 1]),
  'far off': (d) => (d.ships[0]!.x = 1e300),
  speed: (d) => (d.ships[0]!.vx = 1e308),
  angle: (d) => (d.ships[0]!.angle = 1e300),
  player: (d) => (d.ships[0]!.player = 77),
  team: (d) => (d.ships[1]!.team = 9),
  extra: (d) => {
    Object.assign(d.ships[0]!, { unknown: 1 });
  },
  shot: (d) => {
    const at = { x: 100, y: 100, prevX: 0, prevY: 0, vx: 1e300, vy: 1e300 };
    d.shots = [{ owner: 0, ...at, life: 0.5, kind: 'bullet' }];
  },
  'won for nothing': (d) => Object.assign(d, { status: 'won', winner: 1 }),
};

test('a world nobody asked for is never taken', () => {
  const rig = createRig({ link: { lat: 20 } });
  rig.run(5000);
  const before = [...rig.phones[0]!.world.scores];
  for (const spoil of Object.values(spoils)) send(rig, 0, 1, forged(rig, 0, spoil));
  rig.run(1000);
  const { net, world } = rig.phones[0]!;
  expect(net.stats().repairs).toBe(0);
  expect(world.scores).toEqual(before);
  expect(net.status().phase).toBe('playing');
});

test('far off any map the ground is not searched for ever', () => {
  const { terrain } = arena();
  expect(deepestContact(terrain, 1e300, 10, 7)).toBeNull();
  expect(deepestContact(terrain, 10, -1e300, 7)).toBeNull();
});

/** Runs until seat 1 has seen that it differs, keeping the honest repair away from it. */
function apart() {
  const rig = createRig({ link: { lat: 4 } });
  rig.run(5000);
  const ship = rig.phones[1]!.world.ships.find((s) => s.alive && !s.landed)!;
  ship.vx += 25;
  const { net } = rig.phones[1]!;
  rig.until(() => {
    if (net.stats().desyncs === 1) rig.sever(0, 1);
    return net.stats().desyncs === 1;
  });
  rig.run(100);
  expect(net.stats().repairs).toBe(0);
  return rig;
}

test('a loser takes no absurd world from the one who is right, and no made up score', () => {
  const rig = apart();
  const before = [...rig.phones[1]!.net.status().score];
  for (const [name, spoil] of Object.entries(spoils)) {
    if (name !== 'nothing') send(rig, 1, 0, forged(rig, 1, spoil));
    rig.run(20);
  }
  expect(rig.phones[1]!.net.stats().repairs).toBe(0);
  expect(rig.phones[1]!.net.status().score).toEqual(before);
});

test('and takes one sound world, once', () => {
  const rig = apart();
  const { net } = rig.phones[1]!;
  const sound = forged(rig, 0, () => {});
  // The hash is wrong, so taking it ends the match: proof that it was taken, and only once.
  send(rig, 1, 0, sound);
  rig.run(100);
  send(rig, 1, 0, sound);
  rig.run(100);
  expect(net.stats().repairs).toBe(0);
  expect(net.status().reason).toContain('repair failed');
});

test('the phone whose world counts takes none', () => {
  const rig = apart();
  send(rig, 0, 1, forged(rig, 0, spoils.score!));
  rig.run(500);
  expect(rig.phones[0]!.net.stats().repairs).toBe(0);
});

test('a report naming a seat twice, and word of ticks far ahead, are dropped', () => {
  const rig = createRig({ players: 4, link: { lat: 4 } });
  rig.run(5000);
  const entry = { seat: 1, have: 3, decided: false, codes: [] };
  rig.deliver(0, 3, { m: 77, k: 'gone', seats: [entry, entry] });
  for (let i = 1; i <= 80; i++) rig.deliver(0, 3, { m: 77, k: 'hash', t: 3e6 + i * 30, h: 1 });
  rig.deliver(0, 3, { m: 77, k: 'repaired', t: 4e9 });
  rig.phones[1]!.world.ships.find((s) => s.alive && !s.landed)!.vx += 25;
  rig.run(2000);
  expect(rig.phones[0]!.net.status().gone).toEqual([]);
  expect(rig.phones[0]!.net.stats().desyncs).toBe(1);
});

/** The score each phone shows is never more than what really happened by then. */
test('after a repair the certain score counts nothing twice', () => {
  for (const seed of [1, 2, 3, 4]) {
    const rig = createRig({ seed, link: { lat: 120, jitter: 20 } });
    rig.run(3000 + seed * 700);
    const ship = rig.phones[1]!.world.ships.find((s) => s.alive && !s.landed);
    if (ship) ship.vx += 25;
    rig.run(6000);
    const [a, b] = rig.phones;
    for (const p of rig.phones) {
      const { score, result } = p.net.status();
      score.forEach((n, team) => expect(n).toBeLessThanOrEqual(p.world.scores[team]!));
      if (result) expect(score).toEqual(result.scores);
    }
    if (a!.net.status().result) expect(b!.net.status().score).toEqual(a!.net.status().score);
  }
});
