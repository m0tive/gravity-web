import { LANDING, SHIP } from '../config.ts';
import type { Terrain, World } from '../types.ts';
import { isFree } from './collide.ts';
import { isSolid } from './terrain.ts';

/** How far below a level foot the ground may be and still hold it. */
const FOOT_REACH = 5;
/** How far a bump under the belly may lift the ship off its feet. */
const MAX_BELLY_LIFT = 4;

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
  // A foot is 3px wide, so it bridges single-pixel pits.
  let best = column(x);
  if (best === 'wall') return best;
  for (const side of [column(x - 1), column(x + 1)]) {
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

/** Index of a pad this player may use whose top is just under the ship, or -1. */
function padUnder(world: World, player: number, x: number, y: number): number {
  return world.level.pads.findIndex(
    (pad) =>
      (pad.owner === null || pad.owner === player) &&
      x >= pad.x &&
      x <= pad.x + pad.width &&
      Math.abs(pad.y - y - SHIP.radius) <= 3,
  );
}

/** Looks at the ground under both feet of a ship centred at (x, y). */
export function stance(world: World, player: number, x: number, y: number): Stance {
  const terrain = world.level.terrain;
  const half = LANDING.legSpan / 2;
  const left = probeFoot(terrain, x - half, y);
  const right = probeFoot(terrain, x + half, y);

  if (typeof left !== 'number' || typeof right !== 'number') {
    // Over a drop on one side: topple towards it.
    const tip = left === null ? (right === null ? 0 : -1) : right === null ? 1 : 0;
    return { pose: null, tip };
  }

  const pad = padUnder(world, player, x, y);
  const def = world.level.pads[pad];
  if (def && isFree(terrain, x, def.y - SHIP.radius, SHIP.radius)) {
    return { pose: { y: def.y - SHIP.radius, angle: 0, pad }, tip: 0 };
  }

  const angle = Math.atan2(right - left, LANDING.legSpan);
  const downhill = Math.sign(angle) || 1;
  if (Math.abs(angle) > LANDING.maxSlope) return { pose: null, tip: downhill };
  const level = (left + right) / 2 - SHIP.radius / Math.cos(angle);
  for (let lift = 0; lift <= MAX_BELLY_LIFT; lift += 0.25) {
    if (isFree(terrain, x, level - lift, SHIP.radius)) {
      return { pose: { y: level - lift, angle, pad: null }, tip: 0 };
    }
  }
  // Balanced on a spike.
  return { pose: null, tip: downhill };
}
