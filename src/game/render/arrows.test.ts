import { expect, test } from 'vitest';
import { placeArrow } from './arrows.ts';

test('no arrow for a target in view', () => {
  expect(placeArrow(400, 240, 10, 10, 14)).toBeNull();
});

test('an arrow sits inside the edge and points at its target', () => {
  expect(placeArrow(400, 240, 1000, 120, 14)).toEqual({ x: 386, y: 120, angle: Math.PI / 2 });
  expect(placeArrow(400, 240, 200, -500, 14)).toEqual({ x: 200, y: 14, angle: 0 });
  const corner = placeArrow(400, 240, 5000, 5000, 14)!;
  expect(corner.x).toBeLessThanOrEqual(386);
  expect(corner.y).toBe(226);
});
