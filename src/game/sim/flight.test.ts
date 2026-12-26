import { expect, test } from 'vitest';
import { DT, SHIP } from '../config.ts';
import { isFree } from './collide.ts';
import { createWorld } from './index.ts';
import { box, fill, padLevel, place, run } from './testing.ts';

test('free fall accelerates downwards', () => {
  const world = createWorld(box());
  run(world, 30);
  const ship = world.ships[0]!;
  expect(ship.vx).toBe(0);
  expect(ship.vy).toBeGreaterThan(19);
  expect(ship.vy).toBeLessThan(42 * 30 * DT);
});

test('thrust beats gravity, less so with cargo, and burns fuel', () => {
  const light = createWorld(box());
  const heavy = createWorld(box());
  heavy.ships[0]!.cargo = 3;
  run(light, 60, { thrust: true });
  run(heavy, 60, { thrust: true });
  expect(light.ships[0]!.vy).toBeLessThan(heavy.ships[0]!.vy);
  expect(heavy.ships[0]!.vy).toBeLessThan(0);
  expect(light.ships[0]!.fuel).toBeCloseTo(SHIP.fuel - 1);
});

test('fuelLow fires once and an empty tank gives no thrust', () => {
  const world = createWorld(box(300, 3000, { starts: [{ x: 150, y: 2000 }] }));
  world.ships[0]!.fuel = SHIP.fuel * 0.2 + 0.1;
  const events = run(world, 700, { thrust: true });
  expect(events.filter((e) => e.type === 'fuelLow')).toHaveLength(1);
  expect(world.ships[0]!.thrusting).toBe(false);
  expect(world.ships[0]!.fuel).toBe(0);
});

test('heading turns the shortest way without overshoot', () => {
  const world = createWorld(box());
  const ship = world.ships[0]!;
  ship.angle = 3;
  run(world, 1, { heading: -3 });
  expect(ship.angle).toBeGreaterThan(3);
  run(world, 30, { heading: -3 });
  expect(ship.angle).toBeCloseTo(Math.PI * 2 - 3, 10);
});

test('a gentle touch bounces without damage, a hard one costs shield', () => {
  const level = box();
  fill(level, 0, 200, 300, 100);
  const soft = createWorld(level);
  place(soft, 150, 192, 0, 34);
  expect(run(soft, 30).some((e) => e.type === 'bump' && e.damage > 0)).toBe(false);
  expect(soft.ships[0]!.shield).toBe(SHIP.shield);

  const hard = createWorld(level);
  place(hard, 150, 190, 0, 100);
  const bumps = run(hard, 5).filter((e) => e.type === 'bump');
  expect(bumps).toHaveLength(1);
  expect(hard.ships[0]!.shield).toBeLessThan(SHIP.shield - 40);
  expect(hard.ships[0]!.shield).toBeGreaterThan(SHIP.shield - 55);
  expect(hard.ships[0]!.vy).toBeLessThan(0);
});

test('1px walls hold at top speed, for ships and shots', () => {
  for (const [vx, vy] of [
    [SHIP.maxSpeed, 0],
    [160, 160],
  ] as const) {
    const level = box();
    fill(level, 180, 0, 1, 300);
    const world = createWorld(level);
    place(world, 160, 100, vx, vy);
    run(world, 20);
    expect(world.ships[0]!.x).toBeLessThan(180);
  }
  const level = box();
  fill(level, 200, 0, 1, 300);
  const world = createWorld(level);
  place(world, 100, 150, 230, 0).angle = Math.PI / 2;
  run(world, 1, { fire: true });
  for (let i = 0; i < 60; i++) {
    run(world, 1);
    for (const shot of world.shots) expect(shot.x).toBeLessThanOrEqual(200);
  }
});

test('rests still on rough and sloping ground, then takes off', () => {
  const level = box();
  // A gentle slope with one-pixel steps, and some lumps.
  for (let x = 0; x < 300; x++) {
    const top = 180 + Math.floor(x / 6) + ((x * 7) % 3);
    fill(level, x, top, 1, 300 - top);
  }
  const world = createWorld(level);
  const ship = place(world, 150, 200);
  const events = run(world, 240);
  const { x, y, shield } = ship;
  events.push(...run(world, 240));
  expect(ship.x).toBe(x);
  expect(ship.y).toBe(y);
  expect(ship.shield).toBe(shield);
  expect(events.filter((e) => e.type === 'bump').length).toBeLessThan(3);
  run(world, 40, { thrust: true });
  expect(ship.y).toBeLessThan(y - 15);
});

test('never stuck or embedded in a gap barely wider than the ship', () => {
  const level = box();
  fill(level, 0, 100, 142, 100);
  fill(level, 157, 100, 143, 100);
  fill(level, 0, 199, 300, 1);
  const world = createWorld(level);
  const ship = place(world, 149.5, 80, 0, 0);
  for (let i = 0; i < 600; i++) {
    run(world, 1, { thrust: i % 90 < 10, turn: i % 40 < 20 ? 1 : -1 });
    if (ship.alive) expect(isFree(level.terrain, ship.x, ship.y, SHIP.radius - 0.05)).toBe(true);
  }
  const probe = createWorld(level);
  const s = place(probe, 149.5, 180);
  run(probe, 60);
  run(probe, 60, { thrust: true });
  expect(s.y).toBeLessThan(160);
});

test('a dry ship lying off its pad is written off after a moment', () => {
  const level = padLevel();
  const world = createWorld(level);
  const ship = place(world, 250, 250 - SHIP.radius);
  ship.fuel = 0;
  expect(run(world, 120).some((e) => e.type === 'shipLost')).toBe(false);
  expect(run(world, 60).some((e) => e.type === 'shipLost')).toBe(true);
  expect(ship.lives).toBe(2);
});
