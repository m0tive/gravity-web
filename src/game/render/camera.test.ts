import { describe, expect, test } from 'vitest';
import { createCamera, GLIDE, LINGER, updateCamera, viewOrigin } from './camera.ts';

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
