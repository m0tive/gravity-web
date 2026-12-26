import { describe, expect, it } from 'vitest';
import { createBot } from './bot.ts';
import { findArena } from './levels/arenas.ts';
import { compileLevel } from './levels/index.ts';
import { createWorld, stepWorld } from './sim/index.ts';
import { NO_INPUT, type ShipInput, type World } from './types.ts';

/** Runs the bot in `seat` against a ship that does nothing, until `done`. */
function run(map: string, seat: number, seconds: number, done: (world: World) => boolean) {
  const world = createWorld(compileLevel(findArena(map)!), 1234, 2);
  const bot = createBot(seat);
  const losses: string[] = [];
  let tick = 0;
  for (; tick < seconds * 60 && !done(world); tick++) {
    const inputs: ShipInput[] = [NO_INPUT, NO_INPUT];
    inputs[seat] = bot(world);
    stepWorld(world, inputs);
    for (const e of world.events) {
      if (e.type === 'shipLost' && e.player === seat) losses.push(e.cause.by);
    }
  }
  return { world, losses, time: tick / 60 };
}

describe.each(['the-bowl-duel', 'dust-up'])('the bot on %s', (map) => {
  it.each([0, 1])('finds and shoots a ship that sits, from seat %i', (seat) => {
    const { world, time } = run(map, seat, 60, (w) => w.scores[seat]! > 0);
    expect(world.scores[seat]).toBe(1);
    expect(time).toBeLessThan(40);
  });

  it.each([0, 1])('flies a minute alone without harm, from seat %i', (seat) => {
    // The other ship is out of the game.
    const gone = (w: World) => {
      Object.assign(w.ships[1 - seat]!, { alive: false, lives: 0 });
      w.status = 'playing';
      return false;
    };
    const { world, losses } = run(map, seat, 60, gone);
    expect(losses).toEqual([]);
    expect(world.ships[seat]!.shield).toBe(100);
  });
});
