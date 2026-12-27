/** Two against two, and things that happen on the very same tick. */
import { expect, test } from 'vitest';
import { BOMB, DUEL_KILLS, GUN, SHIP, TEAM_KILLS } from '../config.ts';
import { findArena } from '../levels/arenas.ts';
import { compileLevel } from '../levels/compile.ts';
import { Material, type Level, type ShotKind, type World } from '../types.ts';
import { createWorld, leaveShip } from './index.ts';
import { collideShips } from './shipCollisions.ts';
import { box, fill, place, run } from './testing.ts';

function pads(overrides: Partial<Level> = {}): Level {
  const level = box(400, 300, {
    mode: 'duel',
    pads: [
      { x: 20, y: 250, width: 112, owner: 0 },
      { x: 268, y: 250, width: 112, owner: 1 },
    ],
    starts: [
      { x: 76, y: 243 },
      { x: 324, y: 243 },
    ],
    ...overrides,
  });
  fill(level, 0, 250, 400, 50);
  return level;
}

/** A world of four with no gravity to speak of, all out of the way up in the air. */
function four(overrides: Partial<Level> = {}): World {
  const world = createWorld(pads({ gravity: 0, ...overrides }), 0, 4);
  world.ships.forEach((_, i) => place(world, 50 + i * 90, 40, 0, 0, i));
  return world;
}

function shot(world: World, kind: ShotKind, owner: number, x: number, y: number, vx: number) {
  const life = kind === 'bomb' ? BOMB.life : GUN.life;
  world.shots.push({ kind, owner, x, y, prevX: x, prevY: y, vx, vy: 0, life });
}

const shields = (world: World) => world.ships.map((s) => s.shield);
const lost = (world: World) => world.ships.flatMap((s) => (s.alive ? [] : [s.player]));

test.each([14.5, 15, 20, 30])('point blank at %f px, both die, either way round', (gap) => {
  for (const [left, right] of [
    [0, 1],
    [1, 0],
  ] as const) {
    const world = createWorld(pads({ gravity: 0 }));
    place(world, 200, 100, 0, 0, left).angle = Math.PI / 2;
    place(world, 200 + gap, 100, 0, 0, right).angle = -Math.PI / 2;
    for (const ship of world.ships) ship.shield = 10;
    world.scores = [DUEL_KILLS - 1, DUEL_KILLS - 1];
    run(world, 6, { fire: true }, { fire: true });
    expect(lost(world)).toEqual([0, 1]);
    expect([world.scores, world.status, world.winner]).toEqual([
      [DUEL_KILLS, DUEL_KILLS],
      'won',
      null,
    ]);
  }
});

test('two shots that hit on one tick both count, and score one loss once', () => {
  for (const shield of [100, 20]) {
    const world = four();
    place(world, 200, 150, 0, 0, 0).shield = shield;
    shot(world, 'bullet', 1, 190, 150, 270);
    shot(world, 'bullet', 3, 210, 150, -270);
    run(world, 2);
    expect(world.shots).toEqual([]);
    expect(world.ships[0]!.shield).toBe(Math.max(0, shield - 2 * GUN.damage));
    expect(world.scores).toEqual([0, shield === 20 ? 1 : 0]);
  }
});

test('a shot still meets ground that another dug on the same tick', () => {
  const level = pads({ gravity: 0 });
  fill(level, 200, 100, 3, 100, Material.Dirt);
  const world = createWorld(level);
  shot(world, 'bullet', 0, 197, 150, 270);
  shot(world, 'bullet', 1, 197, 150, 270);
  const events = run(world, 1);
  expect(events.filter((e) => e.type === 'impact')).toHaveLength(2);
  expect(world.shots).toEqual([]);
});

test('bullets pass through a team-mate but not an enemy', () => {
  const world = four();
  place(world, 150, 150, 0, 0, 2);
  place(world, 200, 150, 0, 0, 1);
  shot(world, 'bullet', 0, 130, 150, 270);
  run(world, 20);
  expect(shields(world)).toEqual([SHIP.shield, SHIP.shield - GUN.damage, SHIP.shield, SHIP.shield]);
});

test('a bomb blast hurts friend and foe alike', () => {
  const world = four();
  place(world, 185, 150, 0, 0, 2);
  place(world, 215, 150, 0, 0, 1);
  shot(world, 'bomb', 0, 200, 150, 0);
  // At the end of its life it goes off where it is, between them.
  world.shots[0]!.life = 0.01;
  run(world, 1);
  expect(world.ships[2]!.shield).toBeLessThan(SHIP.shield);
  expect(world.ships[2]!.shield).toBe(world.ships[1]!.shield);
});

test('a bomb not yet armed does not go off on a team-mate', () => {
  const world = four();
  place(world, 200, 150, 0, 0, 2);
  shot(world, 'bomb', 0, 185, 150, 60);
  run(world, 3);
  expect(world.shots).toHaveLength(1);
  run(world, 30);
  expect(world.shots).toEqual([]);
  expect(world.ships[2]!.shield).toBeLessThan(SHIP.shield);
});

test('ships lost into the same ground on one tick are both lost', () => {
  const level = pads({ gravity: 0 });
  fill(level, 100, 200, 200, 50, Material.Dirt);
  for (const [left, right] of [
    [0, 1],
    [1, 0],
  ] as const) {
    // The crater of either would take the ground from under the other.
    const world = createWorld(structuredClone(level));
    place(world, 195, 192.5, 0, 100, left).shield = 1;
    place(world, 199, 192.5, 0, 100, right).shield = 1;
    run(world, 1);
    expect(lost(world)).toEqual([0, 1]);
  }
});

test('a pod goes to the nearer ship, and level distances take turns', () => {
  const takers = [1, 2].map((ticks) => {
    const world = createWorld(pads({ gravity: 0, pods: [{ x: 200, y: 100 }] }));
    place(world, 190, 100, 0, 0, 0);
    place(world, 210, 100, 0, 0, 1);
    world.tick = ticks;
    run(world, 1);
    return world.pods[0]!.carrier;
  });
  expect(new Set(takers)).toEqual(new Set([0, 1]));
  for (const near of [0, 1]) {
    const world = createWorld(pads({ gravity: 0, pods: [{ x: 200, y: 100 }] }));
    place(world, 191, 100, 0, 0, near);
    place(world, 212, 100, 0, 0, 1 - near);
    run(world, 1);
    expect(world.pods[0]!.carrier).toBe(near);
  }
});

test('ships on the very same spot part the way they came', () => {
  for (const [left, right] of [
    [0, 1],
    [1, 0],
  ] as const) {
    const world = createWorld(pads());
    place(world, 200, 100, 30, 0, left);
    place(world, 200, 100, -30, 0, right);
    collideShips(world);
    expect(world.ships[left]!.x).toBeLessThan(world.ships[right]!.x);
    expect(world.ships[left]!.vx).toBeLessThan(0);
  }
});

test('every pair of four collides', () => {
  for (const [a, b] of [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ] as const) {
    const world = four();
    place(world, 200, 100, 0, 0, a);
    place(world, 204, 100, 0, 0, b);
    run(world, 1);
    expect(world.ships[b]!.x - world.ships[a]!.x).toBeCloseTo(SHIP.radius * 2);
  }
});

test('each team starts side by side on its own pad of the arena', () => {
  const world = createWorld(compileLevel(findArena('the-bowl-duel')!), 0, 4);
  expect(world.ships.map((s) => [s.team, s.landed, world.level.pads[s.landedOn!]!.owner])).toEqual(
    [0, 1, 0, 1].map((team) => [team, true, team]),
  );
  const [a, b, c, d] = world.ships.map((s) => s.x);
  expect([c! - a!, b! - d!]).toEqual([32, 32]);
  run(world, 120);
  expect(world.ships.map((s) => s.x)).toEqual([a, b, c, d]);
});

test('a ship comes back beside whoever stands on its start', () => {
  for (const squatter of [1, 2]) {
    const world = createWorld(pads(), 0, 4);
    const home = world.ships[0]!.x;
    world.ships[0]!.shield = 0;
    Object.assign(world.ships[0]!, { alive: false, respawnIn: 0.01 });
    world.ships[squatter]!.x = home;
    run(world, 1);
    const ship = world.ships[0]!;
    expect([ship.alive, ship.landedOn]).toEqual([true, 0]);
    for (const other of world.ships.slice(1)) {
      expect(Math.abs(other.x - ship.x)).toBeGreaterThanOrEqual(SHIP.radius * 2);
    }
  }
});

test('every loss is a point for the other team, and four play to ten', () => {
  for (const victim of [0, 1, 2, 3]) {
    const world = four();
    place(world, 200, 240, 0, 200, victim).shield = 1;
    run(world, 4);
    expect(world.scores).toEqual(victim % 2 === 0 ? [0, 1] : [1, 0]);
  }
  const world = four();
  world.scores = [TEAM_KILLS - 2, DUEL_KILLS];
  place(world, 200, 240, 0, 200, 1).shield = 1;
  run(world, 4);
  expect(world.status).toBe('playing');
  place(world, 100, 240, 0, 200, 3).shield = 1;
  run(world, 4);
  expect([world.status, world.winner]).toEqual(['won', 0]);
});

test('a player who leaves is gone for good, and no point is scored', () => {
  const world = four();
  leaveShip(world, 2);
  run(world, 200);
  expect([world.ships[2]!.alive, world.ships[2]!.lives]).toEqual([false, 0]);
  expect([world.scores, world.status]).toEqual([[0, 0], 'playing']);
  leaveShip(world, 0);
  expect([world.status, world.winner, world.scores]).toEqual(['won', 1, [0, 0]]);
});
