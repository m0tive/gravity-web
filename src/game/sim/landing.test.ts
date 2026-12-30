import { expect, test } from 'vitest';
import { BOMB, IMPACT, LANDING, SHIP } from '../config.ts';
import { Material, type Level, type World } from '../types.ts';
import { TIP_ANGLE } from './ground.ts';
import { createWorld, digCircle } from './index.ts';
import { wrapAngle } from './math.ts';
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
  // Upright on a slope this steep is a leg first: it falls back onto its base, about that leg.
  expect(gentle.ship.x).toBeCloseTo(150, 0);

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

test("an enemy's pad serves like your own, and turrets hold their fire there", () => {
  const level = padLevel({ turrets: [{ x: 180, y: 110, angle: Math.PI }] });
  level.pads[0]!.owner = 1;
  const world = createWorld(level);
  const ship = place(world, 124, 230, 0, 10);
  Object.assign(ship, { fuel: 10, shield: 50, bombs: 0, grace: 0 });
  run(world, 60);
  expect([ship.landed, ship.landedOn]).toEqual([true, 0]);
  const before = { ...ship };
  const events = run(world, 60);
  expect(ship.fuel).toBeGreaterThan(before.fuel);
  expect(ship.shield).toBeGreaterThan(before.shield);
  expect(ship.bombs).toBeGreaterThan(before.bombs);
  expect(events.some((e) => e.type === 'shot')).toBe(false);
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

const flat = () => 200;
const slope = (x: number) => 200 + (x - 150) * Math.tan(0.2);

/** A ship set down at `angle`, at rest, where a ship standing square would touch. */
function setDown(level: Level, angle: number, y = 192.9) {
  const world = createWorld(level);
  const ship = place(world, 150, y, 0, 5);
  ship.angle = angle;
  const events = run(world, 90);
  return { world, ship, events };
}

const onPad = () => padLevel({ pads: [{ x: 126, y: 200, width: 48, owner: 0 }] });
function padAt200() {
  const level = onPad();
  fill(level, 0, 200, 300, 100);
  return level;
}

const GROUNDS = [
  ['a pad', padAt200, 0, true],
  ['rock', () => ground(flat, Material.Rock), 0, true],
  ['dirt', () => ground(flat), 0, false],
  ['a rock slope', () => ground(slope, Material.Rock), 0.197, true],
] as const;

test.each(GROUNDS)('every lean on %s, both ways', (_, level, tilt, hard) => {
  for (let degrees = 0; degrees <= 180; degrees += 5) {
    for (const side of [1, -1]) {
      const lean = (side * degrees * Math.PI) / 180;
      const at = `lean ${side * degrees}`;
      const { ship, events } = setDown(level(), tilt + lean, tilt ? 192.6 : 192.9);
      const off = Math.abs(wrapAngle(ship.angle - tilt));
      if (Math.abs(lean) < TIP_ANGLE - 0.02) {
        expect(ship.landed, at).toBe(true);
        expect(lands(events), at).toHaveLength(1);
        expect(off, at).toBeLessThan(tilt ? 0.1 : 0.02);
        expect(ship.shield, at).toBe(SHIP.shield);
      } else if (Math.abs(lean) > TIP_ANGLE + 0.02) {
        expect(ship.landed, at).toBe(false);
        expect(off, at).toBeGreaterThan(Math.min(Math.abs(lean), Math.PI / 2) - 0.02);
        expect(ship.shield < SHIP.shield, at).toBe(hard);
      }
    }
  }
});

test('it tips at about 40 degrees, and falls back in some tenths of a second', () => {
  expect((TIP_ANGLE * 180) / Math.PI).toBeCloseTo(40.6, 1);
  const world = createWorld(ground(flat, Material.Rock));
  const ship = place(world, 150, 192.9, 0, 5);
  ship.angle = 0.65;
  let steps = 0;
  while (!ship.landed && steps < 200) run(world, ++steps && 1);
  expect(steps).toBeGreaterThan(9);
  expect(steps).toBeLessThan(40);
  // About its right leg: the centre moves away to the left.
  expect(ship.x).toBeLessThan(149);
});

test('every heading step near upright is a landing, at once or after falling back', () => {
  for (let step = -3; step <= 3; step++) {
    const world = createWorld(padAt200());
    const ship = place(world, 150, 191, 0, 30);
    ship.angle = (step * Math.PI) / 16;
    run(world, 60);
    expect([ship.landed, ship.landedOn, ship.shield], `step ${step}`).toEqual([
      true,
      0,
      SHIP.shield,
    ]);
  }
});

test('lying over on hard ground wears a full shield through in about 2.5 s', () => {
  for (const angle of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const world = createWorld(ground(flat, Material.Rock));
    const ship = place(world, 150, 192.9);
    ship.angle = angle;
    let steps = 0;
    const events: World['events'] = [];
    while (ship.alive && steps < 400) events.push(...run(world, ++steps && 1));
    expect(steps).toBeGreaterThan(145);
    expect(steps).toBeLessThan(165);
    expect(events.filter((e) => e.type === 'scrape').length).toBeGreaterThan(5);
    expect(events.filter((e) => e.type === 'scrape').length).toBeLessThan(10);
    expect(events).toContainEqual(expect.objectContaining({ cause: { by: 'scrape' } }));
  }
});

test('turning upright or lifting off saves it', () => {
  for (const side of [1, -1]) {
    const turned = setDown(ground(flat, Material.Rock), side * 1.6);
    const before = turned.ship.shield;
    run(turned.world, 30, { heading: 0 });
    run(turned.world, 90);
    expect(turned.ship.landed).toBe(true);
    expect(before - turned.ship.shield).toBeLessThan(12);

    const flown = setDown(ground(flat, Material.Rock), side * 1.6);
    run(flown.world, 14, { turn: -side });
    run(flown.world, 20, { thrust: true });
    const { shield, y } = flown.ship;
    expect(y).toBeLessThan(190);
    run(flown.world, 5, { thrust: true });
    expect(flown.ship.shield).toBe(shield);
  }
});

test('no drain in spawn grace, nor from a knock against a wall or a ceiling', () => {
  const world = createWorld(ground(flat, Material.Rock));
  const ship = place(world, 150, 192.9);
  Object.assign(ship, { angle: 1.6, grace: 1 });
  run(world, 50);
  expect(ship.shield).toBe(SHIP.shield);

  const level = box(300, 300);
  fill(level, 0, 100, 300, 10, Material.Rock);
  for (const [x, y, vx, vy] of [
    [150, 118, 0, -30],
    [9, 200, -30, 0],
  ] as const) {
    const other = createWorld(level);
    const flying = place(other, x, y, vx, vy);
    flying.angle = 1.6;
    run(other, 20);
    expect(flying.shield).toBe(SHIP.shield);
  }
});

test('a pad does nothing for a ship lying on its side', () => {
  const world = createWorld(padAt200());
  const ship = place(world, 150, 192.9);
  Object.assign(ship, { angle: -1.6, fuel: 10, bombs: 0 });
  run(world, 60);
  expect([ship.landed, ship.landedOn, ship.fuel, ship.bombs]).toEqual([false, null, 10, 0]);
  expect(ship.shield).toBeLessThan(70);
});

test('a leg over the edge of a pad does not hold, leaning or not', () => {
  for (const angle of [-0.5, 0, 0.5]) {
    const level = box(300, 300, { pads: [{ x: 100, y: 200, width: 48, owner: 0 }] });
    fill(level, 100, 200, 48, 5, Material.Metal);
    const world = createWorld(level);
    const ship = place(world, 146, 192.9);
    ship.angle = angle;
    const events = run(world, 120);
    expect(lands(events), `angle ${angle}`).toHaveLength(0);
    expect(ship.x).toBeGreaterThan(148);
  }
});

test('on dirt it just lies there; out of fuel that is the end of it', () => {
  const { world, ship } = setDown(ground(flat), 2);
  run(world, 300);
  expect([ship.landed, ship.shield, ship.angle]).toEqual([false, SHIP.shield, 2]);
  ship.fuel = 0;
  expect(run(world, 200)).toContainEqual(expect.objectContaining({ cause: { by: 'stranded' } }));
});

test('an engine that holds it up stops the drain, one pushing it along the ground does not', () => {
  for (const [angle, drains] of [
    [1, false],
    [-1, false],
    [1.57, true],
    [-1.57, true],
  ] as const) {
    const world = createWorld(ground(flat, Material.Rock));
    const ship = place(world, 150, 192.9);
    ship.angle = angle;
    run(world, 8, { thrust: true });
    expect(ship.shield < SHIP.shield, `angle ${angle}`).toBe(drains);
  }
});
