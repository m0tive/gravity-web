import { expect, test } from 'vitest';
import { Material, type Level, type ShipInput, type World } from '../types.ts';
import { generator } from './bits.ts';
import {
  applyWorld,
  createWorld,
  encodeWorld,
  hashWorld,
  restoreState,
  saveState,
  startRecording,
  stepWorld,
} from './index.ts';
import { KNOWN, play, randomPilots, RUNS } from './known.ts';
import { box, fill } from './testing.ts';

/** A small cave full of dirt, so that there is always something being dug. */
function cave(): Level {
  const level = box(320, 240, {
    mode: 'duel',
    pads: [
      { x: 16, y: 220, width: 80, owner: 0 },
      { x: 224, y: 220, width: 80, owner: 1 },
    ],
    starts: [
      { x: 56, y: 213 },
      { x: 264, y: 213 },
    ],
    turrets: [{ x: 160, y: 212, angle: 0 }],
  });
  fill(level, 0, 220, 320, 20);
  fill(level, 110, 60, 100, 160, Material.Dirt);
  fill(level, 0, 0, 320, 40, Material.Dirt);
  return level;
}

function start(): World {
  const world = createWorld(cave(), 5, 4);
  startRecording(world);
  return world;
}

function sameCells(a: World, b: World): boolean {
  const other = b.level.terrain.cells;
  return a.level.terrain.cells.every((cell, i) => cell === other[i]);
}

/** All that a rewind must bring back. */
const state = (world: World) => structuredClone({ ...world, level: null, events: null });

function steps(world: World, inputs: ShipInput[][]) {
  for (const input of inputs) {
    world.scores.fill(0);
    stepWorld(world, input);
  }
}

test('going on and rewinding is as if it never happened', () => {
  const world = start();
  const twin = start();
  const pilots = randomPilots(9, 4);
  const random = generator(10);
  const some = () => Array.from({ length: 1 + Math.floor(random() * 12) }, () => [...pilots()]);
  let dug = 0;
  for (let i = 0; i < 400; i++) {
    const saved = saveState(world);
    const before = state(world);
    const hash = hashWorld(world);
    const inputs = some();
    steps(world, inputs);
    const later = hashWorld(world);
    dug += world.level.terrain.log!.cells.length - saved.dug;
    restoreState(world, saved);
    if (hashWorld(world) !== hash || !sameCells(world, twin)) expect.fail(`rewind ${i}`);
    expect(state(world)).toEqual(before);
    // The same buttons again give the same result, and the twin has only ever done this once.
    steps(world, inputs);
    steps(twin, inputs);
    if (hashWorld(world) !== later || hashWorld(twin) !== later) expect.fail(`replay ${i}`);
  }
  expect(dug).toBeGreaterThan(5000);
});

test('the hash notices one cell and the last digit of one speed', () => {
  const world = start();
  const hash = hashWorld(world);
  world.ships[3]!.vx += Number.EPSILON;
  expect(hashWorld(world)).not.toBe(hash);
  world.ships[3]!.vx = 0;
  expect(hashWorld(world)).toBe(hash);
  world.level.terrain.log!.hash += 1;
  expect(hashWorld(world)).not.toBe(hash);
});

test('a whole world survives being sent as JSON, ground and all', () => {
  const world = start();
  const pilots = randomPilots(21, 4);
  for (let i = 0; i < 900; i++) steps(world, [pilots()]);
  const text = JSON.stringify(encodeWorld(world));
  expect(text.length).toBeLessThan(20_000);

  // The other phone has fallen out of step: it has dug elsewhere.
  const other = start();
  const others = randomPilots(22, 4);
  for (let i = 0; i < 400; i++) steps(other, [others()]);
  applyWorld(other, JSON.parse(text) as ReturnType<typeof encodeWorld>);
  expect(other.ships[0]!.lives).toBe(Infinity);
  expect(hashWorld(other)).toBe(hashWorld(world));
  expect(sameCells(other, world)).toBe(true);
  for (let i = 0; i < 300; i++) {
    const input = pilots();
    steps(world, [input]);
    steps(other, [input]);
  }
  expect(hashWorld(other)).toBe(hashWorld(world));
});

test.each(RUNS)('known answers: $name', (which) => {
  expect(play(which)).toBe(KNOWN[which.name]);
});
