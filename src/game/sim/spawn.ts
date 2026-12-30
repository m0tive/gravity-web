import { SHIP, TEAM_START_OFFSET } from '../config.ts';
import type { Level, PadDef, Point, Ship, World } from '../types.ts';
import { hypot } from './math.ts';

export function startOf(level: Level, team: number): Point {
  return level.starts[team] ?? level.starts[0] ?? { x: 0, y: 0 };
}

/** The pad under a start, or null. */
function startPad(level: Level, team: number): number | null {
  const { x, y } = startOf(level, team);
  const i = level.pads.findIndex(
    (pad) =>
      (pad.owner === null || pad.owner === team) &&
      x >= pad.x &&
      x <= pad.x + pad.width &&
      Math.abs(y + SHIP.radius - pad.y) <= 2,
  );
  return i < 0 ? null : i;
}

/**
 * Which way is outward from this team's start: towards its own end of the map. Going by the place
 * and not the team number keeps both swapped seats and mirrored sides alike.
 */
const outward = (level: Level, x: number): number => (x < level.terrain.width / 2 ? -1 : 1);

/**
 * With two ships to a team, one starts each side of the team's start. Whoever else is there, the
 * ship comes back on free pad, as near its own place as it can.
 */
function spawnX(world: World, ship: Ship, y: number, pad: PadDef | undefined): number {
  const x = startOf(world.level, ship.team).x;
  const out = outward(world.level, x);
  const pair = world.ships.length > 2;
  const own = pair ? x + out * (ship.player < 2 ? 1 : -1) * TEAM_START_OFFSET : x;
  const clear = (at: number) =>
    world.ships.every((o) => o === ship || !o.alive || hypot(o.x - at, o.y - y) >= SHIP.radius * 2);
  if (!pad || clear(own)) return own;
  for (let d = 1; d <= pad.width; d++) {
    for (const at of [own + out * d, own - out * d]) {
      if (at >= pad.x + SHIP.radius && at <= pad.x + pad.width - SHIP.radius && clear(at)) {
        return at;
      }
    }
  }
  return own;
}

/** Puts a ship, fresh, on its start. */
export function spawnShip(world: World, ship: Ship): void {
  const landedOn = startPad(world.level, ship.team);
  const pad = landedOn === null ? undefined : world.level.pads[landedOn];
  const restY = pad ? pad.y - SHIP.radius : startOf(world.level, ship.team).y;
  const x = spawnX(world, ship, restY, pad);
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
    carved: false,
    wallX: 0,
    wallY: 0,
    grindIn: 0,
    strandedFor: 0,
  } satisfies Partial<Ship>);
}
