import { describe, expect, test } from 'vitest';
import { computeLayout, DIVIDER } from './layout.ts';

describe('computeLayout', () => {
  // Play areas: the window less the gauge strip (50 or 64) and, upright on touch, the controls
  // (194 with buttons, 146 with the stick). The last two numbers are the world pixels in view.
  test.each([
    ['390x844 buttons', 390, 586, 3, 6, 195, 293],
    ['390x844 stick', 390, 634, 3, 6, 195, 317],
    ['320x568 buttons', 320, 310, 2, 3, 214, 207],
    ['320x568 stick', 320, 358, 2, 3, 214, 239],
    ['360x640 buttons', 360, 382, 3, 6, 180, 191],
    ['844x390', 844, 340, 3, 6, 422, 170],
    ['667x375', 667, 325, 2, 3, 445, 217],
    ['932x430', 932, 380, 3, 7, 400, 163],
    ['1280x720', 1280, 656, 1, 3, 427, 219],
    ['1920x1080', 1920, 1016, 1, 5, 384, 204],
    ['tablet on its side', 1024, 704, 2, 5, 410, 282],
    ['tablet upright', 768, 766, 2, 8, 192, 192],
    ['very wide window', 2400, 700, 1, 4, 600, 175],
    ['low dpr phone', 360, 382, 1, 2, 180, 191],
  ])('%s', (_, w, h, dpr, scale, viewW, viewH) => {
    const layout = computeLayout(w, h, dpr, 'solo');
    expect(layout.scale).toBe(scale);
    expect([layout.width, layout.height]).toEqual([viewW, viewH]);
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
