/**
 * The ship digging into dirt. One law: a gentle meeting stops it and is free; anything harder, or
 * pushed by the engine, cuts its outline in, and shield and speed go by the cells cut. The numbers
 * are `PLOUGH` in the config.
 */
import { IMPACT, LANDING, PLOUGH } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { cutPrint } from './print.ts';

/** How wide a tunnel the ship cuts nose first: what one px of it costs is what `PLOUGH` says. */
const WIDTH = 13;

/**
 * Whether dirt met at `speed` along the unit vector (dx, dy) is cut into. On its legs a ship takes
 * what it can land at.
 */
export function embeds(ship: Ship, speed: number, dx: number, dy: number, legs: boolean): boolean {
  if (legs ? speed > LANDING.maxSpeed : speed >= IMPACT.safeSpeed) return true;
  // The engine pushes against the way the ship faces.
  const push = Math.sin(ship.angle) * dx - Math.cos(ship.angle) * dy;
  return ship.thrusting && push > PLOUGH.push;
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
  const speed = Math.hypot(ship.vx, ship.vy);
  const keep = speed > 0 ? Math.max(0, 1 - (PLOUGH.drag * length) / speed) : 0;
  ship.vx *= keep;
  ship.vy *= keep;
  return PLOUGH.cost * length;
}
