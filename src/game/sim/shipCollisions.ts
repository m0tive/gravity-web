/** Soft bounces between ships. A landed one does not budge. */
import { SHIP } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { isFree } from './collide.ts';
import { hypot } from './math.ts';
import { fitsPrint } from './print.ts';

const SHIP_BOUNCE = 0.6;

/** What the other ships do to one ship, one entry per contact. */
interface Knock {
  x: number[];
  y: number[];
  vx: number[];
  vy: number[];
}

/**
 * Floating point sums depend on their order. Smallest first, whoever they came from: swapping the
 * seats or mirroring the map then gives the same total.
 */
export const total = (values: number[]): number =>
  values.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b).reduce((sum, v) => sum + v, 0);

/** The unit vector from a to b. Ships on the very same spot part the way they came. */
function apart(world: World, a: Ship, b: Ship): [number, number] {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (dx === 0 && dy === 0) {
    dx = a.vx - b.vx;
    dy = a.vy - b.vy;
  }
  const length = hypot(dx, dy);
  // Same spot and same speed: there is nothing to tell them apart, so take turns.
  if (length === 0) return [world.tick % 2 === 0 ? 1 : -1, 0];
  return [dx / length, dy / length];
}

function contact(world: World, a: Ship, b: Ship, onA: Knock, onB: Knock): void {
  const overlap = SHIP.radius * 2 - hypot(b.x - a.x, b.y - a.y);
  if (overlap <= 0) return;
  const wa = a.landed ? 0 : 1;
  const wb = b.landed ? 0 : 1;
  if (wa + wb === 0) return;
  const [nx, ny] = apart(world, a, b);
  const share = overlap / (wa + wb);
  onA.x.push(-nx * share * wa);
  onA.y.push(-ny * share * wa);
  onB.x.push(nx * share * wb);
  onB.y.push(ny * share * wb);
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing <= 0) return;
  const j = (closing * (1 + SHIP_BOUNCE)) / (wa + wb);
  onA.vx.push(-nx * j * wa);
  onA.vy.push(-ny * j * wa);
  onB.vx.push(nx * j * wb);
  onB.vy.push(ny * j * wb);
}

/** Every pair, all worked out from where the ships were, then applied together. */
export function collideShips(world: World): void {
  const ships = world.ships.filter((ship) => ship.alive);
  if (ships.length < 2) return;
  const knocks = ships.map((): Knock => ({ x: [], y: [], vx: [], vy: [] }));
  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      contact(world, ships[i]!, ships[j]!, knocks[i]!, knocks[j]!);
    }
  }
  ships.forEach((ship, i) => {
    const knock = knocks[i]!;
    const x = ship.x + total(knock.x);
    const y = ship.y + total(knock.y);
    const moved = x !== ship.x || y !== ship.y;
    const { terrain } = world.level;
    const fits = ship.carved ? fitsPrint(terrain, ship, x, y) : isFree(terrain, x, y, SHIP.radius);
    if (moved && fits) {
      ship.x = x;
      ship.y = y;
    }
    ship.vx += total(knock.vx);
    ship.vy += total(knock.vy);
  });
}
