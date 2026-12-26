/**
 * Turns terrain cells into pixels. Pure: it writes into a plain Uint32Array laid out like
 * ImageData on a little-endian machine (0xAABBGGRR). Every colour depends only on position and
 * nearby cells, so repainting a part matches painting the whole.
 *
 * Two families that must never be confused: dirt is soft, one organic texture with a lighter rim
 * along its contour; rock and metal are built, bevelled blue blocks on the tile grid.
 */
import { LANDING, PAD_SLAB, TILE } from '../config.ts';
import { Material, type PadDef, type Rect, type Terrain } from '../types.ts';
import { C } from './palette.ts';
import type { Theme } from './themes.ts';

/** How far from a change a pixel's colour can depend on it. */
export const PAINT_MARGIN = 8;

export function abgr(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0;
}

const NAVY = abgr(C.navy);
const BLUE = abgr(C.blue);
const AZURE = abgr(C.azure);
const ICE = abgr(C.ice);
const FLAT_LINE = abgr(C.yellow);

/** A 16x16 texture from a rule. */
function tile(colour: (x: number, y: number) => number): Uint32Array {
  return Uint32Array.from({ length: TILE * TILE }, (_, i) =>
    colour(i % TILE, Math.floor(i / TILE)),
  );
}

/** A cut block: four bevels, lit from the top left, around a face split on the diagonal. */
export const ROCK_TILE = tile((x, y) => {
  const near = Math.min(x, y, 15 - x, 15 - y);
  // The outer edge: a bright arris above and to the left, a dark joint below and to the right.
  if (x === 15 || y === 15) return NAVY;
  if (x === 0 || y === 0) return ICE;
  if (near >= 4) {
    // A glint in the top left corner of the face.
    if ((y === 4 && x < 8) || (x === 4 && y < 8)) return ICE;
    return x + y < 15 ? AZURE : BLUE;
  }
  if (near === y && y <= x) return AZURE;
  if (near === x) return y < 15 - x ? AZURE : BLUE;
  if (near === 15 - y) return NAVY;
  return BLUE;
});

/** A riveted, cross-braced plate: metal is the same family as rock, but plainly made. */
const METAL_TILE = tile((x, y) => {
  if (x === 15 || y === 15) return NAVY;
  if (x === 0 || y === 0) return ICE;
  if (x === 14 || y === 14) return BLUE;
  if ((x === 3 || x === 11) && (y === 3 || y === 11)) return ICE;
  if (x === 1 || y === 1 || x === 13 || y === 13) return AZURE;
  return Math.abs(x - y) < 2 || Math.abs(x + y - 14) < 2 ? AZURE : NAVY;
});

interface GroundColours {
  tile: Uint32Array;
  dark: number;
  light: number;
  rim: number;
}

const grounds = new Map<Theme, GroundColours>();

function groundOf(theme: Theme): GroundColours {
  let ground = grounds.get(theme);
  if (!ground) {
    const dark = abgr(theme.dark);
    const main = abgr(theme.main);
    const light = abgr(theme.light);
    const rim = abgr(theme.rim);
    const key: Record<string, number> = { '.': dark, '+': main, '#': light, '*': rim };
    ground = {
      tile: Uint32Array.from([...theme.ground.join('')], (c) => key[c] ?? main),
      dark,
      light,
      rim,
    };
    grounds.set(theme, ground);
  }
  return ground;
}

export function clipRect(r: Rect, width: number, height: number, grow = 0): Rect {
  const x = Math.max(0, Math.floor(r.x) - grow);
  const y = Math.max(0, Math.floor(r.y) - grow);
  return {
    x,
    y,
    w: Math.max(0, Math.min(width, Math.ceil(r.x + r.w) + grow) - x),
    h: Math.max(0, Math.min(height, Math.ceil(r.y + r.h) + grow) - y),
  };
}

/**
 * Joins areas wherever painting their common box is no more work than painting both, so that the
 * pits of an explosion cost a few repaints and not one each.
 */
export function mergeRects(rects: readonly Rect[]): Rect[] {
  const out: Rect[] = [];
  for (let next of rects) {
    for (let i = 0; i < out.length; i++) {
      const other = out[i]!;
      const x = Math.min(next.x, other.x);
      const y = Math.min(next.y, other.y);
      const w = Math.max(next.x + next.w, other.x + other.w) - x;
      const h = Math.max(next.y + next.h, other.y + other.h) - y;
      if (w * h > next.w * next.h + other.w * other.h) continue;
      next = { x, y, w, h };
      out.splice(i, 1);
      // The bigger box may now take in ones already passed over.
      i = -1;
    }
    out.push(next);
  }
  return out;
}

/** Outside the map is rock. */
function at(t: Terrain, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= t.width || y >= t.height) return Material.Rock;
  return t.cells[y * t.width + x]!;
}

/** How far the ground under a foot may sit above or below the middle. */
const FOOT_DROP = Math.ceil((Math.tan(LANDING.maxSlope) * LANDING.legSpan) / 2);

/** Whether the surface at (x, y) is level enough, over the span of the legs, to set down on. */
export function isLandable(t: Terrain, x: number, y: number): boolean {
  const solid = (cx: number, cy: number) => at(t, cx, cy) !== Material.Empty;
  const half = LANDING.legSpan / 2;
  for (const dx of [-half, -half / 2, half / 2, half]) {
    // Air just above the allowed band and ground just inside it.
    const drop = Math.max(1, Math.round((FOOT_DROP * Math.abs(dx)) / half));
    if (solid(x + dx, y - drop - 1) || !solid(x + dx, y + drop)) return false;
  }
  return true;
}

/** Whether any cell `reach` straight steps away is of a kind. */
function beside(
  t: Terrain,
  x: number,
  y: number,
  reach: number,
  kind: (material: number) => boolean,
): boolean {
  return (
    kind(at(t, x - reach, y)) ||
    kind(at(t, x + reach, y)) ||
    kind(at(t, x, y - reach)) ||
    kind(at(t, x, y + reach))
  );
}

const isAir = (m: number) => m === Material.Empty;
const isBuilt = (m: number) => m === Material.Rock || m === Material.Metal;

/**
 * A pad is a girder: two rails with zigzag bracing in the metal slab, and struts under it. All of it
 * is drawn on solid cells only, so it never suggests a gap that a ship could not pass. Returns
 * undefined where the ordinary material shows.
 */
function padColourAt(
  x: number,
  y: number,
  material: number,
  pads: readonly PadDef[],
): number | undefined {
  for (const pad of pads) {
    if (x < pad.x || x >= pad.x + pad.width || y < pad.y || y >= pad.y + TILE) continue;
    const u = x - pad.x;
    const v = y - pad.y;
    const end = u < 2 || u >= pad.width - 2;
    if (v < PAD_SLAB) {
      if (v === 0) return ICE;
      if (v === 1 || v === PAD_SLAB - 1) return AZURE;
      const zig = u % 6 < 3 ? u % 6 : 5 - (u % 6);
      return end || zig === v - 2 ? AZURE : NAVY;
    }
    const strut = end || u % TILE === 7 || u % TILE === 8;
    if (material !== Material.Metal) {
      return strut && v < PAD_SLAB + 4 ? (u % 2 === 0 ? AZURE : BLUE) : undefined;
    }
    if (strut) return u % 2 === 0 ? AZURE : BLUE;
    if (v === TILE - 1) return BLUE;
    // Diagonal braces from strut to strut.
    const w = (u + 8) % TILE;
    return Math.abs(w - (v - PAD_SLAB) - 2) < 1 ? BLUE : NAVY;
  }
  return undefined;
}

/** Paints `area` (already clipped to the map) into `out`, which holds `area.w * area.h` pixels. */
export function paintTerrain(
  t: Terrain,
  pads: readonly PadDef[],
  theme: Theme,
  area: Rect,
  out: Uint32Array,
): void {
  const { cells, width } = t;
  const ground = groundOf(theme);
  for (let y = area.y; y < area.y + area.h; y++) {
    let o = (y - area.y) * area.w;
    for (let x = area.x; x < area.x + area.w; x++, o++) {
      const material = cells[y * width + x]!;
      if (material === Material.Empty) {
        out[o] = 0;
        continue;
      }
      const texel = (y & 15) * 16 + (x & 15);
      const pad = padColourAt(x, y, material, pads);
      if (pad !== undefined) {
        out[o] = pad;
        continue;
      }
      const up = at(t, x, y - 1) === Material.Empty;
      if (up && isLandable(t, x, y)) {
        out[o] = FLAT_LINE;
      } else if (material === Material.Dirt) {
        // A shadow under the landing line sets it apart from the rim around it.
        if (!up && at(t, x, y - 2) === Material.Empty && isLandable(t, x, y - 1)) {
          out[o] = ground.dark;
        } else if (beside(t, x, y, 1, isAir)) {
          out[o] = ground.rim;
        } else if (beside(t, x, y, 2, isAir)) {
          out[o] = ground.light;
        } else if (beside(t, x, y, 1, isBuilt)) {
          out[o] = ground.dark;
        } else {
          out[o] = ground.tile[texel]!;
        }
      } else {
        out[o] = material === Material.Metal ? METAL_TILE[texel]! : ROCK_TILE[texel]!;
      }
    }
  }
}
