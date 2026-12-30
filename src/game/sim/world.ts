import { SHIP, SOLO_LIVES, TURRET } from '../config.ts';
import type { Level, Ship, World } from '../types.ts';
import { downShip, endGame } from './damage.ts';
import { spawnShip } from './spawn.ts';
import { ACQUIRE_DELAY } from './turrets.ts';

/** A repeatable number in [0, 1) for each (seed, index). */
function hash(seed: number, index: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) + Math.imul(index + 1, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A ship not yet on the map: spawnShip gives it a place. */
function newShip(world: World, player: number): Ship {
  return {
    player,
    team: world.level.mode === 'solo' ? 0 : player % 2,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    prevX: 0,
    prevY: 0,
    prevAngle: 0,
    alive: false,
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
    carved: false,
    wallX: 0,
    wallY: 0,
    grindIn: 0,
    strandedFor: 0,
  };
}

/**
 * `seed` staggers the turrets and seeds the explosions. A duel has 2 players, or 4 in two teams.
 * The sim digs into `level.terrain`, so compile one per world.
 */
export function createWorld(
  level: Level,
  seed = 0,
  players = level.mode === 'duel' ? 2 : 1,
): World {
  const world: World = {
    level,
    tick: 0,
    status: 'playing',
    winner: null,
    scores: level.mode === 'duel' ? [0, 0] : [0],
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
  for (let i = 0; i < players; i++) world.ships.push(newShip(world, i));
  for (const ship of world.ships) {
    spawnShip(world, ship);
    ship.grace = 0;
  }
  return world;
}

/**
 * Takes a player who has gone out of the game for good: no respawn and no point for anybody. A
 * team with nobody left loses. Call it between steps, at the same tick on every phone; rewinding
 * to before that tick undoes it, so it must then be called again.
 */
export function leaveShip(world: World, player: number): void {
  const ship = world.ships[player];
  if (!ship || ship.lives === 0) return;
  downShip(world, ship);
  ship.lives = 0;
  ship.respawnIn = 0;
  if (world.ships.some((s) => s.team === ship.team && s.lives > 0)) return;
  const solo = world.level.mode === 'solo';
  endGame(world, solo ? 'lost' : 'won', solo ? null : 1 - ship.team);
}
