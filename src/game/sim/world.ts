import { SHIP, SOLO_LIVES, TURRET } from '../config.ts';
import type { Level, Ship, World } from '../types.ts';
import { spawnShip } from './spawn.ts';
import { ACQUIRE_DELAY } from './turrets.ts';

/** A repeatable number in [0, 1) for each (seed, index). */
function hash(seed: number, index: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) + Math.imul(index + 1, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

function newShip(world: World, player: number): Ship {
  const ship: Ship = {
    player,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    prevX: 0,
    prevY: 0,
    prevAngle: 0,
    alive: true,
    respawnIn: 0,
    grace: 0,
    thrusting: false,
    landed: false,
    landedOn: null,
    fuel: SHIP.fuel,
    shield: SHIP.shield,
    bombs: SHIP.bombs,
    cargo: 0,
    gunCooldown: 0,
    bombCooldown: 0,
    lives: world.level.mode === 'solo' ? SOLO_LIVES : Infinity,
    kills: 0,
    biting: 0,
    prepaid: 0,
    grindIn: 0,
    strandedFor: 0,
  };
  spawnShip(world, ship);
  ship.grace = 0;
  return ship;
}

/** `seed` staggers the turrets. The sim digs into `level.terrain`, so compile one per world. */
export function createWorld(level: Level, seed = 0): World {
  const world: World = {
    level,
    tick: 0,
    status: 'playing',
    winner: null,
    ships: [],
    shots: [],
    turrets: level.turrets.map((def, i) => ({
      ...def,
      hp: TURRET.hp,
      cooldown: ACQUIRE_DELAY + hash(seed, i) * 0.6,
      aim: def.angle,
    })),
    pods: level.pods.map((p) => ({ x: p.x, y: p.y, state: 'waiting', carrier: null })),
    fragments: [],
    rng: seed | 0,
    events: [],
  };
  const players = level.mode === 'duel' ? 2 : 1;
  for (let i = 0; i < players; i++) world.ships.push(newShip(world, i));
  return world;
}
