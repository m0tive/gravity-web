import type { Terrain } from '../types.ts';
import { hypot } from './math.ts';
import { isSolid } from './terrain.ts';

/** Overlap below this is ignored, so a shape resting exactly on a surface is free. */
const SLOP = 0.02;
const ITERATIONS = 8;

export interface Contact {
  /** Unit normal pointing from the terrain towards the circle's centre. */
  nx: number;
  ny: number;
  depth: number;
}

/**
 * The deepest overlap between a circle and the solid cells, or null if it is free. `counts`
 * narrows which cells are looked at.
 */
export function deepestContact(
  terrain: Terrain,
  x: number,
  y: number,
  r: number,
  counts: (terrain: Terrain, cx: number, cy: number) => boolean = isSolid,
): Contact | null {
  // Far off any map a step of 1 changes nothing, and the loops below would never end.
  if (!(x > -1e9 && x < 1e9 && y > -1e9 && y < 1e9)) return null;
  const limit = (r - SLOP) * (r - SLOP);
  let best = limit;
  let bx = 0;
  let by = 0;
  let found = false;
  for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++) {
    const dy = y < cy ? y - cy : y > cy + 1 ? y - cy - 1 : 0;
    if (dy * dy >= best) continue;
    for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
      const dx = x < cx ? x - cx : x > cx + 1 ? x - cx - 1 : 0;
      const d2 = dx * dx + dy * dy;
      if (d2 < best && counts(terrain, cx, cy)) {
        best = d2;
        bx = dx;
        by = dy;
        found = true;
      }
    }
  }
  if (!found) return null;
  const d = Math.sqrt(best);
  // A centre inside a cell has no direction; callers never move far enough to get there.
  if (d === 0) return { nx: 0, ny: -1, depth: r };
  return { nx: bx / d, ny: by / d, depth: r - d };
}

export const isFree = (terrain: Terrain, x: number, y: number, r: number): boolean =>
  deepestContact(terrain, x, y, r) === null;

/**
 * Pushes a circle out of the terrain. Returns the free position and the combined surface
 * normal, or null if there is no room for it there.
 */
export function pushOut(
  terrain: Terrain,
  x: number,
  y: number,
  r: number,
  counts: (terrain: Terrain, cx: number, cy: number) => boolean = isSolid,
): { x: number; y: number; nx: number; ny: number } | null {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i <= ITERATIONS; i++) {
    const c = deepestContact(terrain, x, y, r, counts);
    if (!c) {
      const len = hypot(sx, sy);
      return len > 0 ? { x, y, nx: sx / len, ny: sy / len } : null;
    }
    if (c.depth >= r) return null;
    x += c.nx * c.depth;
    y += c.ny * c.depth;
    sx += c.nx * c.depth;
    sy += c.ny * c.depth;
  }
  return null;
}
