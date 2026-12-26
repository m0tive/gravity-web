import { BOMB, DT, GUN, SHIP, TURRET } from '../config.ts';
import type { Ship, Shot, ShotKind, World } from '../types.ts';
import { damageShip } from './damage.ts';
import { digCircle, raycast } from './terrain.ts';
import { dropUnmountedTurrets, removeTurrets } from './turrets.ts';

const STATS = { bullet: GUN, bomb: BOMB, turret: TURRET } as const;

/** A bomb cannot touch its owner this soon after the drop. */
const BOMB_ARMING = 0.3;

/** Where along the segment it first comes within r of the centre, or null. */
function hitCircle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  r: number,
): number | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - cx;
  const fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  const b = fx * dx + fy * dy;
  const disc = b * b - a * c;
  if (a === 0 || b >= 0 || disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= 1 ? t : null;
}

function shipCanBeHit(shot: Shot, ship: Ship): boolean {
  if (!ship.alive || ship.grace > 0) return false;
  if (ship.player !== shot.owner) return true;
  return shot.kind === 'bomb' && shot.life <= BOMB.life - BOMB_ARMING;
}

function hurtShip(world: World, ship: Ship, amount: number): void {
  const { player, x, y } = ship;
  if (!ship.alive || ship.grace > 0 || world.status !== 'playing' || amount <= 0) return;
  world.events.push({ type: 'shipHit', player, x, y });
  damageShip(world, ship, amount);
}

/** The shot ends at (x, y), having touched a ship, a turret (by index) or neither. */
function detonate(
  world: World,
  shot: Shot,
  x: number,
  y: number,
  ship: Ship | null,
  turret: number,
): void {
  const { damage, crater } = STATS[shot.kind];
  const playing = world.status === 'playing';
  let dug = false;
  if (shot.kind === 'bomb') {
    dug = digCircle(world.level.terrain, x, y, crater);
    for (const s of world.ships) {
      const falloff = 1 - Math.hypot(s.x - x, s.y - y) / (crater + SHIP.radius);
      hurtShip(world, s, damage * falloff);
    }
    if (playing) {
      for (const t of world.turrets) {
        const falloff = 1 - Math.hypot(t.x - x, t.y - y) / (crater + TURRET.radius);
        if (falloff > 0) t.hp -= damage * falloff;
      }
    }
  } else if (ship) {
    hurtShip(world, ship, damage);
  } else if (turret >= 0) {
    const t = world.turrets[turret];
    if (t && playing) t.hp -= damage;
  } else {
    dug = digCircle(world.level.terrain, x, y, crater);
  }
  world.events.push({ type: 'impact', kind: shot.kind, x, y, dug });
  removeTurrets(world, (t) => t.hp <= 0);
  if (dug) dropUnmountedTurrets(world);
}

/** Moves a shot to (x1, y1), stopping at the first thing in the way. True if it ended. */
export function sweepShot(world: World, shot: Shot, x1: number, y1: number): boolean {
  const { x: x0, y: y0 } = shot;
  let t = raycast(world.level.terrain, x0, y0, x1, y1);
  let ship: Ship | null = null;
  let turret = -1;
  for (const s of world.ships) {
    if (!shipCanBeHit(shot, s)) continue;
    const hit = hitCircle(x0, y0, x1, y1, s.x, s.y, SHIP.radius);
    if (hit !== null && (t === null || hit <= t)) {
      t = hit;
      ship = s;
    }
  }
  if (shot.owner >= 0) {
    world.turrets.forEach((target, i) => {
      const hit = hitCircle(x0, y0, x1, y1, target.x, target.y, TURRET.radius);
      if (hit !== null && (t === null || hit <= t)) {
        t = hit;
        ship = null;
        turret = i;
      }
    });
  }
  if (t === null) {
    shot.x = x1;
    shot.y = y1;
    return false;
  }
  shot.x = x0 + (x1 - x0) * t;
  shot.y = y0 + (y1 - y0) * t;
  detonate(world, shot, shot.x, shot.y, ship, turret);
  return true;
}

export function stepShots(world: World): void {
  const gravity = world.level.gravity;
  world.shots = world.shots.filter((shot) => {
    shot.life -= DT;
    if (shot.kind === 'bomb') shot.vy += gravity * DT;
    if (sweepShot(world, shot, shot.x + shot.vx * DT, shot.y + shot.vy * DT)) return false;
    if (shot.life > 0) return true;
    if (shot.kind === 'bomb') detonate(world, shot, shot.x, shot.y, null, -1);
    else world.events.push({ type: 'impact', kind: shot.kind, x: shot.x, y: shot.y, dug: false });
    return false;
  });
}

/** Fires from the ship: bullets out of the nose, bombs out of the tail. */
export function launch(world: World, ship: Ship, kind: Exclude<ShotKind, 'turret'>): void {
  const side = kind === 'bomb' ? -1 : 1;
  const sin = Math.sin(ship.angle) * side;
  const cos = Math.cos(ship.angle) * side;
  const { speed, life } = STATS[kind];
  const x = ship.x + sin * (SHIP.radius + 1);
  const y = ship.y - cos * (SHIP.radius + 1);
  const shot: Shot = {
    kind,
    owner: ship.player,
    x: ship.x,
    y: ship.y,
    prevX: x,
    prevY: y,
    vx: ship.vx + sin * speed,
    vy: ship.vy - cos * speed,
    life,
  };
  world.events.push({ type: 'shot', kind, x, y });
  // The muzzle may already be beyond a thin wall, so sweep out to it first.
  if (!sweepShot(world, shot, x, y)) world.shots.push(shot);
}
