import { describe, expect, test } from 'vitest';
import { GUN, LANDING, SHIP, TILE, TURRET } from '../config.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import { raycast } from '../sim/terrain.ts';
import { Material, NO_INPUT, type Point, type Terrain } from '../types.ts';
import { ARENAS, findArena } from './arenas.ts';
import { compileLevel, findLevel } from './index.ts';
import { cellAt, disc, flood, shortestWay } from './reach.testing.ts';
import { GREEN_HOLLOW } from './training.ts';

test.each(['the-bowl-duel', 'dust-up', 'snow-wall'])('%s: the pads mirror each other', (id) => {
  const level = compileLevel(findArena(id)!);
  const { width } = level.terrain;
  const [left, right] = level.pads;
  expect(right).toEqual({ ...left, x: width - left!.x - left!.width, owner: 1 });
  expect(left!.owner).toBe(0);
  expect(level.starts[1]).toEqual({ x: width - level.starts[0]!.x, y: level.starts[0]!.y });
  // Any other pad belongs to nobody, and lies across the middle or has its like across it.
  const others = level.pads.slice(2);
  for (const pad of others) {
    expect(pad.owner).toBeNull();
    expect(others.some((other) => other.x === width - pad.x - pad.width)).toBe(true);
  }
});

test.each(ARENAS.map((a) => a.id))(
  '%s: every base has a fuel pad within a tank',
  (id) => {
    const level = compileLevel(findArena(id)!);
    const fuel = level.pads.filter((pad) => pad.owner === null);
    expect(fuel.length).toBeGreaterThan(0);
    // A tank is 40 s of thrust: this far is a third of it or so, flown without hurry.
    for (const start of level.starts) {
      const near = Math.min(
        ...fuel.map((pad) => {
          const stop = { x: pad.x + pad.width / 2, y: pad.y - SHIP.radius - 4 };
          return shortestWay(level.terrain, above(start, 4), stop, SHIP.radius + 1);
        }),
      );
      expect(near).toBeLessThan(1600);
    }
  },
  30_000,
);

test.each(ARENAS.map((a) => a.id))(
  '%s: the guns are dealt evenly, and never see a base',
  (id) => {
    const { terrain, starts, turrets } = compileLevel(findArena(id)!);
    expect(turrets.length).toBeLessThanOrEqual(4);
    const soft = dugOut(terrain);
    // By air where both can, and otherwise through what can be dug.
    const opened = turrets.map((gun) =>
      starts.every((s) => shortestWay(terrain, above(s, 4), gun, SHIP.radius + 1) < Infinity),
    );
    const ways = starts.map((start) => {
      for (const gun of turrets) {
        // On the pad and lifting straight off it: out of range, or with something in between.
        for (const rise of [0, 3 * TILE]) {
          const ship = above(start, rise);
          if (Math.hypot(gun.x - ship.x, gun.y - ship.y) <= TURRET.range + SHIP.radius) {
            expect(sees(terrain, gun, ship), `gun ${gun.x / TILE},${gun.y / TILE}`).toBe(false);
          }
        }
      }
      return turrets
        .map((gun, i) =>
          shortestWay(opened[i] ? terrain : soft, above(start, 4), gun, SHIP.radius + 1),
        )
        .sort((x, y) => x - y);
    });
    // A pair may have one nearer each, so the nearest are held against each other, and so on.
    ways[0]!.forEach((a, i) => {
      const b = ways[1]![i]!;
      expect(Math.abs(a - b) / Math.max(a, b)).toBeLessThan(0.15);
    });
  },
  60_000,
);

test.each([...ARENAS, GREEN_HOLLOW].map((s) => [s.id, s] as const))(
  '%s has no slit or pocket too thin for a ship',
  (_, source) => {
    const { terrain, starts } = compileLevel(source);
    const { width, height, cells } = terrain;
    // How far each empty pixel is from the nearest place the middle of a ship can be.
    const far = new Int32Array(width * height).fill(-1);
    const queue: number[] = [];
    for (const p of flood(terrain, above(starts[0]!, 4), SHIP.radius + 1, false)) {
      const i = p.y * width + p.x;
      far[i] = 0;
      queue.push(i);
    }
    const deep = new Set<string>();
    for (const i of queue) {
      // Beyond the ship's own reach by more than a tile: a corner is never that deep.
      if (far[i]! > SHIP.radius + 1 + TILE) {
        deep.add(`${Math.floor((i % width) / TILE)},${Math.floor(i / width / TILE)}`);
      }
      for (const j of [i - 1, i + 1, i - width, i + width]) {
        if (far[j] !== -1 || cells[j] !== Material.Empty) continue;
        far[j] = far[i]! + 1;
        queue.push(j);
      }
    }
    expect([...deep]).toEqual([]);
  },
  60_000,
);

test.each(ARENAS.map((a) => a.id))('%s is much taller than a screen, and than wide', (id) => {
  const { rows } = findArena(id)!;
  expect(rows[0]!.length).toBeGreaterThanOrEqual(48);
  expect(rows[0]!.length).toBeLessThanOrEqual(72);
  expect(rows.length).toBeGreaterThanOrEqual(1.5 * rows[0]!.length);
  // Above this the cave's canvas would be taller than some phones allow.
  expect(rows.length * TILE).toBeLessThan(4096);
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
  // Dust Up is allowed less: its walls are as drawn, and there is still no straight way through.
  test('the open way is much longer than the straight line', () => {
    const [a, b] = starts;
    const way = shortestWay(terrain, above(a, 4), above(b, 4), SHIP.radius + 1);
    expect(way).toBeLessThan(Infinity);
    expect(way / Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(
      id === 'dust-up' ? 1.75 : 1.95,
    );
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

test.each(ARENAS.map((a) => a.id))(
  '%s: nobody can be shot on their pad from somewhere to rest within gunshot',
  (id) => {
    const { terrain, starts, pads } = compileLevel(findArena(id)!);
    const reach = GUN.speed * GUN.life;
    const spots: string[] = [];
    starts.forEach((start, team) => {
      const own = pads[team]!;
      for (let x = Math.round(Math.max(TILE, start.x - reach)); x < start.x + reach; x += 4) {
        for (let y = Math.round(start.y - reach); y < start.y + reach; y += 2) {
          // Somewhere to rest: room for the ship, and ground under both feet.
          const half = LANDING.legSpan / 2;
          if (disc(SHIP.radius - 1).some(([dx, dy]) => cellAt(terrain, x + dx, y + dy))) continue;
          if (!cellAt(terrain, x - half, y + SHIP.radius + 1)) continue;
          if (!cellAt(terrain, x + half, y + SHIP.radius + 1)) continue;
          // Beside the pad itself is not safe: it is in plain view of whoever sits there.
          if (Math.abs(y - start.y) < 8 && Math.abs(x - start.x) < own.width) continue;
          if (Math.hypot(x - start.x, y - start.y) > reach) continue;
          if (sees(terrain, { x, y }, start)) spots.push(`${team}: ${x / TILE},${y / TILE}`);
        }
      }
    });
    expect(spots).toEqual([]);
  },
);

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
  const { terrain, starts, pads } = compileLevel(findArena('snow-wall')!);
  const [a, b] = starts as [Point, Point];
  /** The columns the wall leans about in; it stands between row 38 and the floor. */
  const [left, right] = [22, 41];
  const rocky = (y: number) => {
    for (let x = left * TILE; x < right * TILE; x++) {
      if (cellAt(terrain, x, y) === Material.Rock) return true;
    }
    return false;
  };

  test('has rock in no more than about a third of its height', () => {
    let rows = 0;
    for (let row = 38; row < 116; row++) if (rocky(row * TILE + TILE / 2)) rows++;
    expect(rows).toBeLessThanOrEqual((116 - 38) / 3);
  });

  test.each([
    ['at the neck', 43, 51],
    ['through the hollow', 53, 63],
    ['between the upper pieces', 72, 81],
    ['between the lower pieces', 87, 99],
    ['under the last piece', 108, 116],
  ])('can be broken through %s', (_, from, to) => {
    const only = shut(terrain, left, right, from, to);
    expect(joined(only, a, b, true)).toBe(true);
    expect(joined(only, a, b, false)).toBe(false);
  });

  test('has rock level with the pads, so no one hole gives a shot from one at the other', () => {
    const [first, second] = [pads[0]!.y, pads[1]!.y].sort((x, y) => x - y);
    for (let y = first! - TILE; y < second!; y++) expect(rocky(y), `${y}`).toBe(true);
  });
});

describe.each([...ARENAS, GREEN_HOLLOW].map((s) => [s.id, s] as const))(
  '%s: weapon crate spots',
  (_, source) => {
    const level = compileLevel(source);
    const { terrain, starts, crates } = level;
    const soft = dugOut(terrain);

    test('are few, each resting somewhere with room for a ship', () => {
      expect(crates.length).toBeGreaterThanOrEqual(1);
      expect(crates.length).toBeLessThanOrEqual(source.rows.length >= 115 ? 3 : 2);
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
    }, 30_000);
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

  test('has one base well above the other', () => {
    expect(low!.y - high!.y).toBeGreaterThanOrEqual(20 * TILE);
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
    ['right', 1, 30],
    ['left', 30, 59],
  ])('is still joined by the %s way when the other side is walled off', (_, first, end) => {
    const cells = terrain.cells.slice();
    // From the legs of the arch down into the cellars, on one side.
    for (let y = 100 * TILE; y < 125 * TILE; y++) {
      cells.fill(Material.Rock, y * terrain.width + first * TILE, y * terrain.width + end * TILE);
    }
    const walled = { ...terrain, cells };
    expect(shortestWay(walled, above(from, 4), above(to, 4), SHIP.radius + 1)).toBeLessThan(
      Infinity,
    );
  });
});
