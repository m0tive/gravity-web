/**
 * Turns terrain cells into pixels. Pure: it writes into a plain Uint32Array laid out like
 * ImageData on a little-endian machine (0xAABBGGRR). Every colour depends only on position and
 * nearby cells, so repainting a part matches painting the whole.
 */
import { LANDING } from '../config.ts';
import { PAD_SLAB } from '../levels/compile.ts';
import { Material, type PadDef, type Rect, type Terrain } from '../types.ts';
import { C, padColour } from './palette.ts';

/** How far from a change a pixel's colour can depend on it. */
export const PAINT_MARGIN = 8;

export function abgr(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0;
}

/** A 16x16 repeating texture: '#' light, '+' middle, '.' dark. */
function texture(colours: readonly [string, string, string], rows: readonly string[]) {
  const [light, middle, dark] = colours.map(abgr) as [number, number, number];
  return Uint32Array.from([...rows.join('')], (c) =>
    c === '#' ? light : c === '.' ? dark : middle,
  );
}

/** Round clods. */
export const DIRT_TILE = texture(
  [C.dirtLight, C.dirt, C.dirtDark],
  [
    '+##+++++++++..++',
    '#+++.+++#+++++++',
    '#+++.++#++.+++++',
    '++++.+++++.++##+',
    '....++++..++#+++',
    '.+++++++++++++++',
    '++++#++++++++...',
    '+++#++.++##+++++',
    '++++++.+#+++.+++',
    '#+++..++#+++.++#',
    '++.+++++++++.+#+',
    '++##+++++...++++',
    '.#+++.+++++++++.',
    '+++++.+#++++#+++',
    '++...++++.+#++.+',
    '+++++++..+++++.+',
  ],
);
/** Big angular stones with dark joints. */
export const ROCK_TILE = texture(
  [C.rockLight, C.rock, C.rockDark],
  [
    '..######...#####',
    '.#++++++..#+++++',
    '#++++++++.#++++.',
    '#++++++++.#+++..',
    '+++++++++..++..#',
    '+++++++..#.....#',
    '.+++++..#++####+',
    '...+...#++++++++',
    '###...#+++++++++',
    '++++#.#++++++++.',
    '+++++.+++++++++.',
    '+++++..++++++...',
    '++++...+++++..##',
    '.++..##......#++',
    '....#+++..###+++',
    '...######..+++++',
  ],
);

const METAL = {
  silver: abgr(C.silver),
  grey: abgr(C.grey),
  slate: abgr(C.slate),
};
const SCORCHED = abgr(C.dirtDark);
const FLAT_LINE = abgr(C.cream);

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

/** Marks the ground around pixels that were dirt and are now gone. */
export function markScorch(t: Terrain, before: Uint8Array, scorch: Uint8Array, area: Rect): void {
  for (let y = area.y; y < area.y + area.h; y++) {
    for (let x = area.x; x < area.x + area.w; x++) {
      const i = y * t.width + x;
      if (before[i] !== Material.Dirt || t.cells[i] !== Material.Empty) continue;
      before[i] = Material.Empty;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(t.height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(t.width - 1, x + 1); nx++) {
          if (t.cells[ny * t.width + nx] === Material.Dirt) scorch[ny * t.width + nx] = 1;
        }
      }
    }
  }
}

/** How far the ground under a foot may sit above or below the middle. */
const FOOT_DROP = Math.ceil((Math.tan(LANDING.maxSlope) * LANDING.legSpan) / 2);

/** Whether the surface at (x, y) is level enough, over the span of the legs, to set down on. */
export function isLandable(t: Terrain, x: number, y: number): boolean {
  const solid = (cx: number, cy: number) =>
    cx < 0 ||
    cy < 0 ||
    cx >= t.width ||
    cy >= t.height ||
    t.cells[cy * t.width + cx] !== Material.Empty;
  const half = LANDING.legSpan / 2;
  for (const dx of [-half, -half / 2, half / 2, half]) {
    // Air just above the allowed band and ground just inside it.
    const drop = Math.max(1, Math.round((FOOT_DROP * Math.abs(dx)) / half));
    if (solid(x + dx, y - drop - 1) || !solid(x + dx, y + drop)) return false;
  }
  return true;
}

function metalColour(x: number, y: number, up: boolean, pads: readonly PadDef[]): number {
  for (const pad of pads) {
    if (x < pad.x || x >= pad.x + pad.width || y < pad.y || y >= pad.y + PAD_SLAB) continue;
    const v = y - pad.y;
    if (v === 0) return METAL.silver;
    if (v === 1) return abgr(padColour(pad.owner).main);
    return v === PAD_SLAB - 1 ? METAL.slate : METAL.grey;
  }
  return up || (x % 8 === 3 && y % 8 === 3) ? METAL.grey : METAL.slate;
}

/** Paints `area` (already clipped to the map) into `out`, which holds `area.w * area.h` pixels. */
export function paintTerrain(
  t: Terrain,
  pads: readonly PadDef[],
  scorch: Uint8Array,
  area: Rect,
  out: Uint32Array,
): void {
  const { cells, width } = t;
  for (let y = area.y; y < area.y + area.h; y++) {
    let o = (y - area.y) * area.w;
    for (let x = area.x; x < area.x + area.w; x++, o++) {
      const i = y * width + x;
      const material = cells[i];
      if (material === Material.Empty) {
        out[o] = 0;
        continue;
      }
      // Above the top of the map is rock, so there is never open air there.
      const up = y > 0 && cells[i - width] === Material.Empty;
      if (material === Material.Metal) {
        out[o] = metalColour(x, y, up, pads);
      } else if (up && isLandable(t, x, y)) {
        out[o] = FLAT_LINE;
      } else if (material === Material.Dirt) {
        out[o] = scorch[i] ? SCORCHED : DIRT_TILE[(y & 15) * 16 + (x & 15)]!;
      } else {
        out[o] = ROCK_TILE[(y & 15) * 16 + (x & 15)]!;
      }
    }
  }
}
