import type { Terrain } from '../types.ts';

/** The side of the squares that are compared, and repainted where they differ. */
const CHUNK = 32;

/**
 * Puts `cells` back to `pristine` and marks what changed as dirty, to be repainted. A list of dug
 * cells, where one is kept, starts again too.
 */
export function restoreTerrain(terrain: Terrain, pristine: Uint8Array): void {
  const { cells, width, height, dirty, log } = terrain;
  if (log) {
    log.cells.length = 0;
    log.hash = 0;
  }
  for (let y = 0; y < height; y += CHUNK) {
    for (let x = 0; x < width; x += CHUNK) {
      const w = Math.min(CHUNK, width - x);
      const h = Math.min(CHUNK, height - y);
      let changed = false;
      for (let row = y; row < y + h; row++) {
        for (let i = row * width + x; i < row * width + x + w; i++) {
          if (cells[i] === pristine[i]) continue;
          cells[i] = pristine[i]!;
          changed = true;
        }
      }
      if (changed) dirty.push({ x, y, w, h });
    }
  }
}
