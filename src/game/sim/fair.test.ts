/** Seats and sides must not matter: swap or mirror the players and the same things happen. */
import { expect, test } from 'vitest';
import { FRAGMENT, SHIP } from '../config.ts';
import { findArena } from '../levels/arenas.ts';
import { compileLevel } from '../levels/compile.ts';
import { Material, type Level, type Ship, type ShipInput, type World } from '../types.ts';
import { generator } from './bits.ts';
import { createWorld, hashWorld, startRecording, stepWorld } from './index.ts';
import { randomPilots } from './known.ts';
import { box, fill } from './testing.ts';

const compiled = compileLevel(findArena('the-bowl-duel')!);
// The Bowl is not a mirror image of itself, so the sides are tried on arenas made so.
const [evenBowl, evenDustUp] = ['the-bowl-duel', 'dust-up'].map((id) =>
  compileLevel({ ...findArena(id)!, mirror: true }),
) as [Level, Level];

/** A fresh copy of an arena, quicker than compiling it again. */
function start(players: number, level: Level = compiled): World {
  const world = createWorld(structuredClone(level), 3, players);
  startRecording(world);
  return world;
}

/** Where the next fight is: each seat's place and speed. */
function brawl(random: () => number, players: number) {
  const x = 200 + random() * 368;
  const y = 250 + random() * 150;
  return Array.from({ length: players }, () => ({
    x: x + (random() - 0.5) * 36,
    y: y + (random() - 0.5) * 16,
    vx: (random() - 0.5) * 120,
    vy: (random() - 0.5) * 120,
    angle: (random() - 0.5) * 7,
    shield: 5 + random() * 40,
    grace: 0,
    landed: false,
    landedOn: null,
  }));
}

/** Everything about a world, told by the seats of another in which seat i is this one's p[i]. */
function view(world: World, p: readonly number[], flip: boolean): string {
  const seat = (player: number | null) => (player === null || player < 0 ? player : p[player]!);
  const sorted = (list: object[]) => list.map((item) => JSON.stringify(item)).sort();
  return JSON.stringify([
    p.map((i) => ({ ...world.ships[i]!, player: 0, team: 0 })),
    sorted(world.shots.map((s) => ({ ...s, owner: seat(s.owner) }))),
    sorted(world.fragments),
    world.turrets,
    world.pods.map((pod) => ({ ...pod, carrier: seat(pod.carrier) })),
    flip ? [...world.scores].reverse() : world.scores,
  ]);
}

const SWAPS: [string, number[], boolean][] = [
  ['two, sides swapped', [1, 0], true],
  ['four, teams swapped', [1, 0, 3, 2], true],
  ['four, team-mates swapped', [2, 3, 0, 1], false],
  ['four, both swapped', [3, 2, 1, 0], true],
];

test.each(SWAPS)('seats: %s, and nothing else changes', (_, p, flip) => {
  // Each seat of a team has its own place on the pad, so swapped team-mates come back swapped.
  // Those runs leave respawning out: the next fight revives the dead instead.
  const revive = p.some((from, i) => from < 2 !== i < 2);
  const delay = SHIP.respawnDelay;
  Object.assign(SHIP, { respawnDelay: revive ? 1e9 : delay });
  let lost = 0;
  for (let run = 1; run <= 2; run++) {
    const a = start(p.length);
    const b = start(p.length);
    if (flip) {
      for (const pad of b.level.pads) pad.owner = 1 - pad.owner!;
      b.level.starts.reverse();
    }
    b.ships.forEach((ship, i) => {
      Object.assign(ship, a.ships[p[i]!], { player: i, team: ship.team });
    });
    const pilots = randomPilots(run, p.length);
    const random = generator(run + 40);
    for (let tick = 0; tick < 900; tick++) {
      if (tick % 30 === 0) {
        const places = brawl(random, p.length);
        const fight = (ship: Ship, from: number) => {
          if (revive) Object.assign(ship, { alive: true });
          if (ship.alive) Object.assign(ship, places[from]);
        };
        a.ships.forEach((ship, i) => fight(ship, i));
        b.ships.forEach((ship, i) => fight(ship, p[i]!));
      }
      const inputs = pilots();
      stepWorld(a, inputs);
      stepWorld(
        b,
        p.map((i) => inputs[i]!),
      );
      const same = view(a, [...p.keys()], false) === view(b, p, flip);
      if (!same || a.level.terrain.log!.hash !== b.level.terrain.log!.hash) {
        expect.fail(`run ${run} came apart at tick ${tick}`);
      }
      lost += a.events.filter((e) => e.type === 'shipLost').length;
      a.scores.fill(0);
      b.scores.fill(0);
    }
  }
  Object.assign(SHIP, { respawnDelay: delay });
  expect(lost).toBeGreaterThan(10);
});

const mirrorInput = (input: ShipInput): ShipInput => ({
  ...input,
  turn: -input.turn,
  heading: input.heading === null ? null : -input.heading,
});

test.each([
  ['the Bowl', evenBowl, 2],
  ['the Bowl', evenBowl, 4],
  ['Dust Up', evenDustUp, 2],
  ['Dust Up', evenDustUp, 4],
])('sides: %s, %i ships mirrored stay mirrored', (_, level, players) => {
  const max = FRAGMENT.max;
  // Explosions throw fragments at random angles, which no mirror can follow.
  Object.assign(FRAGMENT, { max: 0 });
  let lost = 0;
  try {
    for (let run = 1; run <= 3; run++) {
      const a = start(players, level);
      const b = start(players, level);
      const width = a.level.terrain.width;
      const pilots = randomPilots(run + 10, players);
      const random = generator(run + 70);
      for (let tick = 0; tick < 900; tick++) {
        if (tick % 30 === 0) {
          const places = brawl(random, players);
          a.ships.forEach((ship, i) => ship.alive && Object.assign(ship, places[i]));
          b.ships.forEach((ship, i) => {
            const from = places[i ^ 1]!;
            const mirrored = {
              ...from,
              x: width - from.x,
              vx: -from.vx,
              angle: -from.angle,
            };
            if (ship.alive) Object.assign(ship, mirrored);
          });
        }
        const inputs = pilots();
        stepWorld(a, inputs);
        stepWorld(
          b,
          inputs.map((_, i) => mirrorInput(inputs[i ^ 1]!)),
        );
        for (const [i, s] of a.ships.entries()) {
          const m = b.ships[i ^ 1]!;
          const off = Math.max(Math.abs(s.x + m.x - width), Math.abs(s.y - m.y));
          if (off > 0.01 || s.alive !== m.alive || Math.abs(s.shield - m.shield) > 0.01) {
            expect.fail(`run ${run} tick ${tick} seat ${i}: off by ${off}`);
          }
        }
        expect(b.scores).toEqual([...a.scores].reverse());
        lost += a.events.filter((e) => e.type === 'shipLost').length;
        a.scores.fill(0);
        b.scores.fill(0);
      }
      expect(hashWorld(b)).toBeGreaterThan(0);
    }
  } finally {
    Object.assign(FRAGMENT, { max });
  }
  expect(lost).toBeGreaterThan(8);
});

test.each([
  ['dirt', Material.Dirt],
  ['rock', Material.Rock],
])('sides: leaning landings on %s slopes stay mirrored, whichever seat', (_, material) => {
  // A shallow valley, the same from both ends.
  const level = box(300, 300);
  for (let x = 0; x < 300; x++) {
    const top = Math.round(230 - Math.abs(x + 0.5 - 150) * 0.2);
    fill(level, x, top, 1, 300 - top, material);
  }
  for (let degrees = 0; degrees <= 180; degrees += 9) {
    for (const speed of [5, 30, 55]) {
      const worlds = [1, -1].map((side) => {
        const world = createWorld(structuredClone(level), 3, 2);
        world.ships.forEach((ship, i) => {
          const way = (i === 0) === (side === 1) ? 1 : -1;
          const x = 150 - way * 60;
          Object.assign(ship, { x, y: 202, vx: 0, vy: speed, grace: 0, landed: false });
          Object.assign(ship, { landedOn: null, angle: (way * degrees * Math.PI) / 180 });
        });
        return world;
      });
      const [a, b] = worlds as [World, World];
      for (let tick = 0; tick < 200; tick++) {
        stepWorld(a, []);
        stepWorld(b, []);
        const [s, t] = a.ships as [Ship, Ship];
        const at = `lean ${degrees} speed ${speed} tick ${tick}`;
        expect(Math.abs(s.x + t.x - 300), at).toBeLessThan(0.01);
        expect(Math.abs(s.y - t.y), at).toBeLessThan(0.01);
        expect([t.shield, t.landed], at).toEqual([s.shield, s.landed]);
        expect(s.angle + t.angle, at).toBeCloseTo(0, 6);
        expect(b.ships[1]!.x, at).toBeCloseTo(s.x, 2);
        expect(b.ships[1]!.shield, at).toBe(s.shield);
      }
    }
  }
});
