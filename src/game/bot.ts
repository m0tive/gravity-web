/**
 * A very simple opponent, for trying out a match alone: it flies about without hitting things,
 * looks for the nearest enemy and shoots in short bursts. Pure: its luck comes from the world.
 */
import { clearLine, planRoute, type Route } from './botRoute.ts';
import { GUN, SHIP } from './config.ts';
import { generator } from './sim/bits.ts';
import { raycast } from './sim/terrain.ts';
import { startOf } from './sim/spawn.ts';
import { NO_INPUT, type Point, type Ship, type ShipInput, type World } from './types.ts';

/** How good it is. Times in ticks, distances in pixels, angles in radians. */
const BOT = {
  /** Flying speed. */
  speed: 45,
  /** It shoots from this close, and likes to stay about this far off. */
  range: 180,
  keep: 110,
  /** Before the first burst at somebody just seen, and between bursts. */
  react: 80,
  pause: 120,
  /** Ticks of firing in a burst, and at a ship that sits (its pad mends it meanwhile). */
  burst: 30,
  longBurst: 170,
  /** Aiming error at a ship that is still, and how much more at one that is moving fast. */
  error: 0.13,
  movingError: 0.4,
  /** Share of the target's speed it allows for. */
  lead: 0.3,
  /** Ticks without a sight of the enemy before it tries from somewhere else. */
  search: 240,
  /** Goes home below this much fuel (seconds) or shield, and stays until this much. */
  low: { fuel: 15, shield: 30 },
  full: { fuel: 35, shield: 90 },
};

const REPLAN = 60;

/** How far the ship could move towards (dx, dy) before touching something. */
function space(world: World, ship: Ship, dx: number, dy: number): number {
  const far = 100;
  let least = far;
  for (const side of [-5, 0, 5]) {
    const x = ship.x - dy * side;
    const y = ship.y + dx * side;
    const t = raycast(world.level.terrain, x, y, x + dx * far, y + dy * far);
    if (t !== null) least = Math.min(least, t * far);
  }
  return least - SHIP.radius;
}

/** The fastest to go towards something `room` away; negative, to back off, if already too near. */
const safeSpeed = (room: number, margin: number): number =>
  room < margin ? (room - margin) * 4 : Math.sqrt(60 * (room - margin));

/** Holds the wanted speed within what the walls either side allow. */
function between(wanted: number, back: number, ahead: number): number {
  if (-back > ahead) return (ahead - back) / 2;
  return Math.min(ahead, Math.max(-back, wanted));
}

const angleTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** Buttons that bring the ship towards the speed (vx, vy). */
function steer(world: World, ship: Ship, vx: number, vy: number, tilt = Math.PI): ShipInput {
  const x = 3 * (vx - ship.vx) + SHIP.drag * ship.vx;
  // Never points down: gravity does the sinking.
  const y = Math.min(-20, 3 * (vy - ship.vy) + SHIP.drag * ship.vy - world.level.gravity);
  const heading = Math.max(-tilt, Math.min(tilt, Math.atan2(x, -y)));
  const push = x * Math.sin(ship.angle) - y * Math.cos(ship.angle);
  return { ...NO_INPUT, heading, thrust: push > 50 };
}

export function createBot(seat: number): (world: World) => ShipInput {
  let random: (() => number) | null = null;
  let last = 0;
  let wait = BOT.react;
  let burst = 0;
  /** Ticks this burst may still take, aiming included. */
  let patience = 0;
  let error = 0;
  let home = false;
  let route: Route | null = null;
  let planned = 0;
  let goingHome = false;
  /** Where, from the enemy, it makes for: overhead, or elsewhere if that shows nothing. */
  let from = { x: 0, y: -50 };
  let unseen = 0;
  /** Where it fires at a sitting ship from, changed after each burst. */
  let perch = { x: 60, y: 75 };
  const newPerch = (): void => {
    perch = { x: 45 + random!() * 40, y: 65 + random!() * 30 };
  };

  function follow(world: World, ship: Ship, goal: Point): Point {
    if (!route || goingHome !== home || Math.abs(world.tick - planned) >= REPLAN) {
      route = planRoute(world.level.terrain, goal);
      planned = world.tick;
      goingHome = home;
    }
    return route.next(ship);
  }

  return (world) => {
    random ??= generator(world.rng ^ (seat + 1));
    const ship = world.ships[seat]!;
    const passed = Math.max(0, Math.min(10, world.tick - last));
    last = world.tick;
    if (!ship.alive) {
      home = false;
      burst = 0;
      wait = BOT.react;
      route = null;
      return NO_INPUT;
    }

    if (ship.fuel < BOT.low.fuel || ship.shield < BOT.low.shield) home = true;
    else if (ship.fuel > BOT.full.fuel && ship.shield > BOT.full.shield) home = false;
    if (ship.landed) {
      burst = 0;
      if (home && ship.landedOn !== null) return NO_INPUT;
      return { ...NO_INPUT, heading: 0, thrust: true };
    }

    const foes = world.ships.filter((s) => s.team !== ship.team && s.alive);
    const distance = (p: Point) => Math.hypot(p.x - ship.x, p.y - ship.y);
    const foe = foes.sort((a, b) => distance(a) - distance(b))[0];
    const terrain = world.level.terrain;

    const room = {
      left: space(world, ship, -1, 0),
      right: space(world, ship, 1, 0),
      up: space(world, ship, 0, -1),
      down: space(world, ship, 0, 1),
    };
    const speed = Math.hypot(ship.vx, ship.vy);
    // Something in the way of where it is drifting: stop first, whatever it wanted.
    const braking =
      speed > 15 &&
      space(world, ship, ship.vx / speed, ship.vy / speed) < speed * 0.35 + (speed * speed) / 90;

    // Room for the shots as well as for the eye.
    const seen = !!foe && distance(foe) < BOT.range && clearLine(terrain, ship, foe, 4);
    unseen = seen || home ? 0 : unseen + passed;
    if (unseen > BOT.search) {
      from = { x: (random() - 0.5) * 220, y: -20 - random() * 100 };
      unseen = 0;
      route = null;
    }
    const danger = braking || room.down < 14 + Math.max(0, ship.vy) * 0.8;

    // Shooting. The nose has to point at the target, so flying waits meanwhile.
    if (!seen) wait = Math.max(wait, BOT.react);
    else if (burst <= 0) wait -= passed;
    // A long burst is fired falling, so it waits for height to fall through.
    const ready = !foe?.landed || (ship.vy < 0 && (room.down > 45 || room.up < 14));
    if (burst <= 0 && wait <= 0 && seen && foe.grace <= 0 && !home && !danger && ready) {
      burst = foe.landed ? BOT.longBurst : BOT.burst;
      patience = burst + 60;
      const moving = Math.min(1, Math.hypot(foe.vx, foe.vy) / 60);
      error = (random() * 2 - 1) * (BOT.error + BOT.movingError * moving);
    }
    if (burst > 0) {
      patience -= passed;
      if (!seen || danger || patience <= 0) {
        burst = 0;
        wait = BOT.pause;
        newPerch();
      } else {
        const t = distance(foe) / GUN.speed;
        const x = foe.x - ship.x + (foe.vx * BOT.lead - ship.vx) * t;
        const y = foe.y - ship.y + (foe.vy * BOT.lead - ship.vy) * t;
        const heading = Math.atan2(x, -y) + error;
        const lined = Math.abs(angleTo(ship.angle, heading)) < 0.12;
        if (lined) burst -= passed;
        if (burst <= 0) {
          wait = BOT.pause;
          newPerch();
        }
        // Thrust only while it holds the ship up rather than throws it about.
        const thrust = ship.vy > 0 && Math.cos(ship.angle) > 0.5;
        return { ...NO_INPUT, heading, thrust, fire: lined };
      }
    }

    // Where to fly.
    let vx: number;
    let vy: number;
    const base = startOf(world.level, ship.team);
    const above = { x: base.x, y: base.y - 40 };
    // Only with nothing between: the pad may have a roof, and the roof is not the pad.
    const over = Math.abs(ship.x - base.x) < 20 && ship.y < base.y + 2;
    const landing = home && over && clearLine(terrain, ship, base);
    if (landing) {
      vx = (base.x - ship.x) * 1.5;
      vy = Math.abs(ship.x - base.x) < 14 && Math.abs(ship.vx) < 20 ? 25 : 0;
    } else if (seen && !home && foe.landed) {
      // Well above a sitting ship, to have somewhere to fall while firing.
      const side = ship.x < foe.x ? -1 : 1;
      vx = Math.max(-40, Math.min(40, foe.x + side * perch.x - ship.x));
      vy = Math.max(-40, Math.min(40, foe.y - perch.y - ship.y));
    } else if (seen && !home) {
      const d = distance(foe) || 1;
      const closing = Math.max(-30, Math.min(30, (d - BOT.keep) * 0.6));
      vx = ((foe.x - ship.x) / d) * closing;
      vy = ((foe.y - ship.y) / d) * closing;
      // Best from a little above.
      if (ship.y > foe.y - 40) vy -= 20;
    } else {
      // With nobody to chase, over to the other side's pad.
      const other = startOf(world.level, 1 - ship.team);
      const goal = home
        ? above
        : foe
          ? { x: foe.x + from.x, y: foe.y + from.y }
          : { x: other.x, y: other.y - 80 };
      const to = follow(world, ship, goal);
      const d = distance(to) || 1;
      const pace = Math.min(BOT.speed, to === goal ? d : BOT.speed);
      vx = ((to.x - ship.x) / d) * pace;
      vy = ((to.y - ship.y) / d) * pace;
    }

    vx = between(vx, safeSpeed(room.left, 10), safeSpeed(room.right, 10));
    vy = between(vy, safeSpeed(room.up, 8), landing ? 25 : safeSpeed(room.down, 14));
    if (braking && !landing) {
      vx *= 0.2;
      vy = Math.min(vy, 0) - (ship.vy > 0 ? 10 : 0);
    }
    // Upright enough to land on its legs.
    const tilt = landing && base.y - ship.y < 40 ? 0.3 : 1.4;
    return steer(world, ship, vx, vy, tilt);
  };
}
