import { expect, test } from 'vitest';
import { compileLevel } from '../levels/index.ts';
import { findArena } from '../levels/arenas.ts';
import { applyWorld, createWorld, encodeWorld, startRecording, stepWorld } from '../sim/index.ts';
import { randomPilots } from '../sim/known.ts';
import { createJoiner, split } from './chunks.ts';
import { isWorldData } from './snapshotCheck.ts';

test('a real world passes, in parts, and a damaged one does not', () => {
  const world = createWorld(compileLevel(findArena('the-bowl-duel')!), 3, 4);
  startRecording(world);
  const pilots = randomPilots(5, 4);
  for (let i = 0; i < 900; i++) stepWorld(world, pilots());
  const text = JSON.stringify(encodeWorld(world));
  const parts = split(text);
  const joiner = createJoiner();
  let whole: string | null = null;
  parts.forEach((part, i) => {
    expect(JSON.stringify({ s: part }).length).toBeLessThan(11_500);
    whole = joiner.add(1, 900, i, parts.length, part);
  });
  expect(whole).toBe(text);
  const data = () => JSON.parse(text) as ReturnType<typeof encodeWorld>;
  expect(isWorldData(data(), world)).toBe(true);
  const spoilt = [
    { ...data(), dug: '!!' },
    // A run far longer than the map.
    { ...data(), dug: `00${'_'.repeat(5)}1` },
    { ...data(), ships: data().ships.slice(1) },
    { ...data(), tick: 'x' },
    { ...data(), shots: [{ kind: 'laser' }] },
    { ...data(), ships: data().ships.map((s) => ({ ...s, x: null })) },
  ];
  const ship = (over: object) => ({
    ...data(),
    ships: data().ships.map((s) => ({ ...s, ...over })),
  });
  // A ship in its print is real; these are not.
  expect(isWorldData(ship({ carved: true, wallX: 0.6, wallY: -0.8 }), world)).toBe(true);
  spoilt.push(
    ship({ carved: 1 }),
    ship({ wallX: 2 }),
    ship({ wallY: null }),
    ship({ grindIn: 99 }),
    ship({ carved: undefined }),
  );
  for (const bad of spoilt) expect(isWorldData(bad, world)).toBe(false);
});

test('a forged ship buried in the ground, carved or not, does not hang the step', () => {
  const world = createWorld(compileLevel(findArena('the-bowl-duel')!), 3, 2);
  startRecording(world);
  const { width, height } = world.level.terrain;
  for (const carved of [true, false]) {
    for (const [x, y] of [
      [width / 2, height - 20],
      [5, 5],
    ]) {
      const data = encodeWorld(world);
      Object.assign(data.ships[0]!, { x, y, vx: 200, vy: 200, carved, wallX: 1, grace: 0 });
      expect(isWorldData(data, world)).toBe(true);
      applyWorld(world, data);
      for (let i = 0; i < 120; i++) stepWorld(world, []);
      expect(Number.isFinite(world.ships[0]!.x + world.ships[0]!.y)).toBe(true);
    }
  }
});
