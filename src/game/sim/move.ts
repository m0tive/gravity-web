import { CRASH, DT, IMPACT, LANDING, SHIP } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { deepestContact, isFree, pushOut } from './collide.ts';
import { stance } from './ground.ts';
import { hypot, wrapAngle } from './math.ts';

/** Longest distance moved between collision tests. */
const MAX_SUBSTEP = 1;
/** Impacts slower than this stop dead instead of bouncing. */
const BOUNCE_MIN = 12;
/** A knock at least this hard is worth a `bump` event. */
const BUMP_MIN = 25;
/** Speed kept along the surface after a bounce. */
const TANGENT_KEEP = 0.9;
/** An unpowered ship slower than this on ground that would hold it stays put. */
const REST_SPEED = 6;
/** How fast a ship lying on its side gets up, radians per second. */
const RIGHTING_RATE = 1.5;
/** Friction on ground that would hold the ship, fraction per second. */
const FRICTION = 2;
/** Sideways acceleration of a ship toppling off a ledge or sliding down a slope. */
const TIP_ACCEL = 60;
/** A touchdown may settle the ship at most this far up or down. */
const MAX_SETTLE = 4;

/** Upright over ground that could hold it: the legs take the hit, whatever its speed. */
function onLegs(world: World, ship: Ship, x: number, y: number): boolean {
  if (ship.vy < 0 || Math.abs(wrapAngle(ship.angle)) > LANDING.maxAngle) return false;
  return stance(world, ship.team, x, y).pose !== null;
}

function land(world: World, ship: Ship, pad: number | null): void {
  ship.landed = true;
  ship.landedOn = pad;
  world.events.push({ type: 'land', player: ship.player, pad });
}

/** Where the ship would settle if touching (x, y) now counts as a landing, else null. */
function touchdown(world: World, ship: Ship, x: number, y: number) {
  if (ship.vy < 0 || hypot(ship.vx, ship.vy) > LANDING.maxSpeed) return null;
  if (Math.abs(wrapAngle(ship.angle)) > LANDING.maxAngle) return null;
  const { pose } = stance(world, ship.team, x, y);
  return pose && Math.abs(pose.y - y) <= MAX_SETTLE ? pose : null;
}

/** An unpowered ship touching the ground: hold it, or let it topple. */
function rest(world: World, ship: Ship, startX: number, startY: number): void {
  if (isFree(world.level.terrain, ship.x, ship.y + 0.5, SHIP.radius)) return;
  const { pose, tip } = stance(world, ship.team, ship.x, ship.y);
  if (!pose) {
    ship.vx += tip * TIP_ACCEL * DT;
    return;
  }
  ship.vx *= 1 - FRICTION * DT;
  ship.vy *= 1 - FRICTION * DT;
  if (hypot(ship.vx, ship.vy) >= REST_SPEED) return;
  ship.x = startX;
  ship.y = startY;
  ship.vx = 0;
  ship.vy = 0;
  // At rest on good ground is landed, however softly it was set down. One that came down on its
  // side rights itself first.
  const lean = wrapAngle(ship.angle);
  if (Math.abs(lean) > LANDING.maxAngle) ship.angle -= Math.sign(lean) * RIGHTING_RATE * DT;
  else if (Math.abs(pose.y - ship.y) <= MAX_SETTLE) land(world, ship, pose.pad);
}

/** What one step of flying did to the ship and the ground. */
export interface Knock {
  /** Shield lost to the worst impact. */
  damage: number;
  /** Set if the knock is hard enough to be heard: where the ship is, and the damage it feels. */
  bump: { x: number; y: number; damage: number } | null;
  /** The hole it asks for, dug once every ship has moved. */
  crater: { x: number; y: number; r: number } | null;
}

const NO_KNOCK: Knock = { damage: 0, bump: null, crater: null };

/**
 * Flies the ship through the terrain for one step. The ship is only ever placed where its
 * circle is free.
 */
export function moveShip(world: World, ship: Ship): Knock {
  const terrain = world.level.terrain;
  const r = SHIP.radius;
  const startX = ship.x;
  const startY = ship.y;
  const steps = Math.max(1, Math.ceil((hypot(ship.vx, ship.vy) * DT) / MAX_SUBSTEP));
  const h = DT / steps;
  let impact = 0;
  let damage = 0;
  let hitX = 0;
  let hitY = 0;

  for (let i = 0; i < steps; i++) {
    const x = ship.x + ship.vx * h;
    const y = ship.y + ship.vy * h;
    const contact = deepestContact(terrain, x, y, r);
    if (!contact) {
      ship.x = x;
      ship.y = y;
      continue;
    }
    const pose = touchdown(world, ship, x, y);
    if (pose) {
      ship.x = x;
      ship.y = pose.y;
      ship.vx = 0;
      ship.vy = 0;
      // Under power the legs just take the knock; it is a landing once the engine is off.
      if (!ship.thrusting) land(world, ship, pose.pad);
      return NO_KNOCK;
    }

    let { nx, ny } = contact;
    let wedged = false;
    const out = pushOut(terrain, x, y, r);
    if (out) {
      ship.x = out.x;
      ship.y = out.y;
      nx = out.nx;
      ny = out.ny;
    } else if (isFree(terrain, x, ship.y, r)) {
      ship.x = x;
    } else if (isFree(terrain, ship.x, y, r)) {
      ship.y = y;
    } else {
      wedged = true;
    }

    const vn = -(ship.vx * nx + ship.vy * ny);
    if (vn > 0) {
      const safe = onLegs(world, ship, x, y) ? LANDING.maxSpeed : IMPACT.safeSpeed;
      damage = Math.max(damage, (vn - safe) * IMPACT.damagePerSpeed);
      if (vn > impact) {
        impact = vn;
        hitX = ship.x - nx * r;
        hitY = ship.y - ny * r;
      }
      const bounce = vn > BOUNCE_MIN ? IMPACT.bounce : 0;
      const keep = vn > BOUNCE_MIN ? TANGENT_KEEP : 1;
      const tx = ship.vx + nx * vn;
      const ty = ship.vy + ny * vn;
      ship.vx = tx * keep + nx * vn * bounce;
      ship.vy = ty * keep + ny * vn * bounce;
    } else if (wedged) {
      // No room ahead although the nearest surface faces away: turn back.
      ship.vx *= -IMPACT.bounce;
      ship.vy *= -IMPACT.bounce;
    }
  }

  if (!ship.thrusting) rest(world, ship, startX, startY);

  let crater: Knock['crater'] = null;
  if (impact >= CRASH.minSpeed) {
    const radius = Math.min(CRASH.maxCrater, impact * CRASH.craterPerSpeed);
    crater = { x: hitX, y: hitY, r: radius };
  }
  let bump: Knock['bump'] = null;
  if (impact > BUMP_MIN) {
    const felt = ship.grace > 0 || world.status !== 'playing' ? 0 : damage;
    bump = { x: ship.x, y: ship.y, damage: felt };
  }
  return { damage, bump, crater };
}
