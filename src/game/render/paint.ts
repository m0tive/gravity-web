/**
 * Turns terrain cells into pixels. Pure: it writes into a plain Uint32Array laid out like
 * ImageData on a little-endian machine (0xAABBGGRR). Every colour depends only on position and
 * nearby cells, so repainting a part matches painting the whole.
 *
 * Two families that must never be confused: dirt is soft, one organic texture with a lighter rim
 * along its contour; rock and metal are built, bevelled blocks or bricks on the tile grid.
 *
 * Grass and roots also depend on `born`, the cave as it was made: they are there while the ground
 * they grew from is, so a crater is bare earth.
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
/** Lightest first. */
type Steel = readonly [number, number, number, number];
const BLUE_STEEL: Steel = [ICE, AZURE, BLUE, NAVY];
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
const metalTile = ([ice, azure, blue, navy]: Steel) =>
  tile((x, y) => {
    if (x === 15 || y === 15) return navy;
    if (x === 0 || y === 0) return ice;
    if (x === 14 || y === 14) return blue;
    if ((x === 3 || x === 11) && (y === 3 || y === 11)) return ice;
    if (x === 1 || y === 1 || x === 13 || y === 13) return azure;
    return Math.abs(x - y) < 2 || Math.abs(x + y - 14) < 2 ? azure : navy;
  });

interface Masonry {
  lit: number;
  face: number;
  joint: number;
}

/** Running courses 4 deep, of bricks 8 long. */
function brickAt({ lit, face, joint }: Masonry, x: number, y: number): number {
  if ((y & 3) === 3 || ((x + (y & 4)) & 7) === 7) return joint;
  return (y & 3) === 0 ? lit : face;
}

interface Built {
  steel: Steel;
  metal: Uint32Array;
  masonry: Masonry | undefined;
  grass: { blade: number; shade: number } | undefined;
}

interface GroundColours extends Built {
  main: number;
  tile: Uint32Array;
  dark: number;
  light: number;
  rim: number;
}

function builtOf({ steel, bricks, grass }: Theme): Built {
  const tones = steel ? (steel.map(abgr) as unknown as Steel) : BLUE_STEEL;
  return {
    steel: tones,
    metal: metalTile(tones),
    masonry: bricks && {
      lit: abgr(bricks.lit),
      face: abgr(bricks.face),
      joint: abgr(bricks.joint),
    },
    grass: grass && { blade: abgr(grass.blade), shade: abgr(grass.shade) },
  };
}

const grounds = new Map<Theme, GroundColours>();

/** The rock beyond the map, one tile of it. */
export function outsideRock(theme: Theme): Uint32Array {
  const { masonry } = groundOf(theme);
  return masonry ? tile((x, y) => brickAt(masonry, x, y)) : ROCK_TILE;
}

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
      main,
      light,
      rim,
      ...builtOf(theme),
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
  [ice, azure, blue, navy]: Steel,
): number | undefined {
  for (const pad of pads) {
    if (x < pad.x || x >= pad.x + pad.width || y < pad.y || y >= pad.y + TILE) continue;
    const u = x - pad.x;
    const v = y - pad.y;
    const end = u < 2 || u >= pad.width - 2;
    if (v < PAD_SLAB) {
      if (v === 0) return ice;
      if (v === 1 || v === PAD_SLAB - 1) return azure;
      const zig = u % 6 < 3 ? u % 6 : 5 - (u % 6);
      return end || zig === v - 2 ? azure : navy;
    }
    const strut = end || u % TILE === 7 || u % TILE === 8;
    if (material !== Material.Metal) {
      return strut && v < PAD_SLAB + 4 ? (u % 2 === 0 ? azure : blue) : undefined;
    }
    if (strut) return u % 2 === 0 ? azure : blue;
    if (v === TILE - 1) return blue;
    // Diagonal braces from strut to strut.
    const w = (u + 8) % TILE;
    return Math.abs(w - (v - PAD_SLAB) - 2) < 1 ? blue : navy;
  }
  return undefined;
}

/**
 * How a wall of bricks looks: bricks within, a course of long stones where it ends above or below,
 * and a shadowed edge at its sides so that those stones stand proud. It looks a tile away for the
 * ends, which is safe: digging never makes or takes built cells.
 */
function masonryAt(t: Terrain, x: number, y: number, masonry: Masonry): number {
  const v = y & 15;
  const cap =
    (v < 4 && !isBuilt(at(t, x, y - v - 1))) || (v >= 12 && !isBuilt(at(t, x, y + 16 - v)));
  if (cap) {
    if ((y & 3) === 3 || (x & 15) === 15) return masonry.joint;
    return (y & 3) === 2 ? masonry.face : masonry.lit;
  }
  const side = !isBuilt(at(t, x - 2, y)) || !isBuilt(at(t, x + 2, y));
  return side ? masonry.joint : brickAt(masonry, x, y);
}

/** By column, repeating: how deep the grass is, how far blades stand up and roots hang down. */
const TURF = '45544354455454353443545345544354';
const BLADES = '01020012010002100201001201020010';
const ROOTS = '13052140306120415031602140513024';
const column = (pattern: string, x: number) => Number(pattern[x & 31]);

/** Whether grass grew at (x, y), the top of a column of earth: not on walls, spikes or ceilings. */
function grew(born: Terrain, x: number, y: number): boolean {
  const air = (dx: number, dy: number) => at(born, x + dx, y + dy) === Material.Empty;
  return (
    at(born, x, y) === Material.Dirt &&
    air(0, -1) &&
    air(-3, -5) &&
    air(3, -5) &&
    !(air(-3, 5) && air(3, 5))
  );
}

/** How deep in living grass an earth cell lies, or -1. Its blades die with the surface cell. */
function turfDepth(t: Terrain, born: Terrain, x: number, y: number): number {
  const deep = column(TURF, x);
  for (let k = 0; k < deep; k++) {
    if (at(born, x, y - k - 1) !== Material.Empty) continue;
    return at(t, x, y - k) !== Material.Empty && grew(born, x, y - k) ? k : -1;
  }
  return -1;
}

/** What grows into the air at (x, y): a blade from the ground below or a root from above. */
function growthInAir(
  t: Terrain,
  born: Terrain,
  x: number,
  y: number,
  ground: GroundColours,
): number {
  const { grass } = ground;
  if (!grass) return 0;
  for (let k = 1; k <= column(BLADES, x); k++) {
    if (at(born, x, y + k) === Material.Empty) continue;
    // None on ground to land on: its line stays clean.
    const tip = at(t, x, y + k) !== Material.Empty && grew(born, x, y + k);
    if (tip && !isLandable(t, x, y + k)) return grass.blade;
    break;
  }
  const long = column(ROOTS, x);
  for (let k = 1; k <= long; k++) {
    const above = at(born, x, y - k);
    if (above === Material.Empty) continue;
    if (above !== Material.Dirt || at(t, x, y - k) === Material.Empty) break;
    return k === long ? ground.light : k & 1 ? ground.main : ground.dark;
  }
  return 0;
}

/** Paints `area` (already clipped to the map) into `out`, which holds `area.w * area.h` pixels. */
export function paintTerrain(
  t: Terrain,
  pads: readonly PadDef[],
  theme: Theme,
  area: Rect,
  out: Uint32Array,
  born: Terrain = t,
): void {
  const { cells, width } = t;
  const ground = groundOf(theme);
  for (let y = area.y; y < area.y + area.h; y++) {
    let o = (y - area.y) * area.w;
    for (let x = area.x; x < area.x + area.w; x++, o++) {
      const material = cells[y * width + x]!;
      if (material === Material.Empty) {
        out[o] = growthInAir(t, born, x, y, ground);
        continue;
      }
      const texel = (y & 15) * 16 + (x & 15);
      const pad = padColourAt(x, y, material, pads, ground.steel);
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
          continue;
        }
        const depth = ground.grass ? turfDepth(t, born, x, y) : -1;
        if (depth >= 0) {
          out[o] = depth === column(TURF, x) - 1 ? ground.grass!.shade : ground.grass!.blade;
        } else if (beside(t, x, y, 1, isAir)) {
          out[o] = ground.rim;
        } else if (beside(t, x, y, 2, isAir)) {
          out[o] = ground.light;
        } else if (beside(t, x, y, 1, isBuilt)) {
          out[o] = ground.dark;
        } else {
          out[o] = ground.tile[texel]!;
        }
      } else if (material === Material.Metal) {
        out[o] = ground.metal[texel]!;
      } else if (!ground.masonry) {
        out[o] = ROCK_TILE[texel]!;
      } else if (!up && at(t, x, y - 2) === Material.Empty && isLandable(t, x, y - 1)) {
        // Pale stone needs the same shadow under its landing line.
        out[o] = ground.masonry.joint;
      } else {
        out[o] = masonryAt(t, x, y, ground.masonry);
      }
    }
  }
}
