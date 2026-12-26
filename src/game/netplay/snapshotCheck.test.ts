import { expect, test } from 'vitest';
import { compileLevel } from '../levels/index.ts';
import { findArena } from '../levels/arenas.ts';
import { createWorld, encodeWorld, startRecording, stepWorld } from '../sim/index.ts';
import { randomPilots } from '../sim/known.testing.ts';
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
  for (const bad of spoilt) expect(isWorldData(bad, world)).toBe(false);
});
