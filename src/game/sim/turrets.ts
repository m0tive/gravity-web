import { DT, SHIP, TURRET } from '../config.ts';
import type { Ship, Terrain, Turret, World } from '../types.ts';
import { throwFragments } from './fragments.ts';
import { approach, clamp, wrapAngle } from './math.ts';
import { isSolid, raycast } from './terrain.ts';

/** Delay before the first shot at a ship that has just come into view. */
export const ACQUIRE_DELAY = 0.7;
const AIM_RATE = 2.5;
/** How far the barrel can swing from straight out of the wall. */
const AIM_LIMIT = 1.45;
const FIRE_TOLERANCE = 0.15;
/** Fraction of the full lead: less than 1 so a moving ship can dodge. */
const LEAD = 0.5;
const MUZZLE = TURRET.radius + 1;

function canSee(terrain: Terrain, turret: Turret, ship: Ship): number | null {
  const dx = ship.x - turret.x;
  const dy = ship.y - turret.y;
  const dist = Math.hypot(dx, dy);
  if (dist > TURRET.range || dist === 0) return null;
  if (dx * Math.sin(turret.angle) - dy * Math.cos(turret.angle) <= 0) return null;
  const mx = turret.x + (dx / dist) * MUZZLE;
  const my = turret.y + (dy / dist) * MUZZLE;
  if (dist > MUZZLE && raycast(terrain, mx, my, ship.x, ship.y) !== null) return null;
  return dist;
}

export function stepTurrets(world: World): void {
  for (const turret of world.turrets) {
    let target: Ship | null = null;
    let best = Infinity;
    if (world.status === 'playing') {
      for (const ship of world.ships) {
        if (!ship.alive || ship.landedOn !== null || ship.grace > 0) continue;
        const dist = canSee(world.level.terrain, turret, ship);
        if (dist !== null && dist < best) {
          best = dist;
          target = ship;
        }
      }
    }
    if (!target) {
      turret.cooldown = Math.max(turret.cooldown - DT, ACQUIRE_DELAY);
      continue;
    }
    const lead = (best / TURRET.speed) * LEAD;
    const tx = target.x + target.vx * lead - turret.x;
    const ty = target.y + target.vy * lead - turret.y;
    const off = wrapAngle(Math.atan2(tx, -ty) - turret.angle);
    const wanted = turret.angle + clamp(off, -AIM_LIMIT, AIM_LIMIT);
    turret.aim = approach(turret.aim, wanted, AIM_RATE * DT);
    turret.cooldown = Math.max(0, turret.cooldown - DT);
    if (turret.cooldown > 0 || Math.abs(turret.aim - wanted) > FIRE_TOLERANCE) continue;

    const sin = Math.sin(turret.aim);
    const cos = Math.cos(turret.aim);
    const x = turret.x + sin * MUZZLE;
    const y = turret.y - cos * MUZZLE;
    if (isSolid(world.level.terrain, x, y)) continue;
    turret.cooldown = TURRET.cooldown;
    world.shots.push({
      kind: 'turret',
      owner: -1,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: sin * TURRET.speed,
      vy: -cos * TURRET.speed,
      life: TURRET.life,
    });
    world.events.push({ type: 'shot', kind: 'turret', owner: -1, x, y });
  }
}

/** Is there anything left behind the turret to hold it? */
function hasMount(terrain: Terrain, turret: Turret): boolean {
  const ax = Math.sin(turret.angle);
  const ay = -Math.cos(turret.angle);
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
