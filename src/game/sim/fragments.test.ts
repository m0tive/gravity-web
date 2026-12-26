import { expect, test } from 'vitest';
import { CRASH, FRAGMENT, LANDING, PAD_SLAB, SHIP } from '../config.ts';
import { Material, type Level, type World } from '../types.ts';
import { loseShip } from './damage.ts';
import { throwFragments } from './fragments.ts';
import { createWorld } from './index.ts';
import { box, fill, place, run } from './testing.ts';

const dirtCells = (level: Level, x = 0, y = 0, w = 300, h = 300) => {
  let n = 0;
  for (let cy = y; cy < y + h; cy++) {
    for (let cx = x; cx < x + w; cx++) {
      if (level.terrain.cells[cy * level.terrain.width + cx] === Material.Dirt) n++;
    }
  }
  return n;
};

/** Loses the ship at (x, y) and runs until the last fragment is gone. */
function explode(world: World, x: number, y: number) {
  const ship = place(world, x, y);
  loseShip(world, ship, { by: 'stranded' });
  const thrown = world.fragments.length;
  ship.lives = 0;
  return { thrown, events: run(world, 150) };
}

function floor(material: Material): Level {
  const level = box();
  fill(level, 0, 200, 300, 100, material);
  return level;
}

test('pits are dug in dirt around the crater, and the list empties', () => {
  const level = floor(Material.Dirt);
  const world = createWorld(level);
  const before = dirtCells(level);
  const { thrown, events } = explode(world, 150, 170);
  const [least, most] = FRAGMENT.ship;
  expect(thrown).toBeGreaterThanOrEqual(least);
  expect(thrown).toBeLessThanOrEqual(most);
  expect(world.fragments).toEqual([]);
  const chips = events.filter((e) => e.type === 'chip');
  expect(chips.length).toBeGreaterThan(3);
  for (const chip of chips) {
    expect(Math.hypot(chip.x - 150, chip.y - 170)).toBeGreaterThan(CRASH.lostCrater);
  }
  // The crater does not reach the floor, so all of this is pits, and each is small.
  const dug = before - dirtCells(level);
  expect(dug).toBeGreaterThan(chips.length);
  expect(dug).toBeLessThan(chips.length * 14);
  expect(dirtCells(level, 0, 205)).toBe(300 * 95);
});

test('rock and steel just stop them', () => {
  for (const material of [Material.Rock, Material.Metal]) {
    const level = floor(material);
    const world = createWorld(level);
    const cells = level.terrain.cells.slice();
    const { events } = explode(world, 150, 170);
    expect(events.filter((e) => e.type === 'chip')).toEqual([]);
    expect(level.terrain.cells).toEqual(cells);
    expect(world.fragments).toEqual([]);
  }
});

test('they fall through the lattice of a girder and pit the ground below it', () => {
  const level = box(300, 300, { pads: [{ x: 0, y: 150, width: 300, owner: 0 }] });
  fill(level, 0, 150, 300, PAD_SLAB, Material.Metal);
  fill(level, 0, 180, 300, 120, Material.Dirt);
  const world = createWorld(level);
  const { events } = explode(world, 150, 120);
  const chips = events.filter((e) => e.type === 'chip');
  expect(chips.length).toBeGreaterThan(2);
  for (const chip of chips) expect(chip.y).toBeGreaterThanOrEqual(179);
  for (let x = 0; x < 300; x++) {
    for (let y = 150; y < 150 + PAD_SLAB; y++) {
      expect(level.terrain.cells[y * 300 + x]).toBe(Material.Metal);
    }
  }
});

test('the same seed gives the same pits, another seed different ones', () => {
  const go = (seed: number) => {
    const level = floor(Material.Dirt);
    const world = createWorld(level, seed);
    explode(world, 150, 170);
    return level.terrain.cells;
  };
  expect(go(5)).toEqual(go(5));
  expect(go(6)).not.toEqual(go(5));
});

test('no more than the cap are ever alive', () => {
  const world = createWorld(box());
  for (let i = 0; i < 40; i++) throwFragments(world, 'ship', 150, 150);
  expect(world.fragments).toHaveLength(FRAGMENT.max);
});

test('a bomb and a fallen turret throw them, a bullet does not', () => {
  const shoot = (kind: 'bomb' | 'bullet') => {
    const world = createWorld(floor(Material.Dirt));
    world.shots.push({
      kind,
      owner: 0,
      x: 150,
      y: 190,
      prevX: 150,
      prevY: 190,
      vx: 0,
      vy: 120,
      life: 1,
    });
    run(world, 6);
    return world.fragments.length;
  };
  expect(shoot('bullet')).toBe(0);
  expect(shoot('bomb')).toBeGreaterThan(0);

  const level = floor(Material.Dirt);
  level.turrets = [{ x: 150, y: 192, angle: 0 }];
  const world = createWorld(level);
  world.turrets[0]!.hp = 0;
  world.shots.push({
    kind: 'bullet',
    owner: 0,
    x: 10,
    y: 190,
    prevX: 10,
    prevY: 190,
    vx: 0,
    vy: 600,
    life: 1,
  });
  const events = run(world, 2);
  expect(events.some((e) => e.type === 'turretLost')).toBe(true);
  expect(world.fragments.length).toBeGreaterThan(0);
});

test('a pit that takes a turret mount away drops the turret', () => {
  const level = box(300, 300, { turrets: [{ x: 150, y: 192, angle: 0 }] });
  // All that holds it is one cell of dirt.
  fill(level, 150, 200, 1, 1, Material.Dirt);
  const world = createWorld(level);
  world.fragments.push({
    x: 150.5,
    y: 197,
    prevX: 150.5,
    prevY: 197,
    vx: 0,
    vy: 200,
    life: 1,
    span: 1,
    size: 1,
  });
  const events = run(world, 3);
  expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['chip', 'turretLost']));
  expect(world.turrets).toEqual([]);
});

test('a ship can still land all along a flat ledge after ships explode just above it', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const level = floor(Material.Dirt);
    const world = createWorld(level, seed);
    // High enough that the craters miss the ledge, so only fragments touch it.
    for (const x of [110, 150, 190]) {
      const ship = place(world, x, 200 - CRASH.lostCrater - 6);
      loseShip(world, ship, { by: 'stranded' });
      ship.lives = 3;
      run(world, 150);
    }
    expect(dirtCells(level, 0, 200, 300, 100), `seed ${seed}`).toBeLessThan(300 * 100 - 40);
    for (let x = 60; x <= 240; x += 3) {
      const ship = place(world, x, 186, 0, 10);
      Object.assign(ship, { alive: true, angle: 0, shield: SHIP.shield });
      run(world, 120);
      expect(ship.landed, `seed ${seed} x ${x}`).toBe(true);
      expect(ship.shield).toBe(SHIP.shield);
      expect(Math.abs(ship.angle)).toBeLessThanOrEqual(LANDING.maxSlope);
    }
  }
});
