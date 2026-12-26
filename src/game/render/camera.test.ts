import { describe, expect, test } from 'vitest';
import {
  bottomRoom,
  createCamera,
  GLIDE,
  LINGER,
  raise,
  updateCamera,
  viewOrigin,
} from './camera.ts';

const home = { x: 100, y: 100 };
const ship = { x: 500, y: 300, vx: 0, vy: 0, alive: true, respawns: true };
const run = (cam: ReturnType<typeof createCamera>, target: typeof ship, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    updateCamera(cam, target, home, 400, 240, 1 / 60, false);
  }
};

describe('viewOrigin', () => {
  test('clamps to the map and centres a small map', () => {
    expect(viewOrigin(10, -200, 400, 1000)).toBe(0);
    expect(viewOrigin(1500, -200, 400, 1000)).toBe(600);
    expect(viewOrigin(50, -200, 400, 300)).toBe(-50);
  });

  test('can lift the bottom of the map clear of the foot of the view', () => {
    expect([200, 340, 780, 1200].map(bottomRoom)).toEqual([0, 30, 140, 140]);
    expect(viewOrigin(2100, 0, 340, 2112, 30)).toBe(2112 - 340 + 30);
    expect(viewOrigin(0, 0, 340, 2112, 30)).toBe(0);
    // A map that only just fits still scrolls; one with room to spare sits above the middle.
    expect(viewOrigin(600, 0, 650, 640, 80)).toBe(70);
    expect(viewOrigin(50, 0, 500, 300, 60)).toBe(-70);
  });

  test('draws a resting ship above the middle, but well inside the view', () => {
    const y = 1000 - viewOrigin(1000, raise(340), 340, 2112);
    expect(y).toBeLessThan(150);
    expect(y).toBeGreaterThan(130);
  });

  test('keeps the ship on one screen pixel while it moves', () => {
    const on = new Set<number>();
    for (let x = 500; x < 510; x += 0.1) on.add(Math.round(x) - viewOrigin(x, -183.6, 400, 1000));
    expect(on.size).toBe(1);
  });
});

describe('updateCamera', () => {
  test('looks ahead of a moving ship, but not with reduced motion', () => {
    const cam = createCamera();
    run(cam, { ...ship, vx: 100 }, 3);
    expect(cam.offsetX).toBeGreaterThan(30);
    const still = createCamera();
    updateCamera(still, { ...ship, vx: 100 }, home, 400, 240, 1, true);
    expect(still.offsetX).toBe(0);
  });

  test('looks further ahead when falling than when climbing', () => {
    const falling = createCamera();
    run(falling, { ...ship, vy: 50 }, 3);
    const climbing = createCamera();
    run(climbing, { ...ship, vy: -50 }, 3);
    expect(falling.offsetY).toBeGreaterThan(-climbing.offsetY + 10);
  });

  test('lingers at the wreck, then glides to the pad', () => {
    const cam = createCamera();
    run(cam, ship, 0.1);
    const dead = { ...ship, alive: false };
    run(cam, dead, LINGER - 0.1);
    expect([cam.baseX, cam.baseY]).toEqual([500, 300]);
    run(cam, dead, GLIDE + 0.2);
    expect([cam.baseX, cam.baseY]).toEqual([home.x, home.y]);
  });

  test('does not jump when the ship comes back early', () => {
    const cam = createCamera();
    run(cam, ship, 0.1);
    run(cam, { ...ship, alive: false }, 0.2);
    updateCamera(cam, { ...ship, ...home }, home, 400, 240, 1 / 60, false);
    expect(cam.baseX + cam.offsetX).toBeGreaterThan(450);
  });
});
