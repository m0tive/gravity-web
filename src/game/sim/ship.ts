import { BOMB, DT, GUN, PAD_SERVICE, SHIP } from '../config.ts';
import type { Ship, ShipInput, World } from '../types.ts';
import { damageShip, loseShip } from './damage.ts';
import { approach, clamp, TAU, wrapAngle } from './math.ts';
import { stance } from './ground.ts';
import { moveShip } from './move.ts';
import { deliverPods, pickUpPods } from './pods.ts';
import { launch } from './shots.ts';
import { spawnShip } from './spawn.ts';

const FUEL_LOW = SHIP.fuel * 0.2;
/** Solo: a dry ship lying off its pad this long is written off. */
export const STRANDED_TIME = 2.5;

/**
 * How long each ship has been stranded. Kept beside the World because the shared Ship type has
 * no field for it; it only depends on the steps taken, so the sim stays deterministic.
 */
const stranded = new WeakMap<Ship, number>();

function turn(ship: Ship, input: ShipInput): void {
  const step = SHIP.turnRate * DT;
  if (input.heading === null) {
    ship.angle += clamp(input.turn, -1, 1) * step;
  } else {
    // `angle` is never wrapped, so drawing between steps never spins the long way round.
    ship.angle = approach(ship.angle, ship.angle + wrapAngle(input.heading - ship.angle), step);
  }
}

function burn(world: World, ship: Ship): void {
  const before = ship.fuel;
  ship.fuel = Math.max(0, ship.fuel - DT);
  if (before >= FUEL_LOW && ship.fuel < FUEL_LOW) {
    world.events.push({ type: 'fuelLow', player: ship.player });
  }
}

/** Ground that sinks less than this under a landed ship just settles it. */
const MAX_SINK = 2;
const SINK_SPEED = 30;

/** Re-reads the ground under a landed ship. Once it no longer holds, the ship is airborne. */
function settle(world: World, ship: Ship): void {
  const { pose } = stance(world, ship.player, ship.x, ship.y);
  if (!pose || pose.y - ship.y > MAX_SINK) {
    ship.landed = false;
    ship.landedOn = null;
    return;
  }
  ship.landedOn = pose.pad;
  ship.y = approach(ship.y, pose.y, SINK_SPEED * DT);
  const upright = Math.round(ship.angle / TAU) * TAU;
  ship.angle = approach(ship.angle, upright + pose.angle, SHIP.turnRate * DT);
}

/** Refuel, repair, rearm and unload on a pad. */
function service(world: World, ship: Ship): void {
  ship.fuel = Math.min(SHIP.fuel, ship.fuel + PAD_SERVICE.fuel * DT);
  ship.shield = Math.min(SHIP.shield, ship.shield + PAD_SERVICE.shield * DT);
  ship.bombs = Math.min(SHIP.bombs, ship.bombs + PAD_SERVICE.bombs * DT);
  if (world.level.pads[ship.landedOn ?? -1]?.owner === ship.player) deliverPods(world, ship);
}

function fly(world: World, ship: Ship): void {
  if (ship.thrusting) {
    const accel = SHIP.thrust / (1 + SHIP.podMass * ship.cargo);
    ship.vx += Math.sin(ship.angle) * accel * DT;
    ship.vy -= Math.cos(ship.angle) * accel * DT;
  }
  ship.vy += world.level.gravity * DT;
  const drag = 1 - SHIP.drag * DT;
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx *= SHIP.maxSpeed / speed;
    ship.vy *= SHIP.maxSpeed / speed;
  }
  damageShip(world, ship, moveShip(world, ship));
}

function checkStranded(world: World, ship: Ship): void {
  const idle =
    world.level.mode === 'solo' &&
    ship.fuel <= 0 &&
    ship.landedOn === null &&
    (ship.landed || Math.hypot(ship.vx, ship.vy) < 2);
  if (!idle) {
    stranded.delete(ship);
    return;
  }
  const time = (stranded.get(ship) ?? 0) + DT;
  stranded.set(ship, time);
  if (time >= STRANDED_TIME) loseShip(world, ship);
}

export function stepShip(world: World, ship: Ship, input: ShipInput): void {
  if (!ship.alive) {
    ship.respawnIn = Math.max(0, ship.respawnIn - DT);
    if (ship.respawnIn === 0 && ship.lives > 0) {
      stranded.delete(ship);
      spawnShip(world, ship);
      world.events.push({ type: 'respawn', player: ship.player, x: ship.x, y: ship.y });
    }
    return;
  }
  ship.grace = Math.max(0, ship.grace - DT);
  ship.gunCooldown = Math.max(0, ship.gunCooldown - DT);
  ship.bombCooldown = Math.max(0, ship.bombCooldown - DT);
  ship.thrusting = input.thrust && ship.fuel > 0;
  if (ship.landed && ship.thrusting) {
    ship.landed = false;
    ship.landedOn = null;
  }
  if (ship.landed) settle(world, ship);
  else turn(ship, input);
  if (ship.thrusting) burn(world, ship);

  if (!ship.landed) fly(world, ship);
  if (!ship.alive) return;
  if (ship.landedOn !== null) service(world, ship);
  checkStranded(world, ship);
  if (!ship.alive) return;
  pickUpPods(world, ship);

  if (input.fire && ship.gunCooldown === 0) {
    ship.gunCooldown = GUN.cooldown;
    launch(world, ship, 'bullet');
  }
  // No bombs from a landed ship: it would only blow itself up on its own pad.
  if (input.bomb && ship.alive && !ship.landed) {
    if (ship.bombCooldown === 0 && ship.bombs >= 1) {
      ship.bombs -= 1;
      ship.bombCooldown = BOMB.cooldown;
      launch(world, ship, 'bomb');
    }
  }
}
