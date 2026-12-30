import { afterEach, expect, test, vi } from 'vitest';
import { restoreTerrain } from '../levels/restore.ts';
import { Material, type Terrain } from '../types.ts';
import { createTerrainLayer } from './terrainLayer.ts';
import { THEMES } from './themes.ts';

afterEach(() => vi.unstubAllGlobals());

/** Just enough of a canvas to read back what the layer painted. */
function stubCanvas(width: number, height: number) {
  const pixels = new Uint32Array(width * height);
  const ctx = {
    createImageData: (w: number, h: number) => ({
      width: w,
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData(image: { width: number; data: Uint8ClampedArray }, x: number, y: number) {
      const part = new Uint32Array(image.data.buffer);
      for (let row = 0; row * image.width < part.length; row++) {
        const from = row * image.width;
        pixels.set(part.subarray(from, from + image.width), (y + row) * width + x);
      }
    },
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  return pixels;
}

test('a restart brings the grass back exactly as first painted', () => {
  const width = 128;
  const height = 96;
  const cells = new Uint8Array(width * height).fill(Material.Dirt);
  cells.fill(Material.Empty, 0, width * 40);
  cells.fill(Material.Empty, width * 60, width * 80);
  const terrain: Terrain = { width, height, cells, dirty: [] };
  const pristine = cells.slice();
  const pixels = stubCanvas(width, height);
  const layer = createTerrainLayer(terrain, [], THEMES.meadow);
  const first = pixels.slice();

  // Holes through the grass and the roots, across the squares that are restored.
  for (const hole of [
    { x: 28, y: 38, w: 12, h: 8 },
    { x: 60, y: 58, w: 10, h: 6 },
  ]) {
    for (let y = hole.y; y < hole.y + hole.h; y++) {
      cells.fill(Material.Empty, y * width + hole.x, y * width + hole.x + hole.w);
    }
    terrain.dirty.push(hole);
  }
  layer.update();
  expect(pixels).not.toEqual(first);

  restoreTerrain(terrain, pristine);
  layer.update();
  expect(pixels).toEqual(first);
});
