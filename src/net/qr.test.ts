import { describe, expect, it } from 'vitest';
import { QR_QUIET_ZONE, qrSvg } from './qr.ts';

/** The dark modules of the drawn path. */
function modules(path: string): Set<string> {
  const dark = new Set<string>();
  for (const [, x, y, wide] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(wide); i++) dark.add(`${Number(x) + i},${y}`);
  }
  return dark;
}

describe('QR code of a join link', () => {
  const { size, path } = qrSvg('https://someone.github.io/gravity-web/#/join/K7TQM');
  const dark = modules(path);
  const q = QR_QUIET_ZONE;
  const n = size - 2 * q;
  const at = (x: number, y: number) => dark.has(`${x + q},${y + q}`);

  it('is a small version with a four module margin', () => {
    expect(q).toBe(4);
    // Version v has 17 + 4v modules a side.
    expect((n - 17) % 4).toBe(0);
    expect((n - 17) / 4).toBeLessThanOrEqual(4);
    for (const key of dark) {
      for (const v of key.split(',').map(Number)) {
        expect(v).toBeGreaterThanOrEqual(q);
        expect(v).toBeLessThan(size - q);
      }
    }
  });

  it('has its three finder squares and timing lines', () => {
    for (const [left, top] of [
      [0, 0],
      [n - 7, 0],
      [0, n - 7],
    ] as const) {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
          expect(at(left + x, top + y)).toBe(ring !== 2);
        }
      }
    }
    for (let i = 8; i < n - 8; i++) {
      expect(at(i, 6)).toBe(i % 2 === 0);
      expect(at(6, i)).toBe(i % 2 === 0);
    }
  });
});
