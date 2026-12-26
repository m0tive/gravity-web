import { expect, test } from 'vitest';
import { abgr, paintTerrain } from './paint.ts';
import { C } from './palette.ts';
import { THEMES } from './themes.ts';

const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts', '!./palette.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

test('no colour is written anywhere but in the palette, and nothing is blended', () => {
  for (const [file, text] of Object.entries(sources)) {
    expect(text, file).not.toMatch(/['"]#[0-9a-f]{3,8}['"]|rgba?\(|globalAlpha|Gradient/i);
  }
});

test('the palette stays small and painted terrain stays inside it', () => {
  const allowed = new Set([0, ...Object.values(C).map(abgr)]);
  expect(allowed.size).toBeLessThanOrEqual(32);
  const cells = Uint8Array.from({ length: 64 * 64 }, (_, i) => Math.floor(i / 640) % 4);
  const out = new Uint32Array(cells.length);
  const pad = { x: 8, y: 30, width: 48, owner: 0 };
  for (const theme of Object.values(THEMES)) {
    paintTerrain(
      { width: 64, height: 64, cells, dirty: [] },
      [pad],
      theme,
      { x: 0, y: 0, w: 64, h: 64 },
      out,
    );
    expect(out.every((pixel) => allowed.has(pixel))).toBe(true);
  }
});
