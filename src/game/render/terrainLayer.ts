/** The terrain as a map-sized offscreen canvas, repainted only where the sim dug. */
import { Material, type PadDef, type Rect, type Terrain } from '../types.ts';
import { clipRect, mergeRects, PAINT_MARGIN, paintTerrain } from './paint.ts';
import { canvasOf } from './sprites.ts';
import type { Theme } from './themes.ts';

export interface TerrainLayer {
  canvas: HTMLCanvasElement;
  /** Repaints what changed and empties `terrain.dirty`. */
  update(): void;
}

/** Each cave as it was first seen, before any digging, for what only grows there. */
const newborn = new WeakMap<Terrain, Terrain>();

function bornOf(terrain: Terrain): Terrain {
  let born = newborn.get(terrain);
  if (!born) {
    born = { ...terrain, cells: terrain.cells.slice(), dirty: [] };
    newborn.set(terrain, born);
  }
  return born;
}

export function createTerrainLayer(
  terrain: Terrain,
  pads: readonly PadDef[],
  theme: Theme,
): TerrainLayer {
  const { width, height } = terrain;
  const { canvas, ctx } = canvasOf(width, height);
  const born = theme.grass ? bornOf(terrain) : terrain;

  function paint(area: Rect) {
    if (area.w <= 0 || area.h <= 0) return;
    const image = ctx.createImageData(area.w, area.h);
    paintTerrain(terrain, pads, theme, area, new Uint32Array(image.data.buffer), born);
    ctx.putImageData(image, area.x, area.y);
  }

  paint({ x: 0, y: 0, w: width, h: height });
  terrain.dirty.length = 0;

  return {
    canvas,
    update() {
      if (terrain.dirty.length === 0) return;
      const areas = terrain.dirty.map((rect) => clipRect(rect, width, height, PAINT_MARGIN));
      for (const area of mergeRects(areas)) paint(area);
      terrain.dirty.length = 0;
    },
  };
}

export function isSolid(terrain: Terrain, x: number, y: number): boolean {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= terrain.width || iy >= terrain.height) return true;
  return terrain.cells[iy * terrain.width + ix] !== Material.Empty;
}
