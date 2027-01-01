import { describe, expect, it } from 'vitest';
import { createBot } from './bot.ts';
import { planRoute, reach } from './botRoute.ts';
import { findArena } from './levels/arenas.ts';
import { compileLevel } from './levels/index.ts';
import { createWorld, stepWorld } from './sim/index.ts';
import { startOf } from './sim/spawn.ts';
import { box, fill, place } from './sim/testing.ts';
import { Material, NO_INPUT, type Level, type Ship, type ShipInput, type World } from './types.ts';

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

  /** The other ship is out of the game. */
  const alone = (seat: number) => (w: World) => {
    Object.assign(w.ships[1 - seat]!, { alive: false, lives: 0 });
    w.status = 'playing';
    return false;
  };

  it.each([0, 1])('flies a minute alone without a bump, from seat %i', (seat) => {
    // Without the guns: a hit from one says nothing about the flying.
    const quiet = (w: World) => {
      w.turrets = [];
      return alone(seat)(w);
    };
    const { world, losses } = run(map, seat, 60, quiet);
    expect(losses).toEqual([]);
    expect(world.ships[seat]!.shield).toBe(100);
  });

  it.each([0, 1])('gets past the guns alive, from seat %i', (seat) => {
    expect(run(map, seat, 60, alone(seat)).losses).toEqual([]);
  });
});

/** Open air with the bot's way leading right, to above the other pad, or left if `mirrored`. */
function crossing(build: (level: Level) => void, mirrored = false) {
  // A whole number of the route's cells wide, so that the mirror image reads alike.
  const flip = (x: number) => (mirrored ? 608 - x : x);
  const level = box(608, 300, {
    mode: 'duel',
    starts: [
      { x: flip(60), y: 150 },
      { x: flip(548), y: 230 },
    ],
  });
  build(level);
  if (mirrored) {
    const { cells } = level.terrain;
    for (let y = 0; y < 300; y++) cells.subarray(y * 608, (y + 1) * 608).reverse();
  }
  const world = createWorld(level, 1, 2);
  Object.assign(world.ships[1]!, { alive: false, lives: 0 });
  const ship = place(world, flip(60), 150);
  const bot = createBot(0);
  /** One tick; says how far the ship still is from where it is bound. */
  const step = () => {
    stepWorld(world, [bot(world), NO_INPUT]);
    world.status = 'playing';
    return Math.hypot(flip(548) - ship.x, 150 - ship.y);
  };
  return { world, ship, step };
}

/** A curtain of crumbs, too close together to pass between. */
const crumbs = (level: Level) => {
  for (let y = 4; y < 296; y += 12) fill(level, 298 + (y % 24 ? 3 : 0), y, 3, 3, Material.Dirt);
};

describe('the bot and what is in its way', () => {
  it('flies through crumbs without stopping', () => {
    const { world, ship, step } = crossing(crumbs);
    const before = world.level.terrain.cells.filter((c) => c === Material.Dirt).length;
    let slowest = Infinity;
    let left = Infinity;
    for (let t = 0; t < 15 * 60 && left > 40; t++) {
      left = step();
      if (ship.x > 200 && ship.x < 400) slowest = Math.min(slowest, Math.hypot(ship.vx, ship.vy));
    }
    expect(left).toBeLessThanOrEqual(40);
    expect(slowest).toBeGreaterThan(25);
    expect(world.level.terrain.cells.filter((c) => c === Material.Dirt).length).toBeLessThan(
      before,
    );
    expect(ship.shield).toBeGreaterThan(90);
  });

  it.each([Material.Rock, Material.Dirt])('stops short of a thick wall (%i)', (material) => {
    const { ship, step } = crossing((level) => fill(level, 300, 0, 16, 300, material));
    Object.assign(ship, { x: 200, vx: 80 });
    for (let t = 0; t < 8 * 60; t++) step();
    expect(ship.shield).toBe(100);
    expect(ship.x).toBeLessThan(300);
  });

  it('flies the same way in a mirror', () => {
    const build = (level: Level) => {
      crumbs(level);
      fill(level, 150, 120, 30, 180);
      fill(level, 400, 0, 30, 170);
    };
    const a = crossing(build);
    const b = crossing(build, true);
    for (let t = 0; t < 10 * 60; t++) {
      a.step();
      b.step();
      expect(Math.abs(608 - a.ship.x - b.ship.x)).toBeLessThan(2);
      expect(Math.abs(a.ship.y - b.ship.y)).toBeLessThan(2);
    }
    expect(a.ship.x).toBeGreaterThan(400);
  });

  it('circles an enemy the same way in a mirror, and keeps moving', () => {
    const fights = [false, true].map((mirrored) => {
      const { world, ship } = crossing((level) => fill(level, 250, 60, 60, 20), mirrored);
      const foe = world.ships[1]!;
      Object.assign(foe, { alive: true, lives: 1 });
      const x = mirrored ? 408 : 200;
      place(world, x, 150, 0, 0, 1);
      return { world, ship, foe, x, bot: createBot(0), trail: [] as { x: number; y: number }[] };
    });
    const [a, b] = fights as [(typeof fights)[0], (typeof fights)[0]];
    for (let t = 0; t < 20 * 60; t++) {
      for (const { world, ship, foe, x, bot, trail } of fights) {
        stepWorld(world, [bot(world), NO_INPUT]);
        // The enemy hangs where it is, and is not to be harmed.
        Object.assign(foe, { x, y: 150, vx: 0, vy: 0, shield: 100 });
        world.status = 'playing';
        trail.push({ x: ship.x, y: ship.y });
      }
      expect(Math.abs(608 - a.ship.x - b.ship.x)).toBeLessThan(2);
      expect(Math.abs(a.ship.y - b.ship.y)).toBeLessThan(2);
    }
    // Never a long while in one place.
    for (let t = 8 * 60; t < a.trail.length; t += 60) {
      const then = a.trail.slice(t - 8 * 60, t);
      const far = then.map((p) => Math.hypot(p.x - then[0]!.x, p.y - then[0]!.y));
      expect(Math.max(...far)).toBeGreaterThan(30);
    }
  });

  it('goes the longer way round a gun, and past it when there is no other', () => {
    // A block in the middle, the way below it the shorter, with a gun on the floor there.
    const gun = { x: 200, y: 292, angle: 0, hp: 40, cooldown: 1, aim: 0 };
    /** How high and how low the way goes, followed from one side to the other. */
    const span = (turrets: (typeof gun)[], top: number) => {
      const level = box(400, 300);
      fill(level, 150, top, 100, 190 - top);
      const goal = { x: 340, y: 150 };
      const route = planRoute(level.terrain, goal, turrets);
      let at = { x: 60, y: 150 };
      const ys = [at.y];
      for (let k = 0; k < 60 && Math.hypot(at.x - goal.x, at.y - goal.y) > 8; k++) {
        at = route.next(at);
        ys.push(at.y);
      }
      expect(at).toEqual(goal);
      return [Math.min(...ys), Math.max(...ys)] as const;
    };
    expect(span([], 80)[1]).toBeGreaterThan(190);
    expect(span([gun], 80)[1]).toBeLessThanOrEqual(150);
    expect(span([gun], 0)[1]).toBeGreaterThan(190);
  });

  it('sees past a crumb and not past a wall, from either side', () => {
    const level = box(200, 50);
    fill(level, 60, 0, 4, 50, Material.Dirt);
    fill(level, 140, 0, 16, 50, Material.Dirt);
    expect(reach(level.terrain, 20.5, 25, 100.5, 25)).toBeNull();
    expect(reach(level.terrain, 100.5, 25, 190.5, 25)).toBeCloseTo(39.5);
    expect(reach(level.terrain, 190.5, 25, 100.5, 25)).toBeCloseTo(34.5);
  });
});

describe('the bot when low', () => {
  it('rests on the nearest pad that serves it, a neutral one too', () => {
    const level = box(600, 300, {
      mode: 'duel',
      starts: [
        { x: 60, y: 243 },
        { x: 540, y: 243 },
      ],
      pads: [
        { x: 36, y: 250, width: 48, owner: 0 },
        { x: 376, y: 250, width: 48, owner: null },
        { x: 516, y: 250, width: 48, owner: 1 },
      ],
    });
    fill(level, 0, 250, 600, 50);
    const world = createWorld(level, 1, 2);
    Object.assign(world.ships[1]!, { alive: false, lives: 0 });
    const ship = place(world, 450, 150);
    ship.fuel = 10;
    const bot = createBot(0);
    for (let t = 0; t < 20 * 60 && !ship.landed; t++) {
      stepWorld(world, [bot(world), NO_INPUT]);
      world.status = 'playing';
    }
    expect(ship.landedOn).toBe(1);
    expect(ship.shield).toBe(100);
  });
});
