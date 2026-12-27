import { expect, test } from 'vitest';
import { CRASH, IMPACT, PLOUGH, SHIP, TURRET } from '../config.ts';
import { Material, type World } from '../types.ts';
import { isFree } from './collide.ts';
import { createWorld } from './index.ts';
import { box, fill, padLevel, place, run } from './testing.ts';

const EAST = Math.PI / 2;
const FACE = 200;

/** No gravity and a wall from x = FACE on. The ship starts just short of it, flying east. */
function wall(vx: number, material: Material = Material.Dirt, width = 100) {
  const level = box(300, 300, { gravity: 0 });
  fill(level, FACE, 0, width, 300, material);
  const world = createWorld(level);
  const ship = place(world, FACE - SHIP.radius - 1, 150, vx, 0);
  ship.angle = EAST;
  return { world, ship };
}

const dirt = (world: World) =>
  world.level.terrain.cells.reduce((n, m) => n + (m === Material.Dirt ? 1 : 0), 0);
const lost = (shield: number) => SHIP.shield - shield;
const free = (world: World) =>
  isFree(world.level.terrain, world.ships[0]!.x, world.ships[0]!.y, SHIP.radius - 0.05);

test('a fast ship ploughs in: dirt goes, speed goes, shield is paid, and it is never inside', () => {
  const { world, ship } = wall(130);
  const before = dirt(world);
  let deepest = 0;
  for (let i = 0; i < 90; i++) {
    run(world, 1);
    expect(free(world)).toBe(true);
    deepest = Math.max(deepest, ship.x + SHIP.radius - FACE);
  }
  // A notch about its own size, and it comes to a stop there.
  expect(deepest).toBeGreaterThan(SHIP.radius * 2);
  expect(dirt(world)).toBeLessThan(before);
  expect(ship.vx).toBeGreaterThanOrEqual(-IMPACT.safeSpeed * IMPACT.bounce);
  expect(ship.vx).toBeLessThan(IMPACT.safeSpeed);
});

test('a head-on crash costs what it does against rock, and is not free', () => {
  for (const speed of [CRASH.minSpeed + 5, 100, 130]) {
    const soft = wall(speed);
    const hard = wall(speed, Material.Rock);
    const events = run(soft.world, 60);
    run(hard.world, 60);
    expect(lost(soft.ship.shield)).toBeGreaterThan(20);
    expect(Math.abs(soft.ship.shield - hard.ship.shield)).toBeLessThan(3);
    expect(events).toContainEqual(expect.objectContaining({ type: 'bump', dug: true }));
  }
});

test('a slow unpowered touch is free and digs nothing', () => {
  const { world, ship } = wall(IMPACT.safeSpeed - 3);
  const before = dirt(world);
  run(world, 90);
  expect([ship.shield, dirt(world)]).toEqual([SHIP.shield, before]);
});

test('a brief graze costs little', () => {
  const { world, ship } = wall(20);
  Object.assign(ship, { vy: 100, angle: EAST + 0.6 });
  run(world, 6, { thrust: true });
  expect(lost(ship.shield)).toBeLessThan(12);
});

test('the engine pushes it in, three to five ship lengths on a full shield, then it is lost', () => {
  const { world, ship } = wall(0, Material.Dirt, 100);
  let deepest = 0;
  const events = [];
  for (let i = 0; i < 600 && ship.alive; i++) {
    events.push(...run(world, 1, { thrust: true }));
    if (ship.alive) deepest = Math.max(deepest, ship.x + SHIP.radius - FACE);
  }
  expect(deepest / (SHIP.radius * 2)).toBeGreaterThan(3);
  expect(deepest / (SHIP.radius * 2)).toBeLessThan(5);
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'shipLost', cause: { by: 'crash', dry: false } }),
  );
  // Heard a few times a second at most.
  const seconds = events.filter((e) => e.type === 'shot').length + 600 / 60;
  const loud = events.filter((e) => e.type === 'plough' || e.type === 'bump').length;
  expect(loud).toBeGreaterThan(2);
  expect(loud).toBeLessThanOrEqual(Math.ceil(seconds / PLOUGH.every));
  expect(events.filter((e) => e.type === 'plough').length).toBeLessThanOrEqual(9);
});

test('the tunnel fits: it can back out, and goes through a thin wall', () => {
  const dug = wall(0);
  run(dug.world, 60, { thrust: true });
  expect(dug.ship.x).toBeGreaterThan(FACE);
  const shield = dug.ship.shield;
  Object.assign(dug.ship, { vx: -60, vy: 0 });
  run(dug.world, 60);
  expect(dug.ship.x).toBeLessThan(FACE - 20);
  expect(dug.ship.shield).toBe(shield);

  const thin = wall(0, Material.Dirt, 20);
  run(thin.world, 90, { thrust: true });
  expect(thin.ship.x).toBeGreaterThan(FACE + 20 + SHIP.radius);
  expect(thin.ship.alive).toBe(true);
});

test('rock and metal stop it as ever, also beside dirt', () => {
  for (const material of [Material.Rock, Material.Metal]) {
    const { world, ship } = wall(130, material);
    run(world, 10);
    expect(ship.x).toBeLessThanOrEqual(FACE - SHIP.radius + 0.1);
    expect(ship.vx).toBeLessThan(0);
    expect(lost(ship.shield)).toBeCloseTo(130 - IMPACT.safeSpeed, -1);

    // Half dirt, half hard, met across the seam.
    const mixed = wall(130);
    fill(mixed.world.level, FACE, 150, 100, 150, material);
    mixed.ship.vx = CRASH.minSpeed - 5;
    const before = mixed.world.level.terrain.cells.slice();
    run(mixed.world, 10);
    expect(mixed.ship.vx).toBeLessThan(0);
    // Pushing on there neither slips through nor traps it.
    run(mixed.world, 120, { thrust: true });
    expect(mixed.world.level.terrain.cells).toEqual(before);
    expect(mixed.ship.x).toBeLessThanOrEqual(FACE - SHIP.radius + 0.1);
    Object.assign(mixed.ship, { vx: -50, vy: 0 });
    run(mixed.world, 30);
    expect(mixed.ship.x).toBeLessThan(FACE - 25);
  }
});

test('landing, taking off and pushing down on flat dirt dig nothing', () => {
  const level = box(300, 300);
  fill(level, 0, 200, 300, 100, Material.Dirt);
  const world = createWorld(level);
  const ship = place(world, 150, 180, 0, 10);
  run(world, 180);
  expect(ship.landed).toBe(true);
  run(world, 30, { thrust: true });
  // Upright with the engine on, coming down again.
  Object.assign(ship, { y: 192, vy: 30 });
  run(world, 20, { thrust: true });
  expect([ship.shield, level.terrain.dirty.length]).toEqual([SHIP.shield, 0]);
  // A landing a bit too hard costs a bit.
  place(world, 150, 192, 0, CRASH.minSpeed - 2);
  run(world, 8);
  expect(lost(ship.shield)).toBeGreaterThan(0);
  expect(lost(ship.shield)).toBeLessThan(10);
  expect(level.terrain.dirty).toHaveLength(0);
});

test('a pad cannot be ploughed', () => {
  const world = createWorld(padLevel());
  const ship = place(world, 124, 240, 0, 130);
  ship.angle = Math.PI;
  const before = dirt(world);
  run(world, 10, { thrust: true });
  expect(dirt(world)).toBe(before);
  expect(ship.y).toBeLessThanOrEqual(243.1);
});

test('no damage in the grace after a respawn, nor once the game is over', () => {
  for (const spare of ['grace', 'over'] as const) {
    const { world, ship } = wall(130);
    if (spare === 'grace') ship.grace = 99;
    else world.status = 'won';
    const events = run(world, 90, { thrust: true });
    expect(ship.shield).toBe(SHIP.shield);
    expect(events.every((e) => e.type !== 'bump' || e.damage === 0)).toBe(true);
  }
});

test('turrets and landed ships fall when their ground is ploughed away', () => {
  const level = box(300, 300, { turrets: [{ x: 150, y: 242, angle: 0 }] });
  fill(level, 143, 250, 15, 6, Material.Dirt);
  const world = createWorld(level);
  const ship = place(world, 128, 253, 90, 0);
  ship.angle = EAST;
  const events = run(world, 60, { thrust: true });
  expect(events).toContainEqual(expect.objectContaining({ type: 'turretLost' }));

  const ledge = box(300, 300, { mode: 'duel', starts: [{ x: 150, y: 100 }] });
  fill(ledge, 140, 200, 21, 6, Material.Dirt);
  const two = createWorld(ledge);
  place(two, 150, 193, 0, 0, 1);
  const sitter = two.ships[1]!;
  run(two, 30);
  expect(sitter.landed).toBe(true);
  // Up into its right foot from below.
  place(two, 158, 214, 0, -90, 0);
  run(two, 12, { thrust: true });
  expect(sitter.landed).toBe(false);
});

test('turret shots dig dirt like a bullet, but never the turret’s own footing', () => {
  expect(TURRET.crater).toBeGreaterThan(0);
  for (const angle of [-1.4, -0.7, 0, 0.7, 1.4]) {
    const level = box(300, 300, { gravity: 0, turrets: [{ x: 150, y: 242, angle: 0 }] });
    fill(level, 0, 250, 300, 50, Material.Dirt);
    const world = createWorld(level);
    for (let i = 0; i < 1800; i++) {
      const ship = place(world, 150 + Math.sin(angle) * 80, 242 - Math.cos(angle) * 80);
      ship.shield = SHIP.shield;
      run(world, 1);
    }
    expect(world.turrets).toHaveLength(1);
  }
  const level = box(300, 300, { gravity: 0, turrets: [{ x: 250, y: 150, angle: -EAST }] });
  fill(level, 258, 100, 10, 100);
  fill(level, 40, 100, 30, 100, Material.Dirt);
  // Out of the way once the shot is loosed, and it flies on into the dirt.
  const again = createWorld(level);
  const target = place(again, 100, 150);
  const shots = [];
  for (let i = 0; i < 300; i++) {
    const batch = run(again, 1);
    shots.push(...batch);
    if (shots.some((e) => e.type === 'shot')) Object.assign(target, { y: 40, vy: 0 });
    else Object.assign(target, { x: 100, y: 150, vx: 0, vy: 0 });
  }
  expect(shots).toContainEqual(
    expect.objectContaining({ type: 'impact', kind: 'turret', dug: true }),
  );
});

test('the same flight digs the same tunnel', () => {
  const a = wall(130);
  const b = structuredClone(a.world);
  for (let i = 0; i < 120; i++)
    expect(run(b, 1, { thrust: true })).toEqual(run(a.world, 1, { thrust: true }));
  expect(b).toEqual(a.world);
});
