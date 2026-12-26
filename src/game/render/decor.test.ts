import { expect, test } from 'vitest';
import { Material, type Terrain } from '../types.ts';
import { findDecor } from './decor.ts';
import { THEMES } from './themes.ts';

test('decorations grow the same way every time and go when their ground is dug', () => {
  const width = 640;
  const height = 120;
  const cells = new Uint8Array(width * height).fill(Material.Dirt);
  cells.fill(Material.Empty, width * 30, width * 90);
  const t: Terrain = { width, height, cells, dirty: [] };
  const decor = findDecor(t, THEMES.alien, []);
  expect(new Set(decor.map((d) => d.kind))).toEqual(new Set(['plant', 'drip']));
  expect(findDecor(t, THEMES.alien, []).map((d) => [d.left, d.top])).toEqual(
    decor.map((d) => [d.left, d.top]),
  );
  expect(decor.every((d) => d.standing(t))).toBe(true);
  cells.fill(Material.Empty);
  expect(decor.some((d) => d.standing(t))).toBe(false);
});
