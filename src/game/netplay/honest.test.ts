/** No honest repair may ever be refused: the checks against thousands of worlds from real play. */
import { expect, test } from 'vitest';
import { ARENAS } from '../levels/arenas.ts';
import { compileLevel } from '../levels/index.ts';
import {
  createWorld,
  encodeWorld,
  leaveShip,
  startRecording,
  stepWorld,
  type WorldData,
} from '../sim/index.ts';
import { randomPilots } from '../sim/known.ts';
import { createRepairIn, type Here } from './repairIn.ts';
import { fighter } from './rig.testing.ts';

test('thousands of worlds from real matches are all accepted', () => {
  let checked = 0;
  let refused = 0;
  for (const source of ARENAS) {
    for (const players of [2, 4]) {
      const level = compileLevel(source);
      /** The same level with its ground as new: compiling is slow. */
      const fresh = () => ({
        ...level,
        terrain: { ...level.terrain, cells: level.terrain.cells.slice(), dirty: [] },
      });
      // One for the receiving side, which is only read.
      const receiver = createWorld(level, 0, players);
      for (let seed = 1; checked < 500 * (ARENAS.indexOf(source) * 2 + players / 2); seed++) {
        const world = createWorld(fresh(), seed, players);
        receiver.rng = world.rng;
        startRecording(world);
        const random = randomPilots(seed, players);
        const thumbs = world.ships.map((_, i) => fighter(seed * 31 + i));
        const past: WorldData[] = [encodeWorld(world)];
        let after = 0;
        while (world.tick < 3600 && after < 40) {
          // Every other match is fought in earnest, the rest flown at random.
          const inputs = seed % 2 ? thumbs.map((t, i) => t(world, i)) : random();
          if (players === 4 && seed % 3 === 0 && world.tick === 900) leaveShip(world, 3);
          stepWorld(world, inputs);
          if (world.status !== 'playing') after++;
          if (world.tick % 6 !== 0) continue;
          const data = encodeWorld(world);
          // Agreed a while ago: from half a second to twenty.
          const old = past[Math.max(0, past.length - 1 - (checked % 200))]!;
          past.push(data);
          const here: Here = {
            you: 1,
            open: { tick: data.tick, sender: 0, losers: [1] },
            confirmed: data.tick,
            mine: data.tick,
            agreed: { tick: old.tick, scores: old.scores },
            isGone: (seat) => world.ships[seat]!.lives === 0,
          };
          const repairIn = createRepairIn(receiver, 1, () => {});
          const text = JSON.stringify(data);
          const t = data.tick;
          repairIn.part(0, { m: 77, k: 'snap', t, h: 1, i: 0, n: 1, s: text }, here.open);
          if (!repairIn.take(here)) refused++;
          checked++;
        }
      }
    }
  }
  expect(refused).toBe(0);
  expect(checked).toBeGreaterThan(2000);
  // Slower than most: the whole suite runs beside it.
}, 20_000);
