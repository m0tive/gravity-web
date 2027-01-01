import { describe, expect, it } from 'vitest';
import { createWorld, hashWorld, startRecording } from '../sim/index.ts';
import { digCircle } from '../sim/terrain.ts';
import { Material } from '../types.ts';
import { compileLevel } from './compile.ts';
import { restoreTerrain } from './restore.ts';
import { GREEN_HOLLOW } from './training.ts';

describe('restoreTerrain', () => {
  it('puts every dug cell back and marks where', () => {
    const { terrain } = compileLevel(GREEN_HOLLOW);
    const pristine = terrain.cells.slice();
    const { width, height, cells } = terrain;
    const dug = [0, 31, 32, width * 33 - 1, cells.length - 1];
    for (let i = width * 100; i < width * 140; i += 7) dug.push(i);
    for (const i of dug) {
      cells[i] = cells[i] === Material.Empty ? Material.Dirt : Material.Empty;
    }
    restoreTerrain(terrain, pristine);

    expect(cells).toEqual(pristine);
    for (const i of dug) {
      const x = i % width;
      const y = Math.floor(i / width);
      expect(
        terrain.dirty.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h),
      ).toBe(true);
    }
    for (const r of terrain.dirty) {
      expect(r.x + r.w).toBeLessThanOrEqual(width);
      expect(r.y + r.h).toBeLessThanOrEqual(height);
    }
  });

  it('starts the list of dug cells again, so that it agrees with the ground', () => {
    const fresh = createWorld(compileLevel(GREEN_HOLLOW));
    startRecording(fresh);
    const world = createWorld(compileLevel(GREEN_HOLLOW));
    startRecording(world);
    const { terrain } = world.level;
    const pristine = terrain.cells.slice();
    for (let x = 0; x < terrain.width; x += 8) digCircle(terrain, x, terrain.height - 24, 12);
    expect(hashWorld(world)).not.toBe(hashWorld(fresh));
    restoreTerrain(terrain, pristine);
    expect(terrain.log).toEqual({ cells: [], hash: 0 });
    expect(hashWorld(world)).toBe(hashWorld(fresh));
  });

  it('marks nothing when nothing was dug', () => {
    const { terrain } = compileLevel(GREEN_HOLLOW);
    restoreTerrain(terrain, terrain.cells.slice());
    expect(terrain.dirty).toEqual([]);
  });
});
