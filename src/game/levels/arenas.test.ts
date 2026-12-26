import { expect, test } from 'vitest';
import { SHIP } from '../config.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import { NO_INPUT } from '../types.ts';
import { ARENAS, findArena } from './arenas.ts';
import { compileLevel, findLevel } from './index.ts';

test.each(ARENAS.map((a) => [a.name, a.id]))('%s is its own mirror image', (name, id) => {
  const level = compileLevel(findArena(id)!);
  const { width, height, cells } = level.terrain;
  expect([level.name, width]).toEqual([name, 768]);
  let different = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cells[y * width + x] !== cells[y * width + width - 1 - x]) different++;
    }
  }
  expect(different).toBe(0);
  const [left, right] = level.pads;
  expect(right).toEqual({ ...left, x: width - left!.x - left!.width, owner: 1 });
  expect(left!.owner).toBe(0);
  expect(level.starts[1]).toEqual({ x: width - level.starts[0]!.x, y: level.starts[0]!.y });
  // Any other pad belongs to nobody and lies across the middle.
  for (const pad of level.pads.slice(2)) {
    expect([pad.owner, pad.x + pad.width / 2]).toEqual([null, width / 2]);
  }
});

test('Dust Up keeps its pad in the middle', () => {
  expect(compileLevel(findArena('dust-up')!).pads).toHaveLength(3);
  expect(compileLevel(findArena('the-bowl-duel')!).pads).toHaveLength(2);
});

test.each(ARENAS.map((a) => a.id))('%s: a ship dropped over a pad lands on it', (id) => {
  const world = createWorld(compileLevel(findArena(id)!), 1, 2);
  world.level.pads.slice(0, 2).forEach((pad, i) => {
    const ship = world.ships[i]!;
    Object.assign(ship, { x: pad.x + pad.width / 2, y: pad.y - SHIP.radius - 12 });
    Object.assign(ship, { landed: false, landedOn: null, vx: 0, vy: 0 });
  });
  for (let i = 0; i < 180; i++) stepWorld(world, [NO_INPUT, NO_INPUT]);
  expect(world.ships.map((s) => [s.alive, s.landed])).toEqual([
    [true, true],
    [true, true],
  ]);
});

test('arenas are found by id for online play, and are not offline maps', () => {
  expect(findLevel('the-bowl-duel')).toBeUndefined();
  expect(findArena('nowhere')).toBeUndefined();
});
