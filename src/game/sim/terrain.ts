import { Material, type Terrain } from '../types.ts';
import { markDirty, noteDug } from './digLog.ts';

export function materialAt(terrain: Terrain, x: number, y: number): Material {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (!(cx >= 0 && cy >= 0 && cx < terrain.width && cy < terrain.height)) return Material.Rock;
  return (terrain.cells[cy * terrain.width + cx] ?? Material.Rock) as Material;
}

export const isSolid = (terrain: Terrain, x: number, y: number): boolean =>
  materialAt(terrain, x, y) !== Material.Empty;

/** Rock or metal: what nothing digs. */
export const isHard = (terrain: Terrain, x: number, y: number): boolean => {
  const material = materialAt(terrain, x, y);
  return material === Material.Rock || material === Material.Metal;
};

/** Removes the dirt whose cell centre lies within r. Returns whether anything was removed. */
export function digCircle(terrain: Terrain, x: number, y: number, r: number): boolean {
  if (!(r > 0)) return false;
  const { width, height, cells } = terrain;
  const x0 = Math.max(0, Math.floor(x - r));
  const x1 = Math.min(width - 1, Math.floor(x + r));
  const y0 = Math.max(0, Math.floor(y - r));
  const y1 = Math.min(height - 1, Math.floor(y + r));
  let removed = false;
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const dx = cx + 0.5 - x;
      const dy = cy + 0.5 - y;
      const i = cy * width + cx;
      if (dx * dx + dy * dy <= r * r && cells[i] === Material.Dirt) {
        cells[i] = Material.Empty;
        removed = true;
        if (terrain.log) noteDug(terrain.log, i);
      }
    }
  }
  if (removed) terrain.dirty.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  return removed;
}

/**
 * Walks every cell the segment passes through, so thin walls cannot be skipped.
 * Returns the fraction of the segment at which it enters the first cell that `blocks` (by
 * default any solid one), or null.
 */
export function raycast(
  terrain: Terrain,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  blocks: (cx: number, cy: number) => boolean = (cx, cy) => isSolid(terrain, cx, cy),
): number | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let cx = Math.floor(x0);
  let cy = Math.floor(y0);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const deltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const deltaY = dy === 0 ? Infinity : Math.abs(1 / dy);
  let nextX = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - x0 : x0 - cx) * deltaX;
  let nextY = dy === 0 ? Infinity : (dy > 0 ? cy + 1 - y0 : y0 - cy) * deltaY;
  let t = 0;
  while (t <= 1) {
    if (blocks(cx, cy)) return t;
    if (nextX < nextY) {
      t = nextX;
      nextX += deltaX;
      cx += stepX;
    } else {
      t = nextY;
      nextY += deltaY;
      cy += stepY;
    }
  }
  return null;
}

/** Removes what the ships have ploughed. A cell that two of them cut goes once. */
export function digCells(terrain: Terrain, indices: readonly number[]): boolean {
  const gone: number[] = [];
  for (const i of indices) {
    if (terrain.cells[i] !== Material.Dirt) continue;
    terrain.cells[i] = Material.Empty;
    gone.push(i);
    if (terrain.log) noteDug(terrain.log, i);
  }
  markDirty(terrain, gone, terrain.width);
  return gone.length > 0;
}
