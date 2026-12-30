import { expect, test } from 'vitest';
import { CRASH, IMPACT, PLOUGH, SHIP, TURRET } from '../config.ts';
import { Material, type World } from '../types.ts';
import { HEADINGS, SHAPES } from '../shipShape.ts';
import { isFree } from './collide.ts';
import { createWorld } from './index.ts';
import { box, clearOfGround, fill, padLevel, place, run } from './testing.ts';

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
const free = (world: World) => clearOfGround(world.level.terrain, world.ships[0]!);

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

test('a head-on crash costs most of what it does against rock, and is not free', () => {
  for (const speed of [CRASH.minSpeed + 5, 100, 130]) {
    const soft = wall(speed);
    const hard = wall(speed, Material.Rock);
    const events = run(soft.world, 60);
    run(hard.world, 60);
    expect(lost(soft.ship.shield)).toBeGreaterThan(20);
    expect(lost(soft.ship.shield) / lost(hard.ship.shield)).toBeGreaterThan(0.6);
    expect(lost(soft.ship.shield) / lost(hard.ship.shield)).toBeLessThan(1);
    expect(events).toContainEqual(expect.objectContaining({ type: 'plough' }));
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

test('the engine pushes it in, two to three and a half ship lengths on a full shield, then it is lost', () => {
  const { world, ship } = wall(0, Material.Dirt, 100);
  let deepest = 0;
  const events = [];
  for (let i = 0; i < 600 && ship.alive; i++) {
    events.push(...run(world, 1, { thrust: true }));
    if (ship.alive) deepest = Math.max(deepest, ship.x + SHIP.radius - FACE);
  }
  expect(deepest / (SHIP.radius * 2)).toBeGreaterThan(2);
  expect(deepest / (SHIP.radius * 2)).toBeLessThan(3.5);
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

/** The cells of the outline of a ship at a heading (in 32nds of a turn) drawn at (x, y). */
const outline = (heading: number, x: number, y: number) =>
  SHAPES[heading]!.map(([dx, dy]) => (Math.floor(y) + dy) * 300 + Math.floor(x) + dx);
const dug = (before: Uint8Array, world: World) =>
  [...before.keys()].filter((i) => before[i] !== world.level.terrain.cells[i]);
const sorted = (cells: Iterable<number>) => [...new Set(cells)].sort((a, b) => a - b);
const headingOf = (i: number) => (i / HEADINGS) * Math.PI * 2;

test('what goes is the outline as drawn, cell for cell, at every heading', () => {
  for (let heading = 0; heading < HEADINGS; heading++) {
    const level = box(300, 300, { gravity: 0 });
    fill(level, 100, 100, 100, 100, Material.Dirt);
    const world = createWorld(level);
    Object.assign(place(world, 150.4, 149.6), { angle: headingOf(heading), carved: true });
    const before = level.terrain.cells.slice();
    run(world, 1);
    expect(dug(before, world), `heading ${heading}`).toEqual(
      sorted(outline(heading, 150.4, 149.6)),
    );
  }
});

test('the tunnel it pushes is its outline carried along, nose first or not', () => {
  for (const heading of [8, 6, 11]) {
    const { world, ship } = wall(0);
    ship.angle = headingOf(heading);
    const before = world.level.terrain.cells.slice();
    const swept: number[] = [];
    for (let i = 0; i < 70; i++) {
      const { x, y } = ship;
      run(world, 1, { thrust: true });
      // A step may go in two halves.
      swept.push(...outline(heading, (x + ship.x) / 2, (y + ship.y) / 2));
      swept.push(...outline(heading, ship.x, ship.y));
    }
    const gone = dug(before, world);
    expect(gone.length).toBeGreaterThan(100);
    expect(sorted(swept)).toEqual(expect.arrayContaining(gone));
    expect(gone).toEqual(
      expect.arrayContaining(outline(heading, ship.x, ship.y).filter((i) => i % 300 >= FACE)),
    );
  }
});

test('turning in a print carves it wider, and is paid for', () => {
  const { world, ship } = wall(0);
  run(world, 60, { thrust: true });
  run(world, 60);
  const before = world.level.terrain.cells.slice();
  const shield = ship.shield;
  run(world, 30, { turn: 1 });
  expect(dug(before, world).length).toBeGreaterThan(20);
  expect(ship.shield).toBeLessThan(shield);
  expect(free(world)).toBe(true);
});

test('it can turn round in its tunnel and fly out again', () => {
  const { world, ship } = wall(0);
  run(world, 60, { thrust: true });
  run(world, 43, { turn: 1 });
  run(world, 90, { thrust: true });
  expect(ship.x).toBeLessThan(FACE - 30);
  expect(ship.alive).toBe(true);
});

test('at rest in its print it stays: no jitter, nothing dug, nothing paid', () => {
  for (const [angle, vx, vy] of [
    [EAST, 100, 0],
    [Math.PI, 0, 100],
    [EAST + 0.8, 80, 65],
  ] as const) {
    const level = box(300, 300);
    fill(level, FACE, 0, 100, 300, Material.Dirt);
    fill(level, 0, 200, 300, 100, Material.Dirt);
    const world = createWorld(level);
    const down = vy > 0;
    const ship = place(world, down ? 100 : 190, down ? 190 : 100, vx, vy);
    ship.angle = angle;
    run(world, 180);
    expect(isFree(level.terrain, ship.x, ship.y, SHIP.radius), 'in its print').toBe(false);
    const at = [Math.round(ship.x), Math.round(ship.y)];
    const shield = ship.shield;
    const cells = level.terrain.cells.slice();
    for (let i = 0; i < 300; i++) {
      expect(run(world, 1)).toEqual([]);
      expect([Math.round(ship.x), Math.round(ship.y)]).toEqual(at);
    }
    expect([ship.shield, dug(cells, world)]).toEqual([shield, []]);
  }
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
  // A landing a bit too hard sinks the feet in, and costs a bit.
  place(world, 150, 192, 0, CRASH.minSpeed - 2);
  run(world, 8);
  expect(lost(ship.shield)).toBeGreaterThan(0);
  expect(lost(ship.shield)).toBeLessThan(16);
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
  // A stalk of dirt under each foot.
  fill(ledge, 144, 200, 1, 6, Material.Dirt);
  fill(ledge, 156, 200, 1, 6, Material.Dirt);
  const two = createWorld(ledge);
  place(two, 150, 193, 0, 0, 1);
  const sitter = two.ships[1]!;
  run(two, 30);
  expect(sitter.landed).toBe(true);
  // Nose first up the right one.
  place(two, 156, 214, 0, -90, 0);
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

const FROM = {
  side: [1, 0],
  above: [0, 1],
  below: [0, -1],
} as const;

/** A ship flown from 20 px off, nose first, at a single pixel or a wall of dirt; no gravity. */
function meet(what: 'pixel' | 'wall', from: keyof typeof FROM, speed: number, thrust: boolean) {
  const [ux, uy] = FROM[from];
  const level = box(300, 300, { gravity: 0 });
  if (what === 'pixel') fill(level, 150, 150, 1, 1, Material.Dirt);
  else if (ux) fill(level, 150, 0, 150, 300, Material.Dirt);
  else fill(level, 0, uy > 0 ? 150 : 0, 300, uy > 0 ? 150 : 151, Material.Dirt);
  const world = createWorld(level);
  const ship = place(world, 150 - ux * 20, 150 - uy * 20, ux * speed, uy * speed);
  // From above it comes down on its nose: upright it would be landing.
  ship.angle = Math.atan2(ux, -uy);
  const before = dirt(world);
  const along = () => (ship.x - 150) * ux + (ship.y - 150) * uy;
  // Until well past the pixel, short of the rock round the level.
  const events = [];
  for (let i = 0; i < 90 && ship.alive && along() < 20; i++) {
    events.push(...run(world, 1, { thrust }));
  }
  return { world, ship, events, cells: before - dirt(world), along: along() };
}

test('gently, dirt stops a ship free of charge, be it a wall or a single pixel', () => {
  for (const what of ['pixel', 'wall'] as const) {
    for (const from of ['side', 'above', 'below'] as const) {
      const { ship, cells, along } = meet(what, from, 20, false);
      expect([ship.shield, cells], `${what} ${from}`).toEqual([SHIP.shield, 0]);
      expect(along, `${what} ${from}`).toBeLessThan(0);
    }
  }
});

test('faster or under power it cuts in, and pays by the cells cut and nothing else', () => {
  for (const what of ['pixel', 'wall'] as const) {
    for (const from of ['side', 'above', 'below'] as const) {
      for (const [speed, thrust] of [
        [50, false],
        [100, false],
        [150, false],
        [20, true],
      ] as const) {
        const { ship, cells } = meet(what, from, speed, thrust);
        const name = `${what} ${from} ${speed} ${thrust}`;
        expect(cells, name).toBeGreaterThan(0);
        if (ship.alive) expect(lost(ship.shield), name).toBeCloseTo((PLOUGH.cost * cells) / 13, 5);
      }
    }
  }
});

test('a fast ship is neither stopped nor turned aside by one pixel', () => {
  for (const from of ['side', 'above', 'below'] as const) {
    for (const speed of [50, 100, 150]) {
      const { ship, along } = meet('pixel', from, speed, false);
      expect(along, `${from} ${speed}`).toBeGreaterThan(15);
      expect(lost(ship.shield)).toBeLessThan(1);
      expect(Math.abs(FROM[from][0] ? ship.vy : ship.vx)).toBeLessThan(1e-9);
    }
  }
});

test('a graze scrapes and slides on: only the speed into the wall is paid for', () => {
  const graze = (speed: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    const { world, ship } = wall(Math.cos(a) * speed);
    Object.assign(ship, { vy: Math.sin(a) * speed, angle: EAST + a, y: 40 });
    run(world, 45);
    return { cost: lost(ship.shield), along: ship.vy };
  };
  const shallow = graze(130, 70);
  expect(shallow.cost).toBeGreaterThan(1);
  expect(shallow.cost).toBeLessThan(15);
  // Still sliding, not ploughing a furrow to a stop.
  expect(shallow.along).toBeGreaterThan(50);
  expect(graze(130, 45).cost).toBeLessThan(53);
  // No jump where gentle ends: 38 into the wall.
  expect(graze(Math.hypot(37.9, 120), 72.5).cost).toBe(0);
  expect(graze(Math.hypot(38.1, 120), 72.5).cost).toBeLessThan(1);
});

test('a crash into dirt thuds once, by how hard it was; a stray pixel does not', () => {
  const thuds = (speed: number) => {
    const { world } = wall(speed);
    return run(world, 60).filter((e) => e.type === 'bump' && e.damage > 0);
  };
  for (const speed of [100, 130]) {
    const [thud, ...more] = thuds(speed);
    expect([thud?.type === 'bump' && thud.dug, more]).toEqual([true, []]);
    // A little air drag on the way there.
    expect(thud?.type === 'bump' ? thud.damage : 0).toBeCloseTo(speed - IMPACT.safeSpeed, -1);
  }
  expect(thuds(CRASH.minSpeed - 5)).toEqual([]);
  expect(meet('pixel', 'side', 150, false).events.filter((e) => e.type === 'bump')).toEqual([]);
});

test('under full engine it is never held fast, from rest in its print at any heading', () => {
  for (const gravity of [0, 42]) {
    for (let heading = 0; heading < HEADINGS; heading++) {
      const level = box(600, 600, { gravity });
      fill(level, 100, 100, 400, 400, Material.Dirt);
      const world = createWorld(level);
      const ship = place(world, 300, 300);
      Object.assign(ship, { angle: headingOf(heading), carved: true, grace: 99 });
      run(world, 1);
      Object.assign(ship, { x: 300, y: 300, vx: 0, vy: 0 });
      run(world, 60, { thrust: true });
      const { x, y } = ship;
      run(world, 60, { thrust: true });
      // A crawl: far below what a second of free flight under this engine gives.
      const speed = Math.hypot(ship.x - x, ship.y - y);
      expect(speed, `g ${gravity} heading ${heading}`).toBeGreaterThan(12);
      expect(speed, `g ${gravity} heading ${heading}`).toBeLessThan(55);
    }
  }
});

test('dirt slows it on the way in, and backing out is free and unslowed', () => {
  const { world, ship } = wall(130);
  run(world, 6);
  expect(ship.vx).toBeLessThan(110);
  run(world, 60);
  const shield = ship.shield;
  Object.assign(ship, { vx: -60, vy: 0 });
  run(world, 20);
  expect(ship.vx).toBeLessThan(-55);
  expect(ship.shield).toBe(shield);
});

test('taking off tilted beside a wall of dirt costs nothing to speak of', () => {
  for (const tilt of [0.15, 0.3, 0.5]) {
    const level = box(300, 300);
    fill(level, 0, 200, 300, 100, Material.Dirt);
    fill(level, FACE, 0, 100, 300, Material.Dirt);
    const world = createWorld(level);
    const ship = place(world, FACE - 8, 192);
    run(world, 60);
    ship.angle = tilt;
    run(world, 90, { thrust: true });
    expect(lost(ship.shield), `tilt ${tilt}`).toBeLessThan(5);
    expect(ship.y).toBeLessThan(150);
  }
});

test('a glancing hit slower into the ground than a crash starts at is free', () => {
  // 100 px/s at 70 degrees from head-on: 34 into the wall.
  const a = (70 * Math.PI) / 180;
  const { world, ship } = wall(Math.cos(a) * 100);
  ship.vy = Math.sin(a) * 100;
  run(world, 30);
  expect(ship.shield).toBe(SHIP.shield);
});

test('a dry ship at rest in its print is lost as stranded, like any other', () => {
  for (const [angle, vx, vy] of [
    [EAST, 100, 0],
    [EAST, 130, 40],
    [Math.PI, 0, 100],
    [EAST + 0.8, 80, 65],
    [-EAST - 0.6, -100, 80],
  ] as const) {
    const level = box(400, 300);
    fill(level, 200, 0, 100, 300, Material.Dirt);
    fill(level, 0, 0, 100, 300, Material.Dirt);
    fill(level, 0, 200, 400, 100, Material.Dirt);
    const world = createWorld(level);
    const x = vx > 0 ? 188 : vx < 0 ? 112 : 150;
    const ship = place(world, x, vy > 50 ? 180 : 100, vx, vy);
    Object.assign(ship, { angle, fuel: 0 });
    const events = run(world, 480);
    expect(events, `${angle} ${vx} ${vy}`).toContainEqual(
      expect.objectContaining({ type: 'shipLost', cause: { by: 'stranded' } }),
    );
  }
});
