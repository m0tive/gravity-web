import { describe, expect, it } from 'vitest';
import { clearance, findPath } from '../playtest/plan.ts';
import { raycast } from '../sim/terrain.ts';
import { LANDING, POD_RADIUS, SHIP, TILE, TURRET } from '../config.ts';
import { Material } from '../types.ts';
import type { Level, LevelSource, Point } from '../types.ts';
import { ARENAS } from './arenas.ts';
import { compileLevel, findLevel, LEVELS, validateLevel } from './index.ts';
import { cellAt, disc, flood, STEP } from './reach.testing.ts';

/** Flat stretches written to be landed on: left tile, surface row and width in tiles. */
const LEDGES: Readonly<Record<string, Readonly<Record<string, [number, number, number]>>>> = {
  'first-descent': {
    'first pod shelf': [30, 30, 11],
    'pocket floor': [8, 78, 5],
    'gun floor': [18, 127, 3],
  },
  watchtower: {
    'tower cave': [28, 28, 5],
    'chimney cave': [13, 80, 4],
    'right tower cave': [29, 98, 5],
    'bottom floor': [10, 127, 8],
  },
};

/** How many pods of each map lie sealed in soil, so that only a shot opens the way. */
const SEALED: Readonly<Record<string, number>> = { 'the-burrows': 3, 'rock-bottom': 2 };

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
    expect(LEVELS.map((l) => l.id)).toEqual([
      'green-hollow',
      'first-descent',
      'the-burrows',
      'watchtower',
      'the-vise',
      'rock-bottom',
    ]);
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
    it.each(solos)('%s reaches all but the sealed pods without digging', (id, source) => {
      const level = compileLevel(source);
      const open = explore(level, radius, false);
      expect(open.pods).toBe(level.pods.length - (SEALED[id] ?? 0));
      expect(open.pads).toBe(true);
    });

    it.each(Object.keys(SEALED))('%s reaches every pod by digging', (id) => {
      const level = compileLevel(findLevel(id)!);
      expect(explore(level, radius, true).pods).toBe(level.pods.length);
    });
  });

  // Not even the ship itself, without a shot or a scratch, gets to a sealed pod.
  it.each(Object.entries(SEALED))('%s seals %i pods in soil', (id, sealed) => {
    const level = compileLevel(findLevel(id)!);
    expect(explore(level, SHIP.radius, false).pods).toBe(level.pods.length - sealed);
  });

  it.each(['the-burrows', 'the-vise', 'rock-bottom'])(
    '%s has no turret that watches nothing on the way to the pods',
    (id) => {
      const level = compileLevel(findLevel(id)!);
      const field = clearance(level.terrain);
      const way = level.pods.flatMap((pod) => findPath(field, level.starts[0]!, pod, 3)!.points);
      for (const turret of level.turrets) {
        const sees = way.some((p) => {
          const dx = p.x - turret.x;
          const dy = p.y - turret.y;
          const d = Math.hypot(dx, dy);
          const ahead = dx * Math.sin(turret.angle) - dy * Math.cos(turret.angle) > 0;
          if (d > TURRET.range || d <= TURRET.radius + 1 || !ahead) return false;
          const mx = turret.x + (dx / d) * (TURRET.radius + 1);
          const my = turret.y + (dy / d) * (TURRET.radius + 1);
          return raycast(level.terrain, mx, my, p.x, p.y) === null;
        });
        expect(sees, `turret at ${turret.x},${turret.y}`).toBe(true);
      }
    },
  );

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

  it.each(['first-descent', 'the-burrows', 'watchtower', 'the-vise', 'rock-bottom'])(
    '%s is a tall map, 48 tiles wide, that fits on one canvas',
    (id) => {
      const source = findLevel(id);
      expect(source?.rows[0]).toHaveLength(48);
      expect(source?.rows.length).toBeGreaterThanOrEqual(128);
      expect(source?.rows.length).toBeLessThanOrEqual(255);
    },
  );

  it('marks one or two crate spots on every mission', () => {
    for (const source of LEVELS.slice(2)) {
      if (source.id === 'watchtower') continue;
      expect([1, 2]).toContain(compileLevel(source).crates.length);
    }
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
