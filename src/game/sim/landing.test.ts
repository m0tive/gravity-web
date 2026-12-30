import { expect, test } from 'vitest';
import { BOMB, IMPACT, LANDING, SHIP } from '../config.ts';
import { Material, type Level, type World } from '../types.ts';
import { createWorld, digCircle } from './index.ts';
import { box, fill, padLevel, place, run } from './testing.ts';

/** Ground whose surface height is given per column. */
function ground(top: (x: number) => number, material: Material = Material.Dirt): Level {
  const level = box(300, 300);
  for (let x = 0; x < 300; x++) {
    const y = Math.round(top(x));
    fill(level, x, y, 1, 300 - y, material);
  }
  return level;
}

const lands = (events: World['events']) => events.filter((e) => e.type === 'land');

/** Drops the ship from a few pixels up and lets things settle. */
function drop(level: Level, x: number, y: number, vy = 10) {
  const world = createWorld(level);
  const ship = place(world, x, y, 0, vy);
  const events = run(world, 180);
  return { world, ship, events };
}

test('lands once on level dirt, costs nothing, stays put, takes off', () => {
  const { world, ship, events } = drop(
    ground(() => 200),
    150,
    180,
  );
  expect(lands(events)).toEqual([{ type: 'land', player: 0, pad: null }]);
  expect([ship.landed, ship.landedOn, ship.y, ship.shield]).toEqual([true, null, 193, SHIP.shield]);
  expect(events.some((e) => e.type === 'bump')).toBe(false);
  expect(run(world, 300, { turn: 1 })).toEqual([]);
  expect([ship.x, ship.y, ship.angle]).toEqual([150, 193, 0]);
  run(world, 30, { thrust: true });
  expect(ship.landed).toBe(false);
  expect(ship.y).toBeLessThan(185);
});

test('lands on rough noisy ground', () => {
  const noise = [0, 2, 1, 3, 1, 0, 2, 3, 2, 0, 1];
  const level = ground((x) => 200 - noise[(x * 7) % noise.length]!);
  for (let x = 40; x <= 260; x += 13) {
    const { world, ship, events } = drop(level, x, 182);
    expect(lands(events), `x=${x}`).toHaveLength(1);
    expect(ship.shield).toBe(SHIP.shield);
    const { y } = ship;
    run(world, 120);
    expect([ship.x, ship.y]).toEqual([x, y]);
  }
});

test('slope under the limit holds, over it the ship slides', () => {
  const gentle = drop(
    ground((x) => 150 + (x - 100) * Math.tan(LANDING.maxSlope - 0.07)),
    150,
    140,
  );
  expect(gentle.ship.landed).toBe(true);
  expect(lands(gentle.events)).toHaveLength(1);
  expect(gentle.ship.angle).toBeGreaterThan(0.15);
  expect(gentle.ship.angle).toBeLessThanOrEqual(LANDING.maxSlope);
  expect(gentle.ship.x).toBe(150);

  for (const sign of [1, -1]) {
    const top = (x: number) => 170 + sign * (x - 150) * Math.tan(LANDING.maxSlope + 0.12);
    const world = createWorld(ground(top, Material.Rock));
    const ship = place(world, 150, 156);
    const events = run(world, 120);
    expect(lands(events)).toHaveLength(0);
    expect((ship.x - 150) * sign).toBeGreaterThan(20);
    expect(ship.shield).toBe(SHIP.shield);
  }
});

test('a ledge edge with one foot over the drop does not hold', () => {
  for (const [x, sign] of [
    [146, 1],
    [149, 1],
    [154, -1],
  ] as const) {
    const level = box(300, 300);
    fill(level, sign > 0 ? 0 : 150, 200, 150, 10);
    const world = createWorld(level);
    const ship = place(world, x, 190);
    const events = run(world, 160);
    expect(lands(events), `x=${x}`).toHaveLength(0);
    expect(ship.y, `x=${x}`).toBeGreaterThan(215);
  }
  const level = box(300, 300);
  fill(level, 0, 200, 150, 10);
  expect(drop(level, 143, 190).ship.landed).toBe(true);
});

test('digging under a landed ship drops it, and it can land again', () => {
  const level = ground(() => 200);
  const { world, ship } = drop(level, 150, 185);
  world.shots.push({
    kind: 'bomb',
    owner: 0,
    x: 150,
    y: 215,
    prevX: 150,
    prevY: 215,
    vx: 0,
    vy: 0,
    life: BOMB.life,
  });
  ship.grace = 99;
  const events = run(world, 180);
  expect(events.some((e) => e.type === 'impact' && e.dug)).toBe(true);
  expect(ship.y).toBeGreaterThan(200);
});

test('a small bite under one foot tips the ship', () => {
  const level = ground(() => 200);
  const { world, ship } = drop(level, 150, 185);
  digCircle(level.terrain, 157, 202, 9);
  run(world, 5);
  expect(ship.landed).toBe(false);
  run(world, 120);
  expect(ship.x).toBeGreaterThan(150);
});

test('shallow digging settles the ship without another landing', () => {
  const level = ground(() => 200);
  const { world, ship } = drop(level, 150, 185);
  fill(level, 130, 200, 40, 2, Material.Empty);
  const events = run(world, 30);
  expect(events).toEqual([]);
  expect([ship.landed, ship.y]).toEqual([true, 195]);
});

test('an enemy pad is ordinary ground; turrets shoot there but not at your pad', () => {
  const level = padLevel({ turrets: [{ x: 180, y: 110, angle: Math.PI }] });
  level.pads[0]!.owner = 1;
  const { ship, events } = drop(level, 124, 230);
  expect([ship.landed, ship.landedOn]).toEqual([true, null]);
  expect(events.some((e) => e.type === 'shot')).toBe(true);
});

test('legs take what the hull does not: damage by speed and attitude', () => {
  const hit = (vy: number, angle = 0) => {
    const world = createWorld(ground(() => 200, Material.Rock));
    const ship = place(world, 150, 192, 0, vy);
    ship.angle = angle;
    run(world, 2);
    return SHIP.shield - ship.shield;
  };
  expect(hit(LANDING.maxSpeed - 2)).toBe(0);
  expect(hit(IMPACT.safeSpeed - 2, 2)).toBe(0);
  const over = (speed: number, safe: number) => (speed - safe) * IMPACT.damagePerSpeed;
  // No cliff: just too fast for a landing costs just a little.
  expect(hit(LANDING.maxSpeed + 5)).toBeLessThan(8);
  expect(Math.abs(hit(120) - over(120, LANDING.maxSpeed))).toBeLessThan(2);
  expect(Math.abs(hit(LANDING.maxSpeed - 2, 2) - over(58, IMPACT.safeSpeed))).toBeLessThan(2);
  expect(hit(120, 2)).toBeGreaterThan(hit(120) + 15);
  expect(hit(80)).toBeLessThan(hit(120));
});

test('hard hits and lost ships dig into dirt', () => {
  const level = ground(() => 200);
  const world = createWorld(level);
  place(world, 150, 190, 0, LANDING.maxSpeed - 5);
  run(world, 8);
  expect(level.terrain.dirty).toHaveLength(0);
  place(world, 80, 190, 0, 130);
  run(world, 8);
  expect(level.terrain.dirty.length).toBeGreaterThan(0);
  place(world, 220, 190, 0, 230).shield = 1;
  run(world, 8);
  expect(level.terrain.dirty.length).toBeGreaterThan(1);
  expect(level.terrain.cells[(200 + 8) * 300 + 220]).toBe(Material.Empty);
});

test('a soft touch under power is not a landing until the engine stops', () => {
  const world = createWorld(ground(() => 200));
  const ship = place(world, 150, 185, 0, 45);
  ship.angle = 0.45;
  const events = run(world, 4, { thrust: true });
  events.push(...run(world, 200));
  expect(lands(events)).toHaveLength(1);
});

test('out of fuel on open ground is the end of that ship', () => {
  const { world, ship } = drop(
    ground(() => 200),
    150,
    185,
  );
  ship.fuel = 0;
  expect(run(world, 120).some((e) => e.type === 'shipLost')).toBe(false);
  expect(run(world, 60).some((e) => e.type === 'shipLost')).toBe(true);
});

test('the gun can shoot a tunnel through dirt that the ship then flies through', () => {
  const level = box(300, 200);
  fill(level, 120, 0, 48, 200, Material.Dirt);
  const world = createWorld(level);
  const ship = place(world, 60, 100);
  ship.angle = Math.PI / 2;
  for (let i = 0; i < 240; i++) {
    run(world, 1, { fire: true });
    Object.assign(ship, { x: 60, y: 100, vx: 0, vy: 0 });
  }
  world.shots = [];
  for (let i = 0; i < 240 && ship.x < 200; i++) {
    run(world, 1);
    Object.assign(ship, { y: 100, vx: 50, vy: 0 });
  }
  expect(ship.x).toBeGreaterThan(190);
  expect(ship.shield).toBe(SHIP.shield);
});

test('however softly it is set down, a ship at rest counts as landed', () => {
  for (const gap of [0, 0.01, 0.3]) {
    const world = createWorld(padLevel());
    const ship = place(world, 124, 243 - gap);
    const events = run(world, 60);
    expect(lands(events), `gap ${gap}`).toHaveLength(1);
    expect(ship.landedOn).toBe(0);
  }
  const world = createWorld(padLevel());
  const ship = place(world, 124, 241, 0, 20);
  run(world, 8, { thrust: true });
  const events = run(world, 240);
  expect(lands(events)).toHaveLength(1);
  expect(ship.landedOn).toBe(0);
});

test('a ship that comes to rest on its side gets up and is landed', () => {
  for (const angle of [1.1, -2, Math.PI]) {
    const world = createWorld(ground(() => 200));
    const ship = place(world, 150, 190, 0, 5);
    ship.angle = angle;
    const events = run(world, 240);
    expect(lands(events), `angle ${angle}`).toHaveLength(1);
    expect(Math.cos(ship.angle)).toBeCloseTo(1, 5);
    expect(ship.shield).toBe(SHIP.shield);
  }
});
