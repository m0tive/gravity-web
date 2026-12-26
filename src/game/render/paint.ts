/**
 * Turns terrain cells into pixels. Pure: it writes into a plain Uint32Array laid out like
 * ImageData on a little-endian machine (0xAABBGGRR). Every colour depends only on position and
 * nearby cells, so repainting a part matches painting the whole.
 */
import { LANDING } from '../config.ts';
import { PAD_SLAB } from '../levels/compile.ts';
import { Material, type PadDef, type Rect, type Terrain } from '../types.ts';
import { hash, valueNoise } from './noise.ts';
import { padColour } from './palette.ts';

/** How far from a change a pixel's colour can depend on it. */
export const PAINT_MARGIN = 16;
/** Chamfer distance (5 per pixel) at which shading stops getting darker. */
const DEEP = 14 * 5;
const SCORCH_RADIUS = 3;

export function abgr(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0;
}

const ramp = (...hex: string[]) => Uint32Array.from(hex, abgr);

const DIRT = ramp(
  '#2a1218',
  '#3b1a18',
  '#4f2419',
  '#66301b',
  '#7e3d1f',
  '#964c24',
  '#ad5d2a',
  '#c27032',
  '#d6863d',
);
const DIRT_RIM = ramp('#ffe3a6', '#f2a457', '#d07a38', '#b8662e');
const ROCK = ramp(
  '#121626',
  '#181e31',
  '#20283f',
  '#29334e',
  '#333f5d',
  '#3f4d6d',
  '#4c5c7f',
  '#5c6e93',
  '#7083a8',
);
const ROCK_RIM = ramp('#dcebff', '#8ea4cc', '#6c81aa', '#66799f');
const METAL = ramp('#1c1d30', '#2e3048', '#444763', '#5d6282', '#7c83a6', '#a6aecd', '#d5dbf0');
const SCORCH = ramp('#24100f', '#381811', '#512314');
/** The very edge of a burnt face, bright enough to keep the hole's shape against the sky. */
const SCORCH_EDGE = ramp('#7a3418', '#9a4a22');
const EMBER = abgr('#ff7a2a');
const PEBBLE = ramp('#c9925e', '#8d6a58', '#3a1c18');

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function pick(colours: Uint32Array, level: number): number {
  const i = level < 0 ? 0 : level >= colours.length ? colours.length - 1 : level | 0;
  return colours[i]!;
}

/** Distance from each cell of `area` to the nearest empty one, in chamfer units, capped. */
function distances(t: Terrain, area: Rect): Uint8Array {
  const { w, h } = area;
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = (area.y + y) * t.width + area.x;
    for (let x = 0; x < w; x++) d[y * w + x] = t.cells[row + x] === Material.Empty ? 0 : DEEP;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i]!;
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1]! + 5);
      if (y > 0) {
        v = Math.min(v, d[i - w]! + 5);
        if (x > 0) v = Math.min(v, d[i - w - 1]! + 7);
        if (x < w - 1) v = Math.min(v, d[i - w + 1]! + 7);
      }
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i]!;
      if (v === 0) continue;
      if (x < w - 1) v = Math.min(v, d[i + 1]! + 5);
      if (y < h - 1) {
        v = Math.min(v, d[i + w]! + 5);
        if (x < w - 1) v = Math.min(v, d[i + w + 1]! + 7);
        if (x > 0) v = Math.min(v, d[i + w - 1]! + 7);
      }
      d[i] = v;
    }
  }
  return d;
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

/** Marks the ground around pixels that were dirt and are now gone. */
export function markScorch(t: Terrain, before: Uint8Array, scorch: Uint8Array, area: Rect): void {
  const R = SCORCH_RADIUS;
  for (let y = area.y; y < area.y + area.h; y++) {
    for (let x = area.x; x < area.x + area.w; x++) {
      const i = y * t.width + x;
      if (before[i] !== Material.Dirt || t.cells[i] !== Material.Empty) continue;
      before[i] = Material.Empty;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= t.width || ny >= t.height) continue;
          const j = ny * t.width + nx;
          if (t.cells[j] !== Material.Dirt) continue;
          const dist = Math.abs(dx) + Math.abs(dy);
          const strength = dist <= 1 ? 3 : dist <= 2 ? 2 : dist <= 4 ? 1 : 0;
          if (strength > scorch[j]!) scorch[j] = strength;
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

const FACET = 13;

/** Rock: irregular facets, each lit from the upper left, with dark cracks between some. */
function rockLevel(x: number, y: number): number {
  const wx = x + valueNoise(x / 7, y / 7, 11) * 5;
  const wy = y + valueNoise(x / 7, y / 7, 12) * 5;
  const cx = Math.floor(wx / FACET);
  const cy = Math.floor(wy / FACET);
  let best = 1e9;
  let second = 1e9;
  let bx = 0;
  let by = 0;
  let bi = 0;
  let bj = 0;
  for (let j = cy - 1; j <= cy + 1; j++) {
    for (let i = cx - 1; i <= cx + 1; i++) {
      const dx = wx - (i + hash(i, j, 3)) * FACET;
      const dy = wy - (j + hash(i, j, 4)) * FACET;
      const d = dx * dx + dy * dy;
      if (d < best) {
        second = best;
        best = d;
        bx = dx;
        by = dy;
        bi = i;
        bj = j;
      } else if (d < second) {
        second = d;
      }
    }
  }
  const edge = Math.sqrt(second) - Math.sqrt(best);
  if (edge < 0.9 && hash(bi, bj, 6) < 0.8) return 1.2;
  return 3.2 + hash(bi, bj, 5) * 2.2 - (bx + by) / 6 + (hash(x, y, 7) - 0.5) * 0.7;
}

function dirtLevel(x: number, y: number): number {
  const big = valueNoise(x / 29, y / 29, 1);
  const mid = valueNoise(x / 9, y / 9, 2);
  // Strata: wavy bands of uneven thickness.
  const band = y + valueNoise(x / 47, y / 47, 8) * 26 + valueNoise(x / 13, 0, 9) * 3;
  const layer = hash(Math.floor(band / 7), 0, 10);
  const seam = band % 21 < 1.2 ? -1.6 : 0;
  return 4.2 + (big - 0.5) * 2.6 + (mid - 0.5) * 2 + (layer - 0.5) * 2 + seam;
}

function metalColour(x: number, y: number, up: number, pads: readonly PadDef[]): number {
  for (const pad of pads) {
    if (x < pad.x || x >= pad.x + pad.width || y < pad.y || y >= pad.y + PAD_SLAB) continue;
    const u = x - pad.x;
    const v = y - pad.y;
    const colour = padColour(pad.owner);
    if (v === 0) return abgr(colour.light);
    if (v === 1) return abgr(colour.main);
    if (u < 2 || u >= pad.width - 2) return pick(METAL, 4);
    // Hazard stripes in the owner's colour.
    if (v < PAD_SLAB - 1) return (u + v) % 8 < 4 ? abgr(colour.dark) : pick(METAL, 1);
    return pick(METAL, u % 8 === 4 ? 5 : 2);
  }
  if (up === 1) return pick(METAL, 5);
  return pick(
    METAL,
    x % 16 === 0 || y % 16 === 0 ? 1 : 2 + (hash(x >> 4, y >> 4, 2) < 0.5 ? 1 : 0),
  );
}

/** Paints `area` (already clipped to the map) into `out`, which holds `area.w * area.h` pixels. */
export function paintTerrain(
  t: Terrain,
  pads: readonly PadDef[],
  scorch: Uint8Array,
  area: Rect,
  out: Uint32Array,
): void {
  const { cells, width, height } = t;
  const around = clipRect(area, width, height, PAINT_MARGIN);
  const dist = distances(t, around);
  const isEmpty = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && cells[y * width + x] === Material.Empty;

  for (let y = area.y; y < area.y + area.h; y++) {
    for (let x = area.x; x < area.x + area.w; x++) {
      const o = (y - area.y) * area.w + (x - area.x);
      const i = y * width + x;
      const material = cells[i];
      if (material === Material.Empty) {
        out[o] = 0;
        continue;
      }
      const d = dist[(y - around.y) * around.w + (x - around.x)]!;
      // Distance to open air straight up and down, for the lit and shadowed rims.
      let up = 9;
      let down = 9;
      if (d < 30) {
        for (let k = 1; k <= 4; k++) {
          if (isEmpty(x, y - k)) {
            up = k;
            break;
          }
        }
        for (let k = 1; k <= 3; k++) {
          if (isEmpty(x, y + k)) {
            down = k;
            break;
          }
        }
      }
      if (material === Material.Metal) {
        out[o] = metalColour(x, y, up, pads);
        continue;
      }
      const dirt = material === Material.Dirt;
      const colours = dirt ? DIRT : ROCK;
      const rim = dirt ? DIRT_RIM : ROCK_RIM;
      const dither = (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16 - 0.5;

      const burnt = dirt ? scorch[i]! : 0;
      // A surface facing up is always lit, fresh craters included: bright and two deep where a
      // ship could stand, dull where it is too rough.
      if (up <= 2) {
        const flat = isLandable(t, x, y + 1 - up);
        if (up === 1) out[o] = flat ? rim[0]! : rim[2]!;
        else out[o] = flat ? rim[1]! : burnt > 0 ? SCORCH[2]! : colours[6]!;
        continue;
      }
      if (burnt > 0 && d <= 20) {
        if (d <= 7) out[o] = hash(x, y, 13) < 0.08 ? EMBER : SCORCH_EDGE[(x ^ y) & 1]!;
        else out[o] = pick(SCORCH, 3 - burnt + dither * 0.8 + 0.4);
        continue;
      }
      if (up === 3 && (x + y) & 1) {
        out[o] = rim[3]!;
        continue;
      }
      if (down === 1) {
        out[o] = colours[0]!;
        continue;
      }
      const depth = d / DEEP;
      let level = dirt ? dirtLevel(x, y) : rockLevel(x, y);
      level += dither * 0.9 - depth * depth * 1.4 - depth * 1.6 - (y / height) * 0.9 + 0.8;
      if (down <= 3) level -= (4 - down) * 0.9;
      else if (d <= 5) level += isEmpty(x - 1, y) || isEmpty(x - 1, y - 1) ? 1.6 : -1.4;
      else if (up === 3 || up === 4) level += 1.3;
      if (dirt && d > 7) {
        const px = x >> 2;
        const py = y >> 2;
        const r = hash(px, py, 15);
        if (r < 0.035 && (x & 3) < 3 && (y & 3) < 2) {
          out[o] = PEBBLE[(y & 3) === 1 ? 2 : r < 0.012 ? 0 : 1]!;
          continue;
        }
      }
      out[o] = pick(colours, level);
    }
  }
}
