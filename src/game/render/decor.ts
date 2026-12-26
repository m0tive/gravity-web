/**
 * Where plants stand and drips hang. Cosmetic and deterministic: the same cave always grows the
 * same things, and they are gone once the ground that holds them is dug.
 */
import { Material, type Point, type Terrain } from '../types.ts';
import { hash } from './noise.ts';
import { isLandable } from './paint.ts';
import type { Theme } from './themes.ts';

export interface Decor {
  kind: 'plant' | 'drip';
  /** Which drip. */
  variant: number;
  /** Top left corner of the sprite. */
  left: number;
  top: number;
  standing(terrain: Terrain): boolean;
}

/** Turrets and pods are left clear by this much. */
const CLEAR = 20;

function filled(t: Terrain, x0: number, x1: number, y: number, material: Material) {
  for (let x = x0; x <= x1; x++) if (t.cells[y * t.width + x] !== material) return false;
  return true;
}

export function findDecor(t: Terrain, theme: Theme, keepClear: readonly Point[]): Decor[] {
  const out: Decor[] = [];
  const { width, height } = t;
  const near = (x: number, y: number) =>
    keepClear.some((p) => Math.abs(p.x - x) < CLEAR && Math.abs(p.y - y) < CLEAR);
  const crowded = (x: number, y: number, kind: Decor['kind'], gap: number) =>
    out.some((d) => d.kind === kind && Math.abs(d.left - x) < gap && Math.abs(d.top - y) < 2 * gap);
  const plantW = theme.plant[0]!.length;
  const plantH = theme.plant.length;
  for (let y = plantH + 1; y < height - 8; y++) {
    for (let x = 8; x < width - 8; x++) {
      if (t.cells[y * width + x] !== Material.Dirt) continue;
      // A plant: flat ground with room above it.
      if (t.cells[(y - 1) * width + x] === Material.Empty && hash(x, y, 5) < 0.03) {
        const left = x - (plantW >> 1);
        const top = y - plantH;
        let room = true;
        for (let row = top; row < y && room; row++) {
          room = filled(t, left, left + plantW - 1, row, Material.Empty);
        }
        if (room && isLandable(t, x, y) && !near(x, y) && !crowded(left, top, 'plant', 56)) {
          out.push({
            kind: 'plant',
            variant: 0,
            left,
            top,
            standing: (now) =>
              filled(now, x - 2, x + 2, y, Material.Dirt) &&
              filled(now, x - 2, x + 2, y - 1, Material.Empty),
          });
        }
      }
      // A drip: a level bit of ceiling with room below it.
      if (t.cells[(y + 1) * width + x] === Material.Empty && hash(x, y, 9) < 0.06) {
        const variant = hash(x, y, 11) < 0.6 ? 0 : 1;
        const art = theme.drips[variant]!;
        const half = art[0]!.length >> 1;
        const tall = art.length;
        if (y + tall + 16 >= height || !filled(t, x - half, x + half, y, Material.Dirt)) continue;
        let room = true;
        for (let row = y + 1; row < y + tall + 16 && room; row++) {
          room = filled(t, x - half, x + half, row, Material.Empty);
        }
        if (!room || near(x, y) || crowded(x - half, y, 'drip', 36)) continue;
        out.push({
          kind: 'drip',
          variant,
          left: x - half,
          top: y,
          standing: (now) =>
            filled(now, x - half, x + half, y, Material.Dirt) &&
            filled(now, x - half, x + half, y + 1, Material.Empty),
        });
      }
    }
  }
  return out;
}
