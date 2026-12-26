import { describe, expect, test } from 'vitest';
import { computeLayout, DIVIDER } from './layout.ts';

describe('computeLayout', () => {
  test.each([
    [390, 844, 3, 5],
    [844, 390, 3, 5],
    [1280, 720, 1, 3],
  ])('%ix%i at dpr %i scales by %i with square pixels', (w, h, dpr, scale) => {
    const layout = computeLayout(w, h, dpr, 'solo');
    expect(layout.scale).toBe(scale);
    expect(layout.width).toBe(Math.ceil((w * dpr) / scale));
    expect(layout.cssWidth * dpr).toBeCloseTo(layout.width * scale);
    expect(layout.cssHeight * dpr).toBeCloseTo(layout.height * scale);
    expect(layout.views).toEqual([{ x: 0, y: 0, w: layout.width, h: layout.height }]);
  });

  test.each([
    [844, 390],
    [390, 844],
  ])('splits a %ix%i duel along the long side', (w, h) => {
    const { views, divider, width, height } = computeLayout(w, h, 3, 'duel');
    const [a, b] = views;
    if (w > h) {
      expect(a!.w + DIVIDER + b!.w).toBe(width);
      expect(divider).toEqual({ x: a!.w, y: 0, w: DIVIDER, h: height });
    } else {
      expect(a!.h + DIVIDER + b!.h).toBe(height);
      expect(divider).toEqual({ x: 0, y: a!.h, w: width, h: DIVIDER });
    }
  });

  test('never scales below one', () => {
    expect(computeLayout(100, 60, 1, 'solo').scale).toBe(1);
  });
});
