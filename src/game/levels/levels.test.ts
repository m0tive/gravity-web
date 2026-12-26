import { describe, expect, it } from 'vitest';
import { LANDING, POD_RADIUS, SHIP, TILE, TURRET } from '../config.ts';
import { Material } from '../types.ts';
import type { Level, LevelSource, Point, Terrain } from '../types.ts';
import { ARENAS } from './arenas.ts';
import { compileLevel, findLevel, LEVELS, validateLevel } from './index.ts';

/** Flat stretches written to be landed on: left tile, surface row and width in tiles. */
const LEDGES: Readonly<Record<string, Readonly<Record<string, [number, number, number]>>>> = {
  'first-descent': {
    'first pod shelf': [30, 30, 11],
    'pocket floor': [8, 78, 5],
    'gun floor': [18, 127, 3],
  },
};

/** Grid step of the flood fill, in pixels. */
const STEP = 2;

function cellAt(t: Terrain, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= t.width || y >= t.height) return Material.Rock;
  return t.cells[y * t.width + x] ?? Material.Rock;
}

/** Offsets of the pixels whose centres lie within `radius` of a pixel corner. */
function disc(radius: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (let y = -radius; y < radius; y++) {
    for (let x = -radius; x < radius; x++) {
      if ((x + 0.5) ** 2 + (y + 0.5) ** 2 <= radius * radius) offsets.push([x, y]);
    }
  }
  return offsets;
}

/** Every position a circle of `radius` can fly to from `start`. */
function flood(t: Terrain, start: Point, radius: number, digging: boolean): Point[] {
  const whole = disc(radius);
  // One step from a free place, only the rim can meet anything new.
  const rim = whole.filter(([dx, dy]) => Math.hypot(dx + 0.5, dy + 0.5) > radius - STEP);
  const blocks = (m: number) => m !== Material.Empty && !(digging && m === Material.Dirt);
  const free = (x: number, y: number, offsets: readonly [number, number][]) =>
    offsets.every(([dx, dy]) => !blocks(cellAt(t, x + dx, y + dy)));
  const first = { x: Math.round(start.x), y: Math.round(start.y) };
  if (!free(first.x, first.y, whole)) return [];
  const seen = new Set<number>([first.y * t.width + first.x]);
  const reached = [first];
  for (const p of reached) {
    for (const [x, y] of [
      [p.x + STEP, p.y],
      [p.x - STEP, p.y],
      [p.x, p.y + STEP],
      [p.x, p.y - STEP],
    ] as const) {
      const key = y * t.width + x;
      if (seen.has(key)) continue;
      seen.add(key);
      if (free(x, y, rim)) reached.push({ x, y });
    }
  }
  return reached;
}

/** How many pods, and which neutral pads, a circle of `radius` can get to from the start. */
function explore(level: Level, radius: number, digging: boolean) {
  const start = level.starts[0];
  if (!start) throw new Error('no start');
  // Lift the start so a circle bigger than the ship clears its own pad.
  const from = { x: start.x, y: start.y + SHIP.radius - radius - 1 };
  const area = flood(level.terrain, from, radius, digging);
  const near = (target: Point, within: number) =>
    area.some((p) => Math.hypot(p.x - target.x, p.y - target.y) <= within);
  return {
    pods: level.pods.filter((pod) => near(pod, radius + POD_RADIUS)).length,
    pads: level.pads
      .filter((pad) => pad.owner === null)
      .every((pad) => near({ x: pad.x + pad.width / 2, y: pad.y - radius - 1 }, STEP)),
    near,
  };
}

const sources: [string, LevelSource][] = [...LEVELS, ...ARENAS].map((source) => [
  source.id,
  source,
]);
const solos = sources.filter(([, source]) => source.mode === 'solo');

describe('levels', () => {
  it('are one-player maps, easiest first, with unique ids', () => {
    expect(LEVELS.every((l) => l.mode === 'solo')).toBe(true);
    expect(LEVELS.map((l) => l.id)).toEqual(['the-bowl', 'first-descent', 'watchtower']);
    expect(new Set(sources.map(([id]) => id)).size).toBe(sources.length);
    for (const source of LEVELS) expect(findLevel(source.id)).toBe(source);
    expect(findLevel('nowhere')).toBeUndefined();
  });

  it('do not offer the shelved duel', () => {
    for (const { id } of ARENAS) expect(findLevel(id)).toBeUndefined();
  });

  it.each(sources)('%s is valid and compiles the same twice', (_, source) => {
    expect(validateLevel(source)).toEqual([]);
    expect(compileLevel(source).terrain.cells).toEqual(compileLevel(source).terrain.cells);
  });

  it.each(sources)('%s is closed, with flat clear pads', (_, source) => {
    const { terrain, pads, starts } = compileLevel(source);
    const { width, height } = terrain;
    for (let x = 0; x < width; x++) {
      expect(cellAt(terrain, x, 0) && cellAt(terrain, x, height - 1)).not.toBe(0);
    }
    for (let y = 0; y < height; y++) {
      expect(cellAt(terrain, 0, y) && cellAt(terrain, width - 1, y)).not.toBe(0);
    }
    for (const pad of pads) {
      for (let x = pad.x; x < pad.x + pad.width; x++) {
        expect(cellAt(terrain, x, pad.y)).toBe(Material.Metal);
        for (let y = pad.y - 32; y < pad.y; y++) expect(cellAt(terrain, x, y)).toBe(Material.Empty);
      }
    }
    expect(starts).toHaveLength(source.mode === 'duel' ? 2 : 1);
  });

  it.each(sources)('%s has mounted turrets and pods in the open', (_, source) => {
    const { terrain, turrets, pods } = compileLevel(source);
    for (const turret of turrets) {
      const nx = Math.round(Math.sin(turret.angle));
      const ny = -Math.round(Math.cos(turret.angle));
      for (let depth = 0; depth < 4; depth++) {
        for (let along = -TURRET.radius; along < TURRET.radius; along++) {
          const out = TURRET.radius + depth + 0.5;
          const x = Math.floor(turret.x - nx * out - ny * (along + 0.5));
          const y = Math.floor(turret.y - ny * out + nx * (along + 0.5));
          expect(cellAt(terrain, x, y)).not.toBe(Material.Empty);
        }
      }
    }
    for (const pod of pods) {
      for (const [dx, dy] of disc(POD_RADIUS)) {
        expect(cellAt(terrain, pod.x + dx, pod.y + dy)).toBe(Material.Empty);
      }
    }
  });

  it.each(solos)('%s keeps turrets off the start', (_, source) => {
    const { terrain, turrets, starts } = compileLevel(source);
    for (const turret of turrets) {
      for (const start of starts) {
        const distance = Math.hypot(start.x - turret.x, start.y - turret.y);
        let blocked = false;
        for (let d = TURRET.radius; d < distance; d++) {
          const x = Math.floor(turret.x + ((start.x - turret.x) * d) / distance);
          const y = Math.floor(turret.y + ((start.y - turret.y) * d) / distance);
          blocked ||= cellAt(terrain, x, y) !== Material.Empty;
        }
        expect(blocked || distance > TURRET.range).toBe(true);
      }
    }
  });

  // Radius SHIP.radius + 3 is the ship with a little slack; 19 means no passage under 2.5 tiles.
  describe.each([SHIP.radius + 3, 19])('flying with radius %i', (radius) => {
    it.each(solos)('%s reaches every pod and neutral pad without digging', (_, source) => {
      const level = compileLevel(source);
      const open = explore(level, radius, false);
      expect(open.pods).toBe(level.pods.length);
      expect(open.pads).toBe(true);
    });
  });

  it.each(Object.entries(LEDGES))('%s keeps its ledges flat enough to land on', (id, ledges) => {
    const source = sources.find(([name]) => name === id)?.[1];
    if (!source) throw new Error(id);
    const { terrain } = compileLevel(source);
    const rise = LANDING.maxSlope * LANDING.legSpan;
    for (const [name, [col, row, width]] of Object.entries(ledges)) {
      const top = row * TILE;
      const surface = (x: number) => {
        let y = top - TILE / 2;
        while (cellAt(terrain, x, y) === Material.Empty && y < top + TILE) y++;
        return y;
      };
      const end = (col + width) * TILE - TILE / 2;
      for (let x = col * TILE + TILE / 2; x + LANDING.legSpan < end; x++) {
        const left = surface(x);
        expect(Math.abs(left - top), `${name} at x ${x}`).toBeLessThanOrEqual(3);
        expect(Math.abs(surface(x + LANDING.legSpan) - left), name).toBeLessThanOrEqual(rise);
        for (let y = left - 2 * SHIP.radius; y < left; y++) {
          expect(cellAt(terrain, x, y), `${name} headroom at x ${x}`).toBe(Material.Empty);
        }
      }
    }
  });

  it('first-descent is a tall map, 48 tiles wide', () => {
    const source = findLevel('first-descent');
    expect(source?.rows[0]).toHaveLength(48);
    expect(source?.rows.length).toBeGreaterThanOrEqual(128);
    expect(source?.rows.length).toBeLessThanOrEqual(136);
  });

  it('first-descent has a dirt plug short enough to blow through', () => {
    const source = findLevel('first-descent');
    if (!source) throw new Error('missing');
    const { terrain } = compileLevel(source);
    let dirt = 0;
    for (let x = 12 * TILE; x < 19 * TILE; x++) {
      const material = cellAt(terrain, x, 75 * TILE);
      expect([Material.Empty, Material.Dirt]).toContain(material);
      if (material === Material.Dirt) dirt++;
    }
    expect(dirt).toBeGreaterThanOrEqual(2 * TILE);
    expect(dirt).toBeLessThanOrEqual(6 * TILE);
  });

  it.each(sources.filter(([, s]) => s.mode === 'duel'))('%s joins both pads', (_, source) => {
    const level = compileLevel(source);
    const open = explore(level, SHIP.radius + 3, false);
    const other = level.starts[1];
    expect(other && open.near({ x: other.x, y: other.y - 6 }, 4)).toBe(true);
    expect(open.pads).toBe(true);
  });
});
