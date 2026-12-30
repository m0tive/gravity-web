import { LANDING, SHIP } from '../config.ts';
import type { Terrain, World } from '../types.ts';
import { isFree } from './collide.ts';
import { atan2, cos } from './math.ts';
import { isSolid } from './terrain.ts';

/** How far below a level foot the ground may be and still hold it. */
const FOOT_REACH = 5;
/** How far a bump under the belly may lift the ship off its feet. */
const MAX_BELLY_LIFT = 4;

/**
 * A ship on one leg leaning further than this has its weight, at its centre, beyond that leg.
 */
export const TIP_ANGLE = atan2(LANDING.legSpan / 2, SHIP.radius);

/** Surface height under a foot, 'wall' if the foot is buried, or null over a drop. */
type Foot = number | 'wall' | null;

function probeFoot(terrain: Terrain, x: number, y: number): Foot {
  const top = Math.floor(y);
  const bottom = Math.floor(y + SHIP.radius + FOOT_REACH);
  const column = (cx: number): Foot => {
    if (isSolid(terrain, cx, top)) return 'wall';
    for (let cy = top + 1; cy <= bottom; cy++) if (isSolid(terrain, cx, cy)) return cy;
    return null;
  };
  // A foot is 3px wide, so it bridges single-pixel pits. On the line between two cells it takes
  // both as its middle, so that left and right come out alike.
  let best: Foot = null;
  for (const cx of [Math.floor(x), Math.ceil(x) - 1]) {
    const middle = column(cx);
    if (middle === 'wall') return middle;
    if (middle !== null && (best === null || middle < best)) best = middle;
  }
  for (const side of [column(Math.ceil(x) - 2), column(Math.floor(x) + 1)]) {
    if (typeof side === 'number' && (best === null || side < best)) best = side;
  }
  return best;
}

export interface Stance {
  /** Where a ship here would come to rest on its legs, or null if the ground won't hold it. */
  pose: { y: number; angle: number; pad: number | null } | null;
  /** Which way (-1, 0, 1) an unsupported or sliding ship is pushed. */
  tip: number;
}

/**
 * Which way a ship balanced on something under its belly falls off: away from where most of it
 * is. Zero only if it is perfectly centred.
 */
function awayFrom(terrain: Terrain, x: number, y: number): number {
  let weight = 0;
  for (let cy = Math.floor(y); cy <= Math.floor(y + SHIP.radius); cy++) {
    for (let cx = Math.floor(x - SHIP.radius); cx <= Math.floor(x + SHIP.radius); cx++) {
      if (isSolid(terrain, cx, cy)) weight += x - (cx + 0.5);
    }
  }
  return Math.sign(weight);
}

/** Index of a pad this team may use whose top is just under the ship, or -1. */
function padUnder(world: World, team: number, x: number, y: number): number {
  return world.level.pads.findIndex(
    (pad) =>
      (pad.owner === null || pad.owner === team) &&
      x >= pad.x &&
      x <= pad.x + pad.width &&
      Math.abs(pad.y - y - SHIP.radius) <= 3,
  );
}

/** Looks at the ground under both feet of a ship centred at (x, y). */
export function stance(world: World, team: number, x: number, y: number): Stance {
  const terrain = world.level.terrain;
  const half = LANDING.legSpan / 2;
  const left = probeFoot(terrain, x - half, y);
  const right = probeFoot(terrain, x + half, y);

  if (typeof left !== 'number' || typeof right !== 'number') {
    // Over a drop on one side: topple towards it.
    const tip = left === null ? (right === null ? 0 : -1) : right === null ? 1 : 0;
    return { pose: null, tip };
  }

  const pad = padUnder(world, team, x, y);
  const def = world.level.pads[pad];
  if (def && isFree(terrain, x, def.y - SHIP.radius, SHIP.radius)) {
    return { pose: { y: def.y - SHIP.radius, angle: 0, pad }, tip: 0 };
  }

  const angle = atan2(right - left, LANDING.legSpan);
  const downhill = Math.sign(angle) || awayFrom(terrain, x, y);
  if (Math.abs(angle) > LANDING.maxSlope) return { pose: null, tip: downhill };
  const level = (left + right) / 2 - SHIP.radius / cos(angle);
  for (let lift = 0; lift <= MAX_BELLY_LIFT; lift += 0.25) {
    if (isFree(terrain, x, level - lift, SHIP.radius)) {
      return { pose: { y: level - lift, angle, pad: null }, tip: 0 };
    }
  }
  // Balanced on a spike.
  return { pose: null, tip: downhill };
}
