import { DT, SHIP, TURRET } from '../config.ts';
import type { Ship, Terrain, Turret, World } from '../types.ts';
import { throwFragments } from './fragments.ts';
import { approach, atan2, clamp, cos, hypot, sin, wrapAngle } from './math.ts';
import { isSolid, raycast } from './terrain.ts';

/** Delay before the first shot at a ship that has just come into view. */
export const ACQUIRE_DELAY = 0.7;
const AIM_RATE = 2.5;
/** How far the barrel can swing from straight out of the wall. */
const AIM_LIMIT = 1.45;
const FIRE_TOLERANCE = 0.15;
/** Fraction of the full lead: less than 1 so a moving ship can dodge. */
const LEAD = 0.5;
/**
 * A ship up to this fast is judged well. Over that the turret reacts too late: it aims as if the
 * ship were LAG seconds further back for every px/s over, so it shoots behind.
 */
const KEEN_SPEED = 40;
const LAG = 0.0025;
const MUZZLE = TURRET.radius + 1;

function canSee(terrain: Terrain, turret: Turret, ship: Ship): number | null {
  const dx = ship.x - turret.x;
  const dy = ship.y - turret.y;
  const dist = hypot(dx, dy);
  if (dist > TURRET.range || dist === 0) return null;
  if (dx * sin(turret.angle) - dy * cos(turret.angle) <= 0) return null;
  const mx = turret.x + (dx / dist) * MUZZLE;
  const my = turret.y + (dy / dist) * MUZZLE;
  if (dist > MUZZLE && raycast(terrain, mx, my, ship.x, ship.y) !== null) return null;
  return dist;
}

/** The nearest ship it can see, level distances taking turns. */
function acquire(world: World, turret: Turret): { target: Ship; dist: number } | null {
  if (world.status !== 'playing') return null;
  let best = Infinity;
  let nearest: Ship[] = [];
  for (const ship of world.ships) {
    if (!ship.alive || ship.landedOn !== null || ship.grace > 0) continue;
    const dist = canSee(world.level.terrain, turret, ship);
    if (dist === null || dist > best) continue;
    if (dist < best) nearest = [];
    best = dist;
    nearest.push(ship);
  }
  const target = nearest[world.tick % nearest.length];
  return target ? { target, dist: best } : null;
}

export function stepTurrets(world: World): void {
  for (const turret of world.turrets) {
    const seen = acquire(world, turret);
    if (!seen) {
      turret.cooldown = Math.max(turret.cooldown - DT, ACQUIRE_DELAY);
      continue;
    }
    const { target } = seen;
    const lag = Math.max(0, hypot(target.vx, target.vy) - KEEN_SPEED) * LAG;
    // Held back so that the point aimed at never passes behind the turret.
    const lead = Math.max(
      (seen.dist / TURRET.speed) * LEAD - lag,
      -seen.dist / (2 * SHIP.maxSpeed),
    );
    const tx = target.x + target.vx * lead - turret.x;
    const ty = target.y + target.vy * lead - turret.y;
    const off = wrapAngle(atan2(tx, -ty) - turret.angle);
    const wanted = turret.angle + clamp(off, -AIM_LIMIT, AIM_LIMIT);
    turret.aim = approach(turret.aim, wanted, AIM_RATE * DT);
    turret.cooldown = Math.max(0, turret.cooldown - DT);
    if (turret.cooldown > 0 || Math.abs(turret.aim - wanted) > FIRE_TOLERANCE) continue;

    const ax = sin(turret.aim);
    const ay = -cos(turret.aim);
    const x = turret.x + ax * MUZZLE;
    const y = turret.y + ay * MUZZLE;
    if (isSolid(world.level.terrain, x, y)) continue;
    turret.cooldown = TURRET.cooldown;
    world.shots.push({
      kind: 'turret',
      owner: -1,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: ax * TURRET.speed,
      vy: ay * TURRET.speed,
      life: TURRET.life,
    });
    world.events.push({ type: 'shot', kind: 'turret', owner: -1, x, y });
  }
}

/** Is there anything left behind the turret to hold it? */
function hasMount(terrain: Terrain, turret: Turret): boolean {
  const ax = sin(turret.angle);
  const ay = -cos(turret.angle);
  for (let back = 0; back <= SHIP.radius + 5; back++) {
    for (let side = -TURRET.radius / 2; side <= TURRET.radius / 2; side++) {
      if (isSolid(terrain, turret.x - ax * back - ay * side, turret.y - ay * back + ax * side)) {
        return true;
      }
    }
  }
  return false;
}

export function removeTurrets(world: World, dead: (turret: Turret) => boolean): void {
  world.turrets = world.turrets.filter((turret) => {
    if (!dead(turret)) return true;
    world.events.push({ type: 'turretLost', x: turret.x, y: turret.y });
    throwFragments(world, 'turret', turret.x, turret.y);
    return false;
  });
}

/** Call after digging: turrets whose ground is gone fall. */
export function dropUnmountedTurrets(world: World): void {
  removeTurrets(world, (turret) => !hasMount(world.level.terrain, turret));
}
