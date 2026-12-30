/** Green Hollow, the first map: sound, generous, and won by a beginner's version of the autopilot. */
import { describe, expect, it } from 'vitest';
import { DT, LANDING, POD_RADIUS, SHIP, TILE } from '../config.ts';
import { CAREFUL, createPilot, SLOPPY, type PilotStyle } from '../playtest/autopilot.testing.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import { Material, type Level } from '../types.ts';
import { compileLevel, validateLevel } from './compile.ts';
import { cellAt, flood } from './reach.testing.ts';
import { GREEN_HOLLOW } from './training.ts';

/** Flat stretches written to be landed on: left tile, surface row and width in tiles. */
const LEDGES: Readonly<Record<string, [number, number, number]>> = {
  'mound with the first pod': [23, 14, 3],
  'floor under the fuel pad': [19, 39, 7],
  'bottom floor': [23, 67, 7],
  'pocket floor': [34, 67, 10],
};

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

describe('green-hollow', () => {
  const level = compileLevel(GREEN_HOLLOW);

  it('is valid, 48 wide, tall, without turrets, and has three pods', () => {
    expect(validateLevel(GREEN_HOLLOW)).toEqual([]);
    expect(GREEN_HOLLOW.rows[0]).toHaveLength(48);
    expect(GREEN_HOLLOW.rows.length).toBeGreaterThanOrEqual(70);
    expect(GREEN_HOLLOW.rows.length).toBeLessThanOrEqual(100);
    expect(level.turrets).toEqual([]);
    expect(level.pods).toHaveLength(3);
  });

  // The longer way round: nobody has to shoot.
  it('lets a ship with room to spare reach every pad and pod without digging', () => {
    const radius = 19;
    const start = level.starts[0]!;
    const from = { x: start.x, y: start.y + SHIP.radius - radius - 1 };
    const area = flood(level.terrain, from, radius, false);
    const near = (x: number, y: number, within: number) =>
      area.some((p) => Math.hypot(p.x - x, p.y - y) <= within);
    for (const pad of level.pads) {
      expect(near(pad.x + pad.width / 2, pad.y - radius - 1, 2)).toBe(true);
    }
    for (const pod of level.pods) expect(near(pod.x, pod.y, radius + POD_RADIUS)).toBe(true);
  });

  it('keeps its floors flat enough to land on', () => {
    const rise = LANDING.maxSlope * LANDING.legSpan;
    for (const [name, [col, row, width]] of Object.entries(LEDGES)) {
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

describe('green-hollow, flown by the autopilot', () => {
  const level = () => compileLevel(GREEN_HOLLOW);

  it('is won by a careful pilot with fuel to spare and no free fuel', () => {
    const report = fly(level(), { ...CAREFUL, refuelBelow: 0 });
    expect(report.status).toBe('won');
    expect(report.lost).toBe(0);
    expect(report.lowestFuel).toBeGreaterThanOrEqual(10);
    expect(report.seconds).toBeLessThanOrEqual(150);
  });

  it('is won by a careful pilot that never shoots its way through', () => {
    const report = fly(level(), { ...CAREFUL, digCost: Infinity });
    expect(report.status).toBe('won');
    expect(report.lost).toBe(0);
  });

  it('is won by a sloppy pilot without losing a ship, five times in five', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const report = fly(level(), { ...SLOPPY, seed });
      expect(report.status, `seed ${seed}`).toBe('won');
      expect(report.lost, `seed ${seed}`).toBe(0);
    }
  }, 20_000);
});
