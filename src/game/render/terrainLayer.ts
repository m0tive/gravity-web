/** The terrain as a map-sized offscreen canvas, repainted only where the sim dug. */
import { Material, type PadDef, type Rect, type Terrain } from '../types.ts';
import { clipRect, markScorch, PAINT_MARGIN, paintTerrain } from './paint.ts';
import { canvasOf } from './sprites.ts';

export interface TerrainLayer {
  canvas: HTMLCanvasElement;
  /** Repaints what changed and empties `terrain.dirty`. */
  update(): void;
}

export function createTerrainLayer(terrain: Terrain, pads: readonly PadDef[]): TerrainLayer {
  const { width, height } = terrain;
  const { canvas, ctx } = canvasOf(width, height);
  const before = terrain.cells.slice();
  const scorch = new Uint8Array(width * height);

  function paint(area: Rect) {
    if (area.w <= 0 || area.h <= 0) return;
    const image = ctx.createImageData(area.w, area.h);
    paintTerrain(terrain, pads, scorch, area, new Uint32Array(image.data.buffer));
    ctx.putImageData(image, area.x, area.y);
  }

  paint({ x: 0, y: 0, w: width, h: height });
  terrain.dirty.length = 0;

  return {
    canvas,
    update() {
      if (terrain.dirty.length === 0) return;
      for (const rect of terrain.dirty) {
        markScorch(terrain, before, scorch, clipRect(rect, width, height, 1));
      }
      for (const rect of terrain.dirty) paint(clipRect(rect, width, height, PAINT_MARGIN));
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
