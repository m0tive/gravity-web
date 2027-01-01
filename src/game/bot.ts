/**
 * A very simple opponent, for trying out a match alone: it flies about without crashing,
 * looks for the nearest enemy and shoots in short bursts. Pure: its luck comes from the world.
 */
import { clearLine, planRoute, reach, watched, type Route } from './botRoute.ts';
import { GUN, IMPACT, LANDING, SHIP } from './config.ts';
import { generator } from './sim/bits.ts';
import { startOf } from './sim/spawn.ts';
import { NO_INPUT, type Point, type Ship, type ShipInput, type World } from './types.ts';

/** How good it is. Times in ticks, distances in pixels, angles in radians. */
const BOT = {
  /** Flying speed. */
  speed: 45,
  /** It shoots from this close. */
  range: 180,
  /** While it sees the enemy it flies from spot to spot near it, this fast, a new one this often. */
  circle: 32,
  dwell: 150,
  /** How far off it stays when there is no spot to go to. */
  keep: 110,
  /** Before the first burst at somebody just seen, and between bursts. */
  react: 80,
  pause: 175,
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
  /** Makes for a pad below this much fuel (seconds) or shield, and stays until this much. */
  low: { fuel: 15, shield: 30 },
  full: { fuel: 35, shield: 90 },
};

const REPLAN = 60;
/**
 * The bot stops as if it could slow this hard (px/s/s), and lets itself meet things at `TOUCH`,
 * which is gentle enough to cost nothing.
 */
const BRAKE = 50;
const TOUCH = IMPACT.safeSpeed - 8;
/**
 * A gentle meeting with a speck leaves a ship sitting on it, too slow to break through, and a way
 * that looks open to the route may not be to the ship. One that has wanted to move and not got
 * `STUCK_WITHIN` px in `STUCK` ticks hops up and on: high enough to come down fast enough to cut
 * through.
 */
const STUCK = 90;
const STUCK_WITHIN = 12;
const HOP = 45;
/** How close it cares to come, beside, above and below (where gravity is taking it). */
const MARGIN = { side: 3, up: 3, down: 8 };

/** Where to rest on the nearest of its own side's pads, or a neutral one. Any pad would serve it. */
function nearestPad(world: World, ship: Ship): Point {
  let best = startOf(world.level, ship.team);
  let least = Infinity;
  for (const pad of world.level.pads) {
    if (pad.owner !== null && pad.owner !== ship.team) continue;
    const at = { x: pad.x + pad.width / 2, y: pad.y - SHIP.radius };
    const d = Math.hypot(at.x - ship.x, at.y - ship.y);
    if (d < least) [best, least] = [at, d];
  }
  return best;
}

/** Whether the way from a to b leaves `by` px between it and p, unless a is that near already. */
function passes(a: Point, b: Point, p: Point, by: number): boolean {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)));
  return t === 0 || Math.hypot(a.x + x * t - p.x, a.y + y * t - p.y) >= by;
}

/** How far the ship could move towards (dx, dy) before meeting something that would matter. */
function space(world: World, ship: Ship, dx: number, dy: number): number {
  const far = 100;
  let least = far;
  for (const side of [-5, 0, 5]) {
    const x = ship.x - dy * side;
    const y = ship.y + dx * side;
    const d = reach(world.level.terrain, x, y, x + dx * far, y + dy * far);
    if (d !== null) least = Math.min(least, d);
  }
  return least - SHIP.radius;
}

/** The fastest to go towards something `room` away; negative, to back off, if already too near. */
const safeSpeed = (room: number, margin: number): number =>
  room < margin ? (room - margin) * 4 : Math.sqrt(2 * BRAKE * (room - margin));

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
  /** The pad it has made up its mind to go to, while `home`. */
  let haven: Point | null = null;
  let route: Route | null = null;
  let planned = 0;
  let goingHome = false;
  /** Where, from the enemy, it makes for: overhead, or elsewhere if that shows nothing. */
  let from = { x: 0, y: -50 };
  let unseen = 0;
  let still = 0;
  let anchor: Point = { x: 0, y: 0 };
  let hop = 0;
  /** Where, from the enemy it sees, it makes for. */
  let spot: Point | null = null;
  /** Ticks since it last looked for one. */
  let age = Infinity;

  /**
   * A spot near the foe with sight of it and a clear way there, mostly on the side the ship is on
   * (so that mirrored caves play alike). Well above a sitting ship, to fall while firing.
   */
  function pickSpot(world: World, ship: Ship, foe: Ship): Point | null {
    const terrain = world.level.terrain;
    const near = ship.x < foe.x ? -1 : 1;
    for (let tries = 0; tries < 16; tries++) {
      const side = random!() < 0.65 ? near : -near;
      const x = side * (45 + random!() * (foe.landed ? 40 : 80));
      const y = foe.landed ? -65 - random!() * 30 : 20 - random!() * 100;
      const at = { x: foe.x + x, y: foe.y + y };
      const good =
        !watched(terrain, world.turrets, at) &&
        clearLine(terrain, foe, at, 6) &&
        clearLine(terrain, ship, at, SHIP.radius) &&
        passes(ship, at, foe, 30);
      if (good) return { x, y };
    }
    return null;
  }

  function follow(world: World, ship: Ship, goal: Point): Point {
    if (!route || goingHome !== home || Math.abs(world.tick - planned) >= REPLAN) {
      route = planRoute(world.level.terrain, goal, world.turrets);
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
      spot = null;
      age = Infinity;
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
    // About to hit something hard enough to hurt: stop first, whatever it wanted.
    const braking =
      speed > TOUCH &&
      space(world, ship, ship.vx / speed, ship.vy / speed) <
        speed * 0.25 + (speed * speed - TOUCH * TOUCH) / (2 * BRAKE);

    // Room for the shots as well as for the eye.
    const seen = !!foe && distance(foe) < BOT.range && clearLine(terrain, ship, foe, 4);
    unseen = seen || home ? 0 : unseen + passed;
    if (unseen > BOT.search) {
      const side = foe && ship.x > foe.x ? -1 : 1;
      from = { x: side * (random() - 0.5) * 220, y: -20 - random() * 100 };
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
      // Left or right of the mark as seen from the enemy, so that mirrored fights go alike.
      const off = (random() * 2 - 1) * (BOT.error + BOT.movingError * moving);
      error = ship.x < foe.x ? off : -off;
    }
    if (burst > 0) {
      patience -= passed;
      if (!seen || danger || patience <= 0) {
        burst = 0;
        wait = BOT.pause;
        age = Infinity;
      } else {
        const t = distance(foe) / GUN.speed;
        const x = foe.x - ship.x + (foe.vx * BOT.lead - ship.vx) * t;
        const y = foe.y - ship.y + (foe.vy * BOT.lead - ship.vy) * t;
        const heading = Math.atan2(x, -y) + error;
        const lined = Math.abs(angleTo(ship.angle, heading)) < 0.12;
        if (lined) burst -= passed;
        if (burst <= 0) {
          wait = BOT.pause;
          age = Infinity;
        }
        // Thrust only while it holds the ship up rather than throws it about.
        const thrust = ship.vy > 0 && Math.cos(ship.angle) > 0.5;
        return { ...NO_INPUT, heading, thrust, fire: lined };
      }
    }

    // Where to fly.
    let vx: number;
    let vy: number;
    haven = home ? (haven ?? nearestPad(world, ship)) : null;
    const base = haven ?? startOf(world.level, ship.team);
    const above = { x: base.x, y: base.y - 40 };
    // Only with nothing between: the pad may have a roof, and the roof is not the pad.
    const over = Math.abs(ship.x - base.x) < 20 && ship.y < base.y + 2;
    const landing = home && over && clearLine(terrain, ship, base);
    if (landing) {
      vx = (base.x - ship.x) * 1.5;
      vy = Math.abs(ship.x - base.x) < 14 && Math.abs(ship.vx) < 20 ? 25 : 0;
    } else if (seen && !home) {
      age += passed;
      let at = spot && { x: foe.x + spot.x, y: foe.y + spot.y };
      // A new one now and then, on getting there, or if the way is lost or a gun can see it.
      const lost = (p: Point) =>
        distance(p) < 20 || !clearLine(terrain, ship, p) || watched(terrain, world.turrets, p);
      if (age > BOT.dwell || (at && lost(at))) {
        spot = pickSpot(world, ship, foe);
        age = spot ? 0 : BOT.dwell - 20;
        at = spot && { x: foe.x + spot.x, y: foe.y + spot.y };
      }
      if (at) {
        const d = distance(at) || 1;
        vx = ((at.x - ship.x) / d) * BOT.circle;
        vy = ((at.y - ship.y) / d) * BOT.circle;
      } else {
        const d = distance(foe) || 1;
        const closing = Math.max(-30, Math.min(30, (d - BOT.keep) * 0.6));
        vx = ((foe.x - ship.x) / d) * closing;
        vy = ((foe.y - ship.y) / d) * closing;
        // In sight of a gun it does not hang about: round the enemy instead.
        if (watched(terrain, world.turrets, ship)) {
          const way = ship.x < foe.x ? 1 : -1;
          vx += way * ((foe.y - ship.y) / d) * BOT.circle;
          vy -= way * ((foe.x - ship.x) / d) * BOT.circle;
        }
      }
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

    if (Math.hypot(vx, vy) > 10 && !landing && distance(anchor) < STUCK_WITHIN) still += passed;
    else [still, anchor] = [0, { x: ship.x, y: ship.y }];
    hop = Math.max(0, hop - passed);
    if (still > STUCK) [hop, still] = [HOP, 0];
    if (hop > 0) {
      // To the side with more room; with the same both sides, towards where it wanted to go.
      vx = 30 * (Math.sign(room.right - room.left) || Math.sign(vx));
      vy = -45;
    }

    vx = between(vx, safeSpeed(room.left, MARGIN.side), safeSpeed(room.right, MARGIN.side));
    const floor = landing ? 25 : safeSpeed(room.down, MARGIN.down);
    vy = between(vy, safeSpeed(room.up, MARGIN.up), floor);
    if (braking && !landing) {
      vx *= 0.2;
      vy = Math.min(vy, 0) - (ship.vy > 0 ? 10 : 0);
    }
    // Upright enough to land on its legs.
    const tilt = landing && base.y - ship.y < 40 ? LANDING.maxAngle - 0.04 : 1.4;
    return steer(world, ship, vx, vy, tilt);
  };
}
