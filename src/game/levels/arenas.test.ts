import { describe, expect, test } from 'vitest';
import { GUN, SHIP, TILE } from '../config.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import { raycast } from '../sim/terrain.ts';
import { Material, NO_INPUT, type Point, type Terrain } from '../types.ts';
import { ARENAS, findArena } from './arenas.ts';
import { compileLevel, findLevel } from './index.ts';
import { cellAt, shortestWay } from './reach.testing.ts';

const mirrored = ARENAS.filter((a) => a.mirror);

test('every arena is a mirror image but Eyrie, whose bases are one high and one low', () => {
  expect(ARENAS.filter((a) => !a.mirror).map((a) => a.id)).toEqual(['eyrie']);
});

test.each(mirrored.map((a) => [a.name, a.id]))('%s is its own mirror image', (name, id) => {
  const level = compileLevel(findArena(id)!);
  const { width, height, cells } = level.terrain;
  expect([level.name, width]).toEqual([name, 768]);
  let different = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cells[y * width + x] !== cells[y * width + width - 1 - x]) different++;
    }
  }
  expect(different).toBe(0);
  const [left, right] = level.pads;
  expect(right).toEqual({ ...left, x: width - left!.x - left!.width, owner: 1 });
  expect(left!.owner).toBe(0);
  expect(level.starts[1]).toEqual({ x: width - level.starts[0]!.x, y: level.starts[0]!.y });
  // Any other pad belongs to nobody and lies across the middle.
  for (const pad of level.pads.slice(2)) {
    expect([pad.owner, pad.x + pad.width / 2]).toEqual([null, width / 2]);
  }
});

test('Dust Up keeps its pad in the middle', () => {
  expect(compileLevel(findArena('dust-up')!).pads).toHaveLength(3);
  expect(compileLevel(findArena('snow-wall')!).pads).toHaveLength(2);
  expect(compileLevel(findArena('the-bowl-duel')!).pads).toHaveLength(2);
});

test.each(ARENAS.map((a) => a.id))('%s: a ship dropped over a pad lands on it', (id) => {
  const world = createWorld(compileLevel(findArena(id)!), 1, 2);
  world.level.pads.slice(0, 2).forEach((pad, i) => {
    const ship = world.ships[i]!;
    Object.assign(ship, { x: pad.x + pad.width / 2, y: pad.y - SHIP.radius - 12 });
    Object.assign(ship, { landed: false, landedOn: null, vx: 0, vy: 0 });
  });
  for (let i = 0; i < 180; i++) stepWorld(world, [NO_INPUT, NO_INPUT]);
  expect(world.ships.map((s) => [s.alive, s.landed])).toEqual([
    [true, true],
    [true, true],
  ]);
});

test('arenas are found by id for online play, and are not offline maps', () => {
  expect(findLevel('the-bowl-duel')).toBeUndefined();
  expect(findArena('nowhere')).toBeUndefined();
});

const above = (p: Point, by: number) => ({ x: p.x, y: p.y - by });
const sees = (t: Terrain, a: Point, b: Point) => raycast(t, a.x, a.y, b.x, b.y) === null;

describe.each(ARENAS.map((a) => a.id))('%s keeps the bases apart', (id) => {
  const level = compileLevel(findArena(id)!);
  const { terrain } = level;
  const [left, right] = level.pads;
  const starts = level.starts as [Point, Point];

  test('neither pad sees the other, from anywhere along it', () => {
    for (let a = left!.x; a <= left!.x + left!.width; a += 4) {
      for (let b = right!.x; b <= right!.x + right!.width; b += 4) {
        const from = { x: a, y: left!.y - SHIP.radius };
        expect(sees(terrain, from, { x: b, y: right!.y - SHIP.radius })).toBe(false);
      }
    }
  });

  // "About twice": under it the way round stops being a choice worth weighing against a dig.
  test('the open way is about twice the straight line or more', () => {
    const [a, b] = starts;
    const way = shortestWay(terrain, above(a, 4), above(b, 4), SHIP.radius + 1);
    expect(way).toBeLessThan(Infinity);
    expect(way / Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(1.95);
  });

  test('each pad has room to take off and turn', () => {
    for (const pad of [left!, right!]) {
      for (let x = pad.x + SHIP.radius; x < pad.x + pad.width - SHIP.radius; x++) {
        for (let y = pad.y - 5 * TILE; y < pad.y; y++) {
          expect(cellAt(terrain, x, y), `${x},${y}`).toBe(Material.Empty);
        }
      }
    }
  });
});

// Columns of the walls and heaps that divide the bases, where their tops can be sat on.
test.each([
  ['dust-up', [200, 384, 568]],
  ['snow-wall', [384]],
])('%s: no wall top is in gunshot of a starting ship', (id, columns) => {
  const { terrain, starts } = compileLevel(findArena(id)!);
  for (const x of columns) {
    // Down from the passage above to whatever a ship would rest on.
    let y = 6 * TILE;
    expect(cellAt(terrain, x, y)).toBe(Material.Empty);
    while (cellAt(terrain, x, y + SHIP.radius + 1) === Material.Empty) y++;
    for (const start of starts) {
      expect(Math.hypot(x - start.x, y - start.y)).toBeGreaterThan(GUN.speed * GUN.life);
    }
  }
});

test('Snow Wall has no steel inside', () => {
  const { rows } = findArena('snow-wall')!;
  for (const row of rows.slice(1, -1)) expect(row.slice(1, -1)).not.toContain('#');
});

describe('Eyrie, which is not a mirror image', () => {
  const level = compileLevel(findArena('eyrie')!);
  const { terrain } = level;
  const [high, low] = level.pads;
  const [from, to] = level.starts as [Point, Point];

  test('has one base well above the other, and a fuel pad nearer the low one', () => {
    expect(low!.y - high!.y).toBeGreaterThanOrEqual(20 * TILE);
    const [fuel] = level.pads.filter((pad) => pad.owner === null);
    const stop = { x: fuel!.x + fuel!.width / 2, y: fuel!.y - SHIP.radius - 4 };
    const far = (p: Point) => shortestWay(terrain, above(p, 4), stop, SHIP.radius + 1);
    expect(far(to)).toBeLessThan(far(from));
  });

  test('covers the low base from above and leaves the high one open to the sky', () => {
    const covered = (p: Point) => !sees(terrain, above(p, 2), { x: p.x, y: TILE + 1 });
    for (let x = low!.x; x <= low!.x + low!.width; x += 2) {
      expect(covered({ x, y: low!.y })).toBe(true);
    }
    for (let x = high!.x + 4; x <= high!.x + high!.width - 4; x += 2) {
      expect(sees(terrain, { x, y: high!.y - 2 }, { x, y: 5 * TILE })).toBe(true);
    }
  });

  test('keeps the shelf beside the tower out of gunshot sight of the high base', () => {
    for (let x = TILE; x < terrain.width - TILE; x += 4) {
      for (let y = 3 * TILE; y < from.y - 3 * TILE; y += 4) {
        if (cellAt(terrain, x, y) !== Material.Empty) continue;
        if (cellAt(terrain, x, y + SHIP.radius + 1) === Material.Empty) continue;
        if (Math.hypot(x - from.x, y - from.y) > GUN.speed * GUN.life) continue;
        expect(sees(terrain, { x, y }, from), `${x},${y}`).toBe(false);
      }
    }
  });

  test.each([
    ['right', 1, 17],
    ['left', 31, 47],
  ])('is still joined by the %s way when the other side is walled off', (_, first, end) => {
    const cells = terrain.cells.slice();
    // From the middle shelf's lip down to the floor, on one side.
    for (let y = 44 * TILE; y < 55 * TILE; y++) {
      cells.fill(Material.Rock, y * terrain.width + first * TILE, y * terrain.width + end * TILE);
    }
    const walled = { ...terrain, cells };
    expect(shortestWay(walled, above(from, 4), above(to, 4), SHIP.radius + 1)).toBeLessThan(
      Infinity,
    );
  });
});
