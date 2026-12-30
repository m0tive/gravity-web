/** Tiny hand-made levels for the sim tests. */
import { SHIP } from '../config.ts';
import {
  Material,
  NO_INPUT,
  type Level,
  type Ship,
  type ShipInput,
  type Terrain,
  type World,
} from '../types.ts';
import { deepestContact, isFree } from './collide.ts';
import { printHits } from './print.ts';
import { stepWorld } from './step.ts';
import { isHard } from './terrain.ts';

export function box(width = 300, height = 300, overrides: Partial<Level> = {}): Level {
  const level: Level = {
    id: 'test',
    name: 'Test',
    brief: '',
    mode: 'solo',
    gravity: 42,
    theme: 'alien',
    terrain: { width, height, cells: new Uint8Array(width * height), dirty: [] },
    pads: [],
    starts: [{ x: width / 2, y: height / 2 }],
    turrets: [],
    pods: [],
    crates: [],
    ...overrides,
  };
  return level;
}

export function fill(
  level: Level,
  x: number,
  y: number,
  w: number,
  h: number,
  material: Material = Material.Rock,
): void {
  const { width, cells } = level.terrain;
  for (let cy = y; cy < y + h; cy++) cells.fill(material, cy * width + x, cy * width + x + w);
}

/** A floor with a home pad for player 0, the ship resting on it. */
export function padLevel(overrides: Partial<Level> = {}): Level {
  const level = box(300, 300, {
    pads: [{ x: 100, y: 250, width: 48, owner: 0 }],
    starts: [{ x: 124, y: 250 - SHIP.radius }],
    ...overrides,
  });
  fill(level, 0, 250, 300, 50);
  return level;
}

export const input = (part: Partial<ShipInput> = {}): ShipInput => ({ ...NO_INPUT, ...part });

export function run(world: World, steps: number, ...inputs: Partial<ShipInput>[]) {
  const full = inputs.map(input);
  const events: World['events'] = [];
  for (let i = 0; i < steps; i++) {
    stepWorld(world, full);
    events.push(...world.events);
  }
  return events;
}

/** Puts a ship in mid flight. */
export function place(world: World, x: number, y: number, vx = 0, vy = 0, player = 0) {
  const ship = world.ships[player]!;
  Object.assign(ship, { x, y, vx, vy, landed: false, landedOn: null, grace: 0 });
  return ship;
}

/**
 * What a live ship is sure of: no rock or metal inside its circle, and either no dirt inside it or
 * none under the outline as drawn.
 */
export function clearOfGround(terrain: Terrain, ship: Ship): boolean {
  const r = SHIP.radius - 0.05;
  if (deepestContact(terrain, ship.x, ship.y, r, isHard)) return false;
  return isFree(terrain, ship.x, ship.y, r) || !printHits(terrain, ship, ship.x, ship.y);
}
