/** The ship digging its own way through dirt. The numbers are `PLOUGH` in the config. */
import { CRASH, IMPACT, PLOUGH, SHIP } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { deepestContact, type Contact } from './collide.ts';
import { digCircle, isHard } from './terrain.ts';

/** Reaches every cell the ship's circle overlaps, so that where it has dug it is free. */
const CUT = SHIP.radius + 0.75;

/**
 * Whether a ship moving to (x, y), where it meets the ground as `contact` says, digs into it
 * instead of bouncing. Landing is ruled out by the caller.
 */
export function ploughs(world: World, ship: Ship, x: number, y: number, contact: Contact): boolean {
  const into = -(Math.sin(ship.angle) * contact.nx - Math.cos(ship.angle) * contact.ny);
  if (ship.biting > 0) {
    // Its own cut is all round it now, so the nearest wall says little: go by the speed.
    const fast = Math.hypot(ship.vx, ship.vy) >= IMPACT.safeSpeed;
    if (!fast && !(ship.thrusting && into > 0)) return false;
  } else {
    const vn = -(ship.vx * contact.nx + ship.vy * contact.ny);
    if (vn <= 0) return false;
    if (vn < CRASH.minSpeed && !(ship.thrusting && into > PLOUGH.push)) return false;
  }
  // Any rock or metal in the way, and it is a bounce like any other.
  return !deepestContact(world.level.terrain, x, y, SHIP.radius, isHard);
}

/**
 * Cuts the ship's way at (x, y) and slows it. Adds the cells removed to `dug`, and returns the
 * shield that this costs: a crash is paid for at once, as against rock, and covers the digging
 * it does; past that the ship pays for each bite.
 */
export function plough(
  world: World,
  ship: Ship,
  x: number,
  y: number,
  vn: number,
  dug: number[],
): number {
  const crash =
    ship.biting === 0 && vn >= CRASH.minSpeed ? (vn - IMPACT.safeSpeed) * IMPACT.damagePerSpeed : 0;
  if (ship.biting === 0) ship.prepaid = 0;
  ship.prepaid += crash;
  ship.biting = PLOUGH.bite;

  const before = dug.length;
  digCircle(world.level.terrain, x, y, CUT, dug);
  // In px of a tunnel as wide as the cut.
  const length = (dug.length - before) / (2 * CUT);
  const speed = Math.hypot(ship.vx, ship.vy);
  const keep = speed > 0 ? Math.max(0, 1 - (PLOUGH.drag * length) / speed) : 0;
  ship.vx *= keep;
  ship.vy *= keep;

  const bite = PLOUGH.cost * length;
  const owed = Math.max(0, bite - ship.prepaid);
  ship.prepaid = Math.max(0, ship.prepaid - bite);
  return crash + owed;
}
