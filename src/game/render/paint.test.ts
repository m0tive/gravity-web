import { describe, expect, test } from 'vitest';
import { Material, type Terrain } from '../types.ts';
import { abgr, clipRect, isLandable, mergeRects, PAINT_MARGIN, paintTerrain } from './paint.ts';
import { THEMES } from './themes.ts';

function ground(width = 80, height = 60, top = 30): Terrain {
  const cells = new Uint8Array(width * height).fill(Material.Dirt);
  cells.fill(Material.Empty, 0, width * top);
  return { width, height, cells, dirty: [] };
}

function paintAll(t: Terrain) {
  const out = new Uint32Array(t.width * t.height);
  paintTerrain(t, [], THEMES.alien, { x: 0, y: 0, w: t.width, h: t.height }, out);
  return out;
}

describe('paintTerrain', () => {
  test('leaves air clear and ground opaque', () => {
    const t = ground();
    const out = paintAll(t);
    expect(out[0]).toBe(0);
    expect(out[40 * t.width + 5]! >>> 24).toBe(255);
  });

  test('repainting around a hole matches painting everything again, with a new rim', () => {
    const t = ground();
    const out = paintAll(t);
    const hole = { x: 36, y: 40, w: 8, h: 6 };
    for (let y = hole.y; y < hole.y + hole.h; y++) {
      t.cells.fill(Material.Empty, y * t.width + hole.x, y * t.width + hole.x + hole.w);
    }
    const area = clipRect(hole, t.width, t.height, PAINT_MARGIN);
    const part = new Uint32Array(area.w * area.h);
    paintTerrain(t, [], THEMES.alien, area, part);
    for (let y = 0; y < area.h; y++) {
      out.set(part.subarray(y * area.w, (y + 1) * area.w), (area.y + y) * t.width + area.x);
    }
    expect(out).toEqual(paintAll(t));
    expect(out[42 * t.width + hole.x - 1]).toBe(abgr(THEMES.alien.rim));
  });

  test('tells flat ground from a step', () => {
    const t = ground();
    expect(isLandable(t, 40, 30)).toBe(true);
    for (let y = 20; y < 30; y++) t.cells.fill(Material.Dirt, y * 80 + 43, y * 80 + 80);
    expect(isLandable(t, 40, 30)).toBe(false);
  });
});

test('nearby repaints are joined, far ones are not', () => {
  const pit = (x: number, y: number) => ({ x, y, w: 20, h: 20 });
  expect(mergeRects([pit(0, 0), pit(30, 0), pit(10, 0), pit(400, 400)])).toEqual([
    { x: 0, y: 0, w: 50, h: 20 },
    pit(400, 400),
  ]);
});
