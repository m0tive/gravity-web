import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

interface Icon {
  src: string;
  sizes: string;
}

const file = (path: string) => readFileSync(new URL(`../public/${path}`, import.meta.url));

/** Width and height of a PNG, or null for anything else, such as the pointer Git LFS leaves. */
function pngSize(path: string): string | null {
  const bytes = file(path);
  if (bytes.toString('latin1', 1, 4) !== 'PNG') return null;
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

test('the icons are real pictures of the size they say', () => {
  const { icons } = JSON.parse(file('manifest.webmanifest').toString()) as { icons: Icon[] };
  expect(icons).toHaveLength(3);
  for (const icon of icons) expect(pngSize(icon.src), icon.src).toBe(icon.sizes);
  expect(pngSize('icons/apple-touch-icon.png')).toBe('180x180');
});
