import { expect, test } from 'vitest';
import { DT, SHIP } from '../config.ts';
import type { Shot } from '../types.ts';
import { box, fill, place, run } from './testing.ts';
import { createWorld } from './index.ts';

const X = 600;
const Y = 900;

/**
 * Flies a ship in a straight line past a turret on an open floor, starting at (x, y) from it, and
 * follows the shots until the last one has landed.
 */
function pass(x: number, y: number, vx: number, vy: number, seconds: number) {
  const level = box(1200, 1000, { gravity: 0, turrets: [{ x: X, y: Y, angle: 0 }] });
  fill(level, 0, Y + 8, 1200, 1000 - Y - 8);
  const world = createWorld(level);
  const shots: Shot[] = [];
  let hits = 0;
  for (let step = 0; step * DT < seconds + 2.5; step++) {
    const ship = place(world, X + x + vx * step * DT, Y + y + vy * step * DT, vx, vy);
    ship.shield = SHIP.shield;
    // Once the pass is over, no more shots.
    if (step * DT >= seconds) world.turrets[0]!.cooldown = 1;
    for (const event of run(world, 1, {})) {
      if (event.type === 'shot') shots.push({ ...world.shots.at(-1)! });
      if (event.type === 'shipHit') hits++;
    }
  }
  return { shots, hits };
}

/** Passes over the turret, level and both ways, at many heights. */
function crossings(speed: number) {
  const passes = [30, 50, 70, 90, 110, 130, 150].flatMap((height) =>
    [-1, 1].map((way) => pass(-way * 240, -height, way * speed, 0, 480 / speed)),
  );
  const shots = passes.reduce((sum, p) => sum + p.shots.length, 0);
  const hits = passes.reduce((sum, p) => sum + p.hits, 0);
  return { shots, share: hits / shots };
}

test('turrets hit a ship that hovers or drifts', () => {
  for (const height of [40, 100, 160]) {
    expect(pass(30, -height, 0, 0, 6).hits).toBeGreaterThan(2);
  }
  expect(crossings(20).share).toBeGreaterThan(0.3);
});

test('turrets rarely hit a ship crossing at full speed, but still shoot', () => {
  for (const speed of [120, 140, SHIP.maxSpeed]) {
    const { shots, share } = crossings(speed);
    expect(shots).toBeGreaterThan(8);
    expect(share).toBeLessThan(0.1);
  }
});

test('flying straight at a turret is dangerous at any speed', () => {
  for (const speed of [40, 100, SHIP.maxSpeed]) {
    for (const angle of [-1, 0, 1]) {
      const ux = -Math.sin(angle);
      const uy = Math.cos(angle);
      const { hits } = pass(-ux * 230, -uy * 230, ux * speed, uy * speed, 200 / speed);
      expect(hits).toBeGreaterThan(0);
    }
  }
});

test('turrets treat left and right alike', () => {
  for (const speed of [30, 90, SHIP.maxSpeed]) {
    const right = pass(-240, -80, speed, 0, 480 / speed);
    const left = pass(240, -80, -speed, 0, 480 / speed);
    expect(left.hits).toBe(right.hits);
    expect(left.shots).toHaveLength(right.shots.length);
    right.shots.forEach((shot, i) => {
      expect(left.shots[i]!.vx).toBeCloseTo(-shot.vx, 6);
      expect(left.shots[i]!.vy).toBeCloseTo(shot.vy, 6);
    });
  }
});
