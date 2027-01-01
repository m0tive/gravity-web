import { BOMB, DT, GUN, LYING_DRAIN, PAD_SERVICE, PLOUGH, SHIP } from '../config.ts';
import type { Ship, ShipInput, World } from '../types.ts';
import { damageShip, loseShip, newAftermath, settleAftermath, type Aftermath } from './damage.ts';
import { approach, clamp, cos, hypot, sin, TAU, wrapAngle } from './math.ts';
import { stance, TIP_ANGLE } from './ground.ts';
import { moveShip, type Knock } from './move.ts';
import { deepestContact } from './collide.ts';
import { digCells, isHard } from './terrain.ts';
import { dropUnmountedTurrets } from './turrets.ts';
import { deliverPods } from './pods.ts';
import { launch, type Launched } from './shots.ts';
import { spawnShip } from './spawn.ts';

const FUEL_LOW = SHIP.fuel * 0.2;
/** A dry ship lying where it can't refuel this long is written off. */
export const STRANDED_TIME = 2.5;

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
  const { pose } = stance(world, ship.x, ship.y);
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

/** Refuel, repair and rearm on any pad, whoever's it is; unload only on the ship's own. */
export function service(world: World, ship: Ship): void {
  ship.fuel = Math.min(SHIP.fuel, ship.fuel + PAD_SERVICE.fuel * DT);
  ship.shield = Math.min(SHIP.shield, ship.shield + PAD_SERVICE.shield * DT);
  ship.bombs = Math.min(SHIP.bombs, ship.bombs + PAD_SERVICE.bombs * DT);
  if (world.level.pads[ship.landedOn ?? -1]?.owner === ship.team) deliverPods(world, ship);
}

/** Faster than this a ship is skimming or sliding past, not lying. */
const LYING_SPEED = 25;

/** Is the ship lying over on something hard beneath it? */
export function liesOnHard(world: World, ship: Ship): boolean {
  // One still leaving the ground is bouncing: the knock has been paid for.
  if (ship.landed || ship.vy < -1 || hypot(ship.vx, ship.vy) >= LYING_SPEED) return false;
  // Nor is one whose engine is holding it up: it is flying, or lifting off.
  const accel = SHIP.thrust / (1 + SHIP.podMass * ship.cargo);
  if (ship.thrusting && cos(ship.angle) * accel > world.level.gravity) return false;
  const terrain = world.level.terrain;
  const under = deepestContact(terrain, ship.x, ship.y + 0.5, SHIP.radius, isHard);
  if (!under || under.ny > -0.5) return false;
  const { pose } = stance(world, ship.x, ship.y);
  return Math.abs(wrapAngle(ship.angle - (pose?.angle ?? 0))) > TIP_ANGLE;
}

/** Wears down the shield of a ship lying over on hard ground. */
export function scrape(world: World, ship: Ship, after: Aftermath): void {
  if (!liesOnHard(world, ship)) return;
  const { player, x, y } = ship;
  const grinding = damageShip(world, ship, LYING_DRAIN * DT, { by: 'scrape' }, after);
  if (grinding && ship.alive && ship.grindIn === 0) {
    ship.grindIn = PLOUGH.every;
    world.events.push({ type: 'scrape', player, x, y: y + SHIP.radius });
  }
}

function fly(world: World, ship: Ship, input: ShipInput): Knock {
  if (ship.thrusting) {
    const accel = SHIP.thrust / (1 + SHIP.podMass * ship.cargo);
    ship.vx += sin(ship.angle) * accel * DT;
    ship.vy -= cos(ship.angle) * accel * DT;
  }
  ship.vy += world.level.gravity * DT;
  const drag = 1 - SHIP.drag * DT;
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx *= SHIP.maxSpeed / speed;
    ship.vy *= SHIP.maxSpeed / speed;
  }
  return moveShip(world, ship, input.turn !== 0 || input.heading !== null);
}

export function checkStranded(world: World, ship: Ship, after: Aftermath): void {
  const idle =
    ship.fuel <= 0 && ship.landedOn === null && (ship.landed || hypot(ship.vx, ship.vy) < 2);
  if (!idle) {
    ship.strandedFor = 0;
    return;
  }
  ship.strandedFor += DT;
  if (ship.strandedFor >= STRANDED_TIME) loseShip(world, ship, { by: 'stranded' }, after);
}

/** Counts down the dead and brings back those whose time is up. */
export function respawn(world: World): void {
  const due = world.ships.filter((ship) => {
    if (ship.alive) return false;
    ship.respawnIn = Math.max(0, ship.respawnIn - DT);
    return ship.respawnIn === 0 && ship.lives > 0;
  });
  // Two wanting the same free spot take turns at having first choice.
  if (world.tick % 2 === 1) due.reverse();
  for (const ship of due) {
    spawnShip(world, ship);
    world.events.push({ type: 'respawn', player: ship.player, x: ship.x, y: ship.y });
  }
}

/** Turns, burns and flies one live ship. The ground is not changed: see applyKnocks. */
export function flyShip(world: World, ship: Ship, input: ShipInput): Knock | null {
  ship.grace = Math.max(0, ship.grace - DT);
  ship.gunCooldown = Math.max(0, ship.gunCooldown - DT);
  ship.bombCooldown = Math.max(0, ship.bombCooldown - DT);
  ship.grindIn = Math.max(0, ship.grindIn - DT);
  ship.thrusting = input.thrust && ship.fuel > 0;
  if (ship.landed && ship.thrusting) {
    ship.landed = false;
    ship.landedOn = null;
  }
  if (ship.landed) settle(world, ship);
  else turn(ship, input);
  if (ship.thrusting) burn(world, ship);

  return ship.landed ? null : fly(world, ship, input);
}

/** What flying into things does, once every ship has moved: holes, then damage. */
export function applyKnocks(
  world: World,
  moved: readonly { ship: Ship; knock: Knock | null }[],
): void {
  const holes = newAftermath();
  const felt = moved.map(({ ship, knock }) => {
    if (!knock) return 0;
    if (knock.bump) {
      const event = { type: 'bump' as const, player: ship.player, ...knock.bump };
      world.events.push(event);
      if (knock.crater) {
        holes.craters.push({ ...knock.crater, done: (dug) => (event.dug ||= dug) });
      }
    }
    return knock.damage;
  });
  const ploughed = moved.flatMap(({ knock }) => knock?.cells ?? []);
  const cut = digCells(world.level.terrain, ploughed);
  settleAftermath(world, holes);
  if (cut) dropUnmountedTurrets(world);
  const after = newAftermath();
  moved.forEach(({ ship }, i) => {
    damageShip(world, ship, felt[i]!, { by: 'crash', dry: ship.fuel <= 0 }, after);
  });
  settleAftermath(world, after);
}

/** The shots a ship's buttons ask for. They fly with all the others, in stepShots. */
export function fire(world: World, ship: Ship, input: ShipInput): Launched[] {
  const shots: Launched[] = [];
  if (!ship.alive) return shots;
  if (input.fire && ship.gunCooldown === 0) {
    ship.gunCooldown = GUN.cooldown;
    shots.push(launch(world, ship, 'bullet'));
  }
  // No bombs from a landed ship: it would only blow itself up on its own pad.
  if (input.bomb && !ship.landed && ship.bombCooldown === 0 && ship.bombs >= 1) {
    ship.bombs -= 1;
    ship.bombCooldown = BOMB.cooldown;
    shots.push(launch(world, ship, 'bomb'));
  }
  return shots;
}
