import { SHIP } from '../config.ts';
import type { Level, Point, Ship, World } from '../types.ts';

export function startOf(level: Level, player: number): Point {
  return level.starts[player] ?? level.starts[0] ?? { x: 0, y: 0 };
}

/** The pad under a player's start, or null. */
function startPad(level: Level, player: number): number | null {
  const { x, y } = startOf(level, player);
  const i = level.pads.findIndex(
    (pad) =>
      (pad.owner === null || pad.owner === player) &&
      x >= pad.x &&
      x <= pad.x + pad.width &&
      Math.abs(y + SHIP.radius - pad.y) <= 2,
  );
  return i < 0 ? null : i;
}

/** Puts a ship, fresh, on its start. */
export function spawnShip(world: World, ship: Ship): void {
  const { x, y } = startOf(world.level, ship.player);
  const landedOn = startPad(world.level, ship.player);
  const pad = landedOn === null ? undefined : world.level.pads[landedOn];
  const restY = pad ? pad.y - SHIP.radius : y;
  Object.assign(ship, {
    x,
    y: restY,
    prevX: x,
    prevY: restY,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    alive: true,
    respawnIn: 0,
    grace: SHIP.spawnGrace,
    thrusting: false,
    landed: landedOn !== null,
    landedOn,
    fuel: SHIP.fuel,
    shield: SHIP.shield,
    bombs: SHIP.bombs,
    cargo: 0,
    gunCooldown: 0,
    bombCooldown: 0,
    biting: 0,
    prepaid: 0,
    grindIn: 0,
    strandedFor: 0,
  } satisfies Partial<Ship>);
}
