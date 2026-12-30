/**
 * The ship's print: its outline as drawn, laid on the ground. Once it has dug into dirt, and until
 * it is well clear of it again (`Ship.carved`), dirt counts only where this outline touches it.
 * Rock and metal go by the circle all the same.
 *
 * So a live ship never has rock or metal inside its circle, and it has no dirt inside its circle
 * or else none inside its outline.
 */
import { SHIP } from '../config.ts';
import { headingIndex, SHAPES } from '../shipShape.ts';
import { Material, type Ship, type Terrain } from '../types.ts';
import { deepestContact } from './collide.ts';
import { isHard, materialAt } from './terrain.ts';

/** Whether there is dirt under the outline of a ship drawn at (x, y). */
export function printHits(terrain: Terrain, ship: Ship, x: number, y: number): boolean {
  // Rounded as the renderer rounds it, so that the print is the picture.
  const px = Math.round(x);
  const py = Math.round(y);
  for (const [dx, dy] of SHAPES[headingIndex(ship.angle)]!) {
    if (materialAt(terrain, px + dx, py + dy) === Material.Dirt) return true;
  }
  return false;
}

/** Whether a ship sitting in its print may be at (x, y). */
export const fitsPrint = (terrain: Terrain, ship: Ship, x: number, y: number): boolean =>
  !printHits(terrain, ship, x, y) && !deepestContact(terrain, x, y, SHIP.radius, isHard);

/**
 * Which way the dirt is that stops a ship in its print from reaching (x, y): along one axis if the
 * other is open, else the way it is going. A unit vector. (The cells themselves can't say: those on
 * the two flanks of the nose cancel out.)
 */
export function blockedWay(
  terrain: Terrain,
  ship: Ship,
  x: number,
  y: number,
): { dx: number; dy: number } {
  if (fitsPrint(terrain, ship, x, ship.y)) return { dx: 0, dy: Math.sign(ship.vy) };
  if (fitsPrint(terrain, ship, ship.x, y)) return { dx: Math.sign(ship.vx), dy: 0 };
  const speed = Math.hypot(ship.vx, ship.vy) || 1;
  return { dx: ship.vx / speed, dy: ship.vy / speed };
}

/**
 * Removes the dirt under the outline of the ship at (x, y), adding the index of each cell removed
 * to `dug`.
 */
export function cutPrint(terrain: Terrain, ship: Ship, x: number, y: number, dug: number[]): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const before = dug.length;
  for (const [dx, dy] of SHAPES[headingIndex(ship.angle)]!) {
    if (materialAt(terrain, px + dx, py + dy) !== Material.Dirt) continue;
    // Outside the map counts as rock, so this cell is inside it.
    const i = (py + dy) * terrain.width + px + dx;
    terrain.cells[i] = Material.Empty;
    dug.push(i);
  }
  if (dug.length === before) return;
  // No outline reaches further than the radius and one.
  const reach = SHIP.radius + 1;
  terrain.dirty.push({
    x: Math.max(0, px - reach),
    y: Math.max(0, py - reach),
    w: Math.min(terrain.width, px + reach + 1) - Math.max(0, px - reach),
    h: Math.min(terrain.height, py + reach + 1) - Math.max(0, py - reach),
  });
}
