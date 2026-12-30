import { SHIP } from '../config.ts';
import { NO_INPUT, type Ship, type ShipInput, type World } from '../types.ts';
import { isFree } from './collide.ts';
import { fitsPrint } from './print.ts';
import { decideDuel } from './damage.ts';
import { stepFragments } from './fragments.ts';
import { stepShip } from './ship.ts';
import { stepShots } from './shots.ts';
import { stepTurrets } from './turrets.ts';

const SHIP_BOUNCE = 0.6;

/** Soft bounce between two ships. A landed one does not budge. */
function collideShips(world: World, a: Ship, b: Ship): void {
  if (!a.alive || !b.alive) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const overlap = SHIP.radius * 2 - dist;
  if (overlap <= 0) return;
  const nx = dist > 0 ? dx / dist : 1;
  const ny = dist > 0 ? dy / dist : 0;
  const wa = a.landed ? 0 : 1;
  const wb = b.landed ? 0 : 1;
  if (wa + wb === 0) return;
  const share = overlap / (wa + wb);
  const push = (ship: Ship, amount: number) => {
    const x = ship.x + nx * amount;
    const y = ship.y + ny * amount;
    if (amount === 0) return;
    const { terrain } = world.level;
    if (ship.carved ? fitsPrint(terrain, ship, x, y) : isFree(terrain, x, y, SHIP.radius)) {
      ship.x = x;
      ship.y = y;
    }
  };
  push(a, -share * wa);
  push(b, share * wb);
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing <= 0) return;
  const j = (closing * (1 + SHIP_BOUNCE)) / (wa + wb);
  a.vx -= nx * j * wa;
  a.vy -= ny * j * wa;
  b.vx += nx * j * wb;
  b.vy += ny * j * wb;
}

/** Advances the world by one DT. `inputs` is indexed by player. */
export function stepWorld(world: World, inputs: readonly ShipInput[]): void {
  world.events = [];
  world.tick += 1;
  for (const ship of world.ships) {
    ship.prevX = ship.x;
    ship.prevY = ship.y;
    ship.prevAngle = ship.angle;
  }
  for (const shot of world.shots) {
    shot.prevX = shot.x;
    shot.prevY = shot.y;
  }
  for (const fragment of world.fragments) {
    fragment.prevX = fragment.x;
    fragment.prevY = fragment.y;
  }
  for (const ship of world.ships) stepShip(world, ship, inputs[ship.player] ?? NO_INPUT);
  const [a, b] = world.ships;
  if (a && b) collideShips(world, a, b);
  stepShots(world);
  stepTurrets(world);
  stepFragments(world);
  decideDuel(world);
}
