/** The Bowl: both versions are sound, and a beginner's version of the autopilot can win the solo. */
import { describe, expect, it } from 'vitest';
import { DT, LANDING, POD_RADIUS, SHIP, TILE } from '../config.ts';
import { CAREFUL, createPilot, SLOPPY, type PilotStyle } from '../playtest/autopilot.testing.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import { Material, type Level } from '../types.ts';
import { compileLevel, validateLevel } from './compile.ts';
import { cellAt, flood } from './reach.testing.ts';
import { THE_BOWL, THE_BOWL_DUEL } from './training.ts';

/** Flat stretches written to be landed on: left tile, surface row and width in tiles. */
const LEDGES: Readonly<Record<string, [number, number, number]>> = {
  'left shelf': [3, 33, 8],
  'right shelf': [37, 33, 8],
  'first pod, middle island': [21, 33, 6],
  'second pod, right island': [31, 47, 7],
  'left island': [11, 48, 6],
  'third pod, hill top': [20, 62, 8],
};

/** The ledges wholly in the left half, and their reflections. */
function mirroredLedges(): [string, [number, number, number]][] {
  const left = Object.entries(LEDGES).filter(([, [col, , width]]) => col + width <= 24);
  return left.flatMap(([name, [col, row, width]]): [string, [number, number, number]][] => [
    [name, [col, row, width]],
    [`${name}, mirrored`, [48 - col - width, row, width]],
  ]);
}

function fly(level: Level, style: PilotStyle) {
  const world = createWorld(level);
  const pilot = createPilot(style);
  const ship = world.ships[0]!;
  let lost = 0;
  let lowestFuel: number = SHIP.fuel;
  while (world.status === 'playing' && world.tick * DT < 300) {
    stepWorld(world, [pilot.control(world)]);
    lost += world.events.filter((e) => e.type === 'shipLost').length;
    if (ship.alive) lowestFuel = Math.min(lowestFuel, ship.fuel);
  }
  return { status: world.status, seconds: world.tick * DT, lost, lowestFuel };
}

describe.each([THE_BOWL, THE_BOWL_DUEL])('$id', (source) => {
  const level = compileLevel(source);

  it('is valid, 48 wide, tall and without turrets', () => {
    expect(validateLevel(source)).toEqual([]);
    expect(source.rows[0]).toHaveLength(48);
    expect(source.rows.length).toBeGreaterThanOrEqual(72);
    expect(source.rows.length).toBeLessThanOrEqual(80);
    expect(level.turrets).toEqual([]);
  });

  it('has two girders of the same length at the same height', () => {
    expect(level.pads).toHaveLength(2);
    const [left, right] = level.pads;
    expect(right?.y).toBe(left?.y);
    expect(right?.width).toBe(left?.width);
    expect(left?.width).toBeGreaterThanOrEqual(6 * TILE);
    expect(right?.x).toBe(level.terrain.width - left!.x - left!.width);
  });

  it('lets a ship with room to spare reach every pad and pod', () => {
    const radius = 19;
    const start = level.starts[0]!;
    const area = flood(
      level.terrain,
      { x: start.x, y: start.y + SHIP.radius - radius - 1 },
      radius,
      false,
    );
    const near = (x: number, y: number, within: number) =>
      area.some((p) => Math.hypot(p.x - x, p.y - y) <= within);
    for (const pad of level.pads) {
      expect(near(pad.x + pad.width / 2, pad.y - radius - 1, 2)).toBe(true);
    }
    for (const pod of level.pods) expect(near(pod.x, pod.y, radius + POD_RADIUS)).toBe(true);
  });

  it('keeps its ledges flat enough to land on', () => {
    const rise = LANDING.maxSlope * LANDING.legSpan;
    // The arena is the left half and its mirror image, so it has the left ledges twice.
    const ledges = source.mode === 'solo' ? Object.entries(LEDGES) : mirroredLedges();
    for (const [name, [col, row, width]] of ledges) {
      const top = row * TILE;
      const surface = (x: number) => {
        let y = top - TILE / 2;
        while (cellAt(level.terrain, x, y) === Material.Empty && y < top + TILE) y++;
        return y;
      };
      const end = (col + width) * TILE - TILE / 2;
      for (let x = col * TILE + TILE / 2; x + LANDING.legSpan < end; x++) {
        const left = surface(x);
        expect(Math.abs(left - top), `${name} at x ${x}`).toBeLessThanOrEqual(3);
        expect(Math.abs(surface(x + LANDING.legSpan) - left), name).toBeLessThanOrEqual(rise);
      }
    }
  });
});

describe('the-bowl, flown by the autopilot', () => {
  const level = () => compileLevel(THE_BOWL);

  it('is won by a careful pilot with fuel to spare and no free fuel', () => {
    const report = fly(level(), { ...CAREFUL, refuelBelow: 0 });
    expect(report.status).toBe('won');
    expect(report.lost).toBe(0);
    expect(report.lowestFuel).toBeGreaterThanOrEqual(20);
    expect(report.seconds).toBeLessThanOrEqual(150);
  });

  it('is won by a sloppy pilot without losing a ship, five times in five', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const report = fly(level(), { ...SLOPPY, seed });
      expect(report.status, `seed ${seed}`).toBe('won');
      expect(report.lost, `seed ${seed}`).toBe(0);
    }
  }, 20_000);
});
