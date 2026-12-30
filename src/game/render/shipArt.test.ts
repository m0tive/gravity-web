import { describe, expect, test } from 'vitest';
import { LANDING, SHIP } from '../config.ts';
import { HEADINGS, headingIndex } from '../shipShape.ts';
import { shipFeet, shipPixels } from './shipArt.ts';

const all = Array.from({ length: HEADINGS }, (_, i) => shipPixels(i));
const key = (p: { dx: number; dy: number }) => `${p.dx},${p.dy}`;

describe('ship art', () => {
  test('upright, the corners are a leg span apart and stand where the circle touches', () => {
    const [left, right] = shipFeet(0);
    expect(right.dx - left.dx).toBe(LANDING.legSpan);
    // The pixel row just above ground for a ship resting `radius` over it.
    expect([left.dy, right.dy]).toEqual([SHIP.radius - 1, SHIP.radius - 1]);
    expect(Math.min(...all[0]!.map((p) => p.dy))).toBe(-SHIP.radius);
  });

  test('every heading points its nose the right way', () => {
    all.forEach((pixels, i) => {
      const nose = pixels.filter((p) => p.tone === 'nose');
      expect(nose.length).toBeGreaterThan(0);
      expect(nose.length).toBeLessThanOrEqual(4);
      const at = Math.atan2(nose[0]!.dx, -nose[0]!.dy);
      expect(headingIndex(at - (i / HEADINGS) * Math.PI * 2 + 0)).toSatisfy(
        (off: number) => Math.min(off, HEADINGS - off) <= 1,
      );
    });
  });

  test('quarter turns are exact', () => {
    all.forEach((pixels, i) => {
      const turned = new Set(all[(i + HEADINGS / 4) % HEADINGS]!.map(key));
      expect(new Set(pixels.map((p) => key({ dx: -p.dy + 0, dy: p.dx })))).toEqual(turned);
    });
  });
});

test('headingIndex wraps', () => {
  expect(headingIndex(-Math.PI / 2)).toBe(24);
  expect(headingIndex(Math.PI * 2)).toBe(0);
});
