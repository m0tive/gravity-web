import { describe, expect, test } from 'vitest';
import { GUN, SHIP, TILE } from '../config.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import { raycast } from '../sim/terrain.ts';
import { Material, NO_INPUT, type Point, type Terrain } from '../types.ts';
import { ARENAS, findArena } from './arenas.ts';
import { compileLevel, findLevel } from './index.ts';
import { cellAt, disc, flood, shortestWay } from './reach.testing.ts';
import { GREEN_HOLLOW } from './training.ts';

test.each(['the-bowl-duel', 'dust-up', 'snow-wall'])(
  '%s: the pads mirror each other, though the caves round them differ a little',
  (id) => {
    const level = compileLevel(findArena(id)!);
    const { width } = level.terrain;
    const [left, right] = level.pads;
    expect(right).toEqual({ ...left, x: width - left!.x - left!.width, owner: 1 });
    expect(left!.owner).toBe(0);
    expect(level.starts[1]).toEqual({ x: width - level.starts[0]!.x, y: level.starts[0]!.y });
    // Any other pad belongs to nobody and lies across the middle.
    for (const pad of level.pads.slice(2)) {
      expect([pad.owner, pad.x + pad.width / 2]).toEqual([null, width / 2]);
    }
  },
);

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

/** The ground with all that can be dug taken away: what is left stops any ship. */
const dugOut = (t: Terrain): Terrain => ({
  ...t,
  cells: t.cells.map((m) => (m === Material.Dirt ? Material.Empty : m)),
});

/** A copy with rock across the columns given, over every row outside [from, to). */
function shut(t: Terrain, left: number, right: number, from: number, to: number): Terrain {
  const cells = t.cells.slice();
  for (let y = 0; y < t.height; y++) {
    if (y >= from * TILE && y < to * TILE) continue;
    cells.fill(Material.Rock, y * t.width + left * TILE, y * t.width + right * TILE);
  }
  return { ...t, cells };
}

const joined = (t: Terrain, a: Point, b: Point, digging: boolean) =>
  flood(t, above(a, 4), SHIP.radius, digging).some(
    (p) => Math.hypot(p.x - b.x, p.y - (b.y - 4)) < 6,
  );

test.each(ARENAS.map((a) => a.id))('%s: digging is a short cut, but never a straight one', (id) => {
  const { terrain, starts } = compileLevel(findArena(id)!);
  const [a, b] = starts as [Point, Point];
  const soft = dugOut(terrain);
  const rock = raycast(soft, a.x, a.y - 4, b.x, b.y - 4);
  expect(rock).not.toBeNull();
  const open = shortestWay(terrain, above(a, 4), above(b, 4), SHIP.radius + 1);
  const dug = shortestWay(soft, above(a, 4), above(b, 4), SHIP.radius + 1);
  expect(dug).toBeLessThan(0.8 * open);
});

describe('the wall of Snow Wall', () => {
  const { terrain, starts } = compileLevel(findArena('snow-wall')!);
  const [a, b] = starts as [Point, Point];
  /** The columns the wall leans about in; it stands between rows 12 and the floor. */
  const [left, right] = [16, 32];

  test('has rock all through its lower half: no mining across by the pads, or under', () => {
    expect(joined(shut(terrain, left, right, 37, 67), a, b, true)).toBe(false);
  });

  test.each([
    ['high', 19, 24, 21],
    ['low', 30, 36, 33],
  ])('can be shot through at the %s weak point', (_, from, to, row) => {
    const only = shut(terrain, left, right, from, to);
    expect(joined(only, a, b, true)).toBe(true);
    expect(joined(only, a, b, false)).toBe(false);
    let snow = 0;
    for (let x = left * TILE; x < right * TILE; x++) {
      const material = cellAt(terrain, x, row * TILE + TILE / 2);
      expect(material).not.toBe(Material.Rock);
      if (material === Material.Dirt) snow++;
    }
    // Two or three shots' worth.
    expect(snow).toBeGreaterThan(0);
    expect(snow).toBeLessThanOrEqual(3 * TILE);
  });
});

describe.each([...ARENAS, GREEN_HOLLOW].map((s) => [s.id, s] as const))(
  '%s: weapon crate spots',
  (_, source) => {
    const level = compileLevel(source);
    const { terrain, starts, crates } = level;
    const soft = dugOut(terrain);

    test('are one or two, each resting somewhere with room for a ship', () => {
      expect(crates.length).toBeGreaterThanOrEqual(1);
      expect(crates.length).toBeLessThanOrEqual(2);
      for (const crate of crates) {
        for (const [dx, dy] of disc(SHIP.radius)) {
          expect(cellAt(terrain, crate.x + dx, crate.y + dy)).toBe(Material.Empty);
        }
        expect(sees(terrain, crate, { x: crate.x, y: crate.y + TILE })).toBe(false);
      }
    });

    test('can be reached from every start, about equally far', () => {
      // By air where both can, and otherwise through what can be dug.
      const ways = crates.map((crate) => {
        const through = (t: Terrain) =>
          starts.map((s) => shortestWay(t, above(s, 4), crate, SHIP.radius + 1));
        const open = through(terrain);
        return open.every((way) => way < Infinity) ? open : through(soft);
      });
      for (const way of ways.flat()) expect(way).toBeLessThan(Infinity);
      if (starts.length < 2) return;
      // A pair may have one nearer each, so the nearest are held against each other, and so on.
      const [first, second] = [0, 1].map((i) => ways.map((w) => w[i]!).sort((x, y) => x - y));
      first!.forEach((way, i) => {
        expect(Math.abs(way - second![i]!) / Math.max(way, second![i]!)).toBeLessThan(0.12);
      });
    });
  },
);

test.each([...ARENAS, GREEN_HOLLOW].map((s) => [s.id, s] as const))(
  '%s has rock inside its border',
  (_, source) => {
    const inside = source.rows.slice(1, -1).map((row) => row.slice(1, -1));
    expect(inside.join('').split('#').length - 1).toBeGreaterThanOrEqual(20);
  },
);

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
