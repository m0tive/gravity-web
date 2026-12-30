import { describe, expect, test } from 'vitest';
import { Material, type Terrain } from '../types.ts';
import { abgr, clipRect, isLandable, mergeRects, PAINT_MARGIN, paintTerrain } from './paint.ts';
import { C } from './palette.ts';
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

describe('meadow', () => {
  const { meadow } = THEMES;
  const grass = [meadow.grass!.blade, meadow.grass!.shade].map(abgr);
  const whole = (t: Terrain) => ({ x: 0, y: 0, w: t.width, h: t.height });
  const paint = (t: Terrain, born = t, area = whole(t)) => {
    const out = new Uint32Array(area.w * area.h);
    paintTerrain(t, [], meadow, area, out, born);
    return out;
  };
  const green = (out: Uint32Array, x: number, y: number) => grass.includes(out[y * 80 + x]!);
  const copy = (t: Terrain): Terrain => ({ ...t, cells: t.cells.slice() });
  const dig = (t: Terrain, x: number, y: number, w: number, h: number) => {
    for (let row = y; row < y + h; row++)
      t.cells.fill(Material.Empty, row * 80 + x, row * 80 + x + w);
  };

  test('grows grass on floors and slopes, never on walls or ceilings', () => {
    const t = ground(80, 60, 50);
    dig(t, 0, 0, 80, 10);
    // A ceiling of earth over a room, and a slope running down to the right in it.
    t.cells.fill(Material.Dirt, 0, 80 * 10);
    for (let x = 20; x < 50; x++) t.cells.fill(Material.Empty, 80 * 10 + x, 80 * 10 + x + 1);
    dig(t, 0, 10, 80, 40);
    for (let x = 30; x < 50; x++) {
      for (let y = 20 + (x - 30); y < 50; y++) t.cells[y * 80 + x] = Material.Dirt;
    }
    const out = paint(t);
    // Floor, then the slope.
    expect(green(out, 65, 52)).toBe(true);
    expect(green(out, 40, 30)).toBe(true);
    // The wall on the slope's left, and the ceiling.
    for (let y = 26; y < 45; y++) expect(green(out, 30, y)).toBe(false);
    for (let x = 0; x < 80; x++) {
      for (let y = 5; y < 14; y++) expect(green(out, x, y)).toBe(false);
    }
  });

  test('keeps the landing line clear of blades', () => {
    const t = ground();
    const out = paint(t);
    for (let x = 16; x < 64; x++) {
      expect(out[29 * 80 + x]).toBe(0);
      expect(out[30 * 80 + x]).toBe(abgr(C.yellow));
      expect(green(out, x, 32)).toBe(true);
    }
  });

  test('leaves a crater bare, and repainting matches painting everything again', () => {
    const t = ground();
    dig(t, 0, 45, 80, 8);
    const born = copy(t);
    const out = paint(t, born);
    // A root hangs from the ceiling of the lower room.
    expect(out.subarray(45 * 80, 46 * 80).some((p) => p !== 0)).toBe(true);
    for (const hole of [
      { x: 36, y: 30, w: 8, h: 6 },
      { x: 20, y: 42, w: 9, h: 3 },
    ]) {
      dig(t, hole.x, hole.y, hole.w, hole.h);
      const area = clipRect(hole, t.width, t.height, PAINT_MARGIN);
      const part = paint(t, born, area);
      for (let y = 0; y < area.h; y++) {
        out.set(part.subarray(y * area.w, (y + 1) * area.w), (area.y + y) * t.width + area.x);
      }
      expect(out).toEqual(paint(t, born));
    }
    for (let x = 36; x < 44; x++) {
      for (let y = 36; y < 40; y++) expect(green(out, x, y)).toBe(false);
    }
  });

  test('lays rock as bricks in greys, with long stones at its ends', () => {
    const t = ground(80, 80, 0);
    dig(t, 0, 0, 80, 80);
    for (let y = 16; y < 64; y++) t.cells.fill(Material.Rock, y * 80 + 32, y * 80 + 48);
    const out = paint(t);
    const { lit, face, joint } = meadow.bricks!;
    const stone = new Set([lit, face, joint].map(abgr));
    for (let x = 32; x < 48; x++) expect(stone.has(out[40 * 80 + x]!)).toBe(true);
    // The top course is one long stone; a course within is broken by joints.
    const joints = (y: number) =>
      out.subarray(y * 80 + 34, y * 80 + 46).filter((p) => p === abgr(joint)).length;
    expect(joints(18)).toBe(0);
    expect(joints(34)).toBeGreaterThan(0);
  });
});

test('nearby repaints are joined, far ones are not', () => {
  const pit = (x: number, y: number) => ({ x, y, w: 20, h: 20 });
  expect(mergeRects([pit(0, 0), pit(30, 0), pit(10, 0), pit(400, 400)])).toEqual([
    { x: 0, y: 0, w: 50, h: 20 },
    pit(400, 400),
  ]);
});
