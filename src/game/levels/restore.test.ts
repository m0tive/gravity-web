import { describe, expect, it } from 'vitest';
import { Material } from '../types.ts';
import { compileLevel } from './compile.ts';
import { restoreTerrain } from './restore.ts';
import { THE_BOWL } from './training.ts';

describe('restoreTerrain', () => {
  it('puts every dug cell back and marks where', () => {
    const { terrain } = compileLevel(THE_BOWL);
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

  it('marks nothing when nothing was dug', () => {
    const { terrain } = compileLevel(THE_BOWL);
    restoreTerrain(terrain, terrain.cells.slice());
    expect(terrain.dirty).toEqual([]);
  });
});
