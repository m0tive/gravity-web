import { describe, expect, it } from 'vitest';
import { createBot } from './bot.ts';
import { findArena } from './levels/arenas.ts';
import { compileLevel } from './levels/index.ts';
import { createWorld, stepWorld } from './sim/index.ts';
import { startOf } from './sim/spawn.ts';
import { NO_INPUT, type Ship, type ShipInput, type World } from './types.ts';

type Pilot = (ship: Ship, padY: number) => ShipInput;
const sit: Pilot = () => NO_INPUT;
/** Hangs in the air above its pad. */
const hover: Pilot = (ship, padY) => ({
  ...NO_INPUT,
  heading: 0,
  thrust: ship.landed || (padY - 70 - ship.y) * 0.8 - ship.vy < -2,
});

/** Runs the bot in `seat` against another pilot, until `done`. */
function run(
  map: string,
  seat: number,
  seconds: number,
  done: (world: World) => boolean,
  other = sit,
) {
  const world = createWorld(compileLevel(findArena(map)!), 1234, 2);
  const bot = createBot(seat);
  const padY = startOf(world.level, 1 - seat).y;
  const losses: string[] = [];
  let tick = 0;
  for (; tick < seconds * 60 && !done(world); tick++) {
    const inputs: ShipInput[] = [NO_INPUT, NO_INPUT];
    inputs[seat] = bot(world);
    inputs[1 - seat] = other(world.ships[1 - seat]!, padY);
    stepWorld(world, inputs);
    for (const e of world.events) {
      if (e.type === 'shipLost' && e.player === seat) losses.push(e.cause.by);
    }
  }
  return { world, losses, time: tick / 60 };
}

describe.each(['the-bowl-duel', 'dust-up', 'snow-wall', 'eyrie'])('the bot on %s', (map) => {
  // On Snow Wall it cannot dig, so it has to climb all the way over the top and down again.
  const limit = map === 'snow-wall' ? 90 : 60;

  it.each([0, 1])('finds and hits a ship that sits, from seat %i', (seat) => {
    // Only hits: its pad may mend it faster than so poor a shot can sink it.
    const { world, time } = run(map, seat, limit, (w) => w.ships[1 - seat]!.shield < 100);
    expect(world.ships[1 - seat]!.shield).toBeLessThan(100);
    expect(time).toBeLessThan(limit);
  });

  it.each([0, 1])('shoots down a ship that hovers, from seat %i', (seat) => {
    const { world } = run(map, seat, limit, (w) => w.scores[seat]! > 0, hover);
    expect(world.scores[seat]).toBe(1);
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
