import { describe, expect, test } from 'vitest';
import { computeLayout, DIVIDER } from './layout.ts';

describe('computeLayout', () => {
  // Play areas: the window less the gauge strip (50 or 64). The last two numbers are the world pixels in view.
  test.each([
    ['390x844', 390, 780, 3, 3, 390, 780],
    ['320x568', 320, 504, 2, 2, 320, 504],
    ['360x640', 360, 576, 3, 3, 360, 576],
    ['844x390', 844, 340, 3, 3, 844, 340],
    ['932x430', 932, 380, 3, 3, 932, 380],
    ['667x375', 667, 325, 2, 2, 667, 325],
    ['1280x720', 1280, 656, 1, 2, 640, 328],
    ['1366x768', 1366, 704, 1, 2, 683, 352],
    ['1440x900', 1440, 836, 2, 4, 720, 418],
    ['1920x1080', 1920, 1016, 1, 3, 640, 339],
    ['tablet on its side', 1024, 704, 2, 3, 683, 470],
    ['tablet upright', 768, 960, 2, 4, 384, 480],
    ['very wide window', 2400, 700, 1, 3, 800, 234],
    ['low dpr phone', 360, 576, 1, 1, 360, 576],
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
