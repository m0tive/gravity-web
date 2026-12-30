/**
 * The ship digging into dirt. One law: a gentle meeting stops it and is free; anything harder, or
 * pushed by the engine, cuts its outline in, and shield and speed go by the cells cut. The numbers
 * are `PLOUGH` in the config.
 */
import { IMPACT, LANDING, PLOUGH } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { cos, hypot, sin } from './math.ts';
import { cutPrint } from './print.ts';

/** How wide a tunnel the ship cuts nose first: what one px of it costs is what `PLOUGH` says. */
const WIDTH = 13;

/** Whether the engine drives the ship along the unit vector (dx, dy), into what is there. */
function pushes(ship: Ship, dx: number, dy: number): boolean {
  // The engine pushes against the way the ship faces.
  return ship.thrusting && sin(ship.angle) * dx - cos(ship.angle) * dy > PLOUGH.push;
}

/**
 * Whether dirt met at `speed` into it, along the unit vector (dx, dy), is cut into. On its legs a
 * ship takes what it can land at.
 */
export function embeds(ship: Ship, speed: number, dx: number, dy: number, legs: boolean): boolean {
  if (legs ? speed > LANDING.maxSpeed : speed >= IMPACT.safeSpeed) return true;
  return pushes(ship, dx, dy);
}

/**
 * Notes the way into the surface about to be cut. Unpowered, the dirt takes only speed into it, so
 * that a ship glancing off a wall slides on; under power it takes all of it.
 */
export function face(ship: Ship, dx: number, dy: number): void {
  const driven = pushes(ship, dx, dy);
  ship.wallX = driven ? 0 : dx;
  ship.wallY = driven ? 0 : dy;
}

/**
 * Cuts the ship's way at (x, y) and slows it. Adds the cells removed to `dug`, and returns the
 * shield that this costs.
 */
export function plough(world: World, ship: Ship, x: number, y: number, dug: number[]): number {
  ship.carved = true;
  const before = dug.length;
  cutPrint(world.level.terrain, ship, x, y, dug);
  // In px of a tunnel cut nose first.
  const length = (dug.length - before) / WIDTH;
  const drag = PLOUGH.drag * length;
  const into = ship.vx * ship.wallX + ship.vy * ship.wallY;
  if (into > 0) {
    const taken = Math.min(into, drag);
    ship.vx -= ship.wallX * taken;
    ship.vy -= ship.wallY * taken;
  } else {
    const speed = hypot(ship.vx, ship.vy);
    const keep = speed > 0 ? Math.max(0, 1 - drag / speed) : 0;
    ship.vx *= keep;
    ship.vy *= keep;
  }
  return PLOUGH.cost * length;
}
