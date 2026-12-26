import { expect, test } from 'vitest';
import { findArena } from './arenas.ts';
import { compileLevel, findLevel } from './index.ts';

test('the online Bowl is its own mirror image, cell by cell', () => {
  const level = compileLevel(findArena('the-bowl-duel')!);
  const { width, height, cells } = level.terrain;
  expect([level.name, width, height]).toEqual(['The Bowl', 768, 1216]);
  let different = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cells[y * width + x] !== cells[y * width + width - 1 - x]) different++;
    }
  }
  expect(different).toBe(0);
  const [left, right] = level.pads;
  expect(level.pads).toHaveLength(2);
  expect(right).toEqual({ ...left, x: width - left!.x - left!.width, owner: 1 });
  expect(left!.owner).toBe(0);
  expect(level.starts[1]).toEqual({ x: width - level.starts[0]!.x, y: level.starts[0]!.y });
});

test('arenas are found by id for online play, and are not offline maps', () => {
  expect(findLevel('the-bowl-duel')).toBeUndefined();
  expect(findArena('nowhere')).toBeUndefined();
});
