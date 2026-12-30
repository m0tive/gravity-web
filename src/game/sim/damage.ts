import { CRASH, DUEL_KILLS, SHIP, TEAM_KILLS } from '../config.ts';
import type { LossCause, Ship, World } from '../types.ts';
import { throwFragments } from './fragments.ts';
import { digCircle } from './terrain.ts';
import { dropUnmountedTurrets, removeTurrets } from './turrets.ts';

interface Crater {
  x: number;
  y: number;
  r: number;
  /** Told whether any dirt went. */
  done?: (dug: boolean) => void;
}

interface Burst {
  source: 'ship' | 'bomb';
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * What a phase of a step has broken. It is all dug and thrown once the whole phase is over, so
 * that nothing depends on which ship or shot was handled first.
 */
export interface Aftermath {
  craters: Crater[];
  bursts: Burst[];
}

export const newAftermath = (): Aftermath => ({ craters: [], bursts: [] });

/** Digs the craters, drops the turrets that are dead or unmounted, then throws the fragments. */
export function settleAftermath(world: World, after: Aftermath): void {
  let dug = false;
  for (const crater of after.craters) {
    const removed = digCircle(world.level.terrain, crater.x, crater.y, crater.r);
    crater.done?.(removed);
    dug ||= removed;
  }
  removeTurrets(world, (turret) => turret.hp <= 0);
  if (dug) dropUnmountedTurrets(world);
  // Sorted by place, so that the list of fragments is the same whoever caused them.
  after.bursts.sort((a, b) => a.x - b.x || a.y - b.y || a.vx - b.vx || a.vy - b.vy);
  for (const b of after.bursts) throwFragments(world, b.source, b.x, b.y, b.vx, b.vy);
}

/**
 * Takes shield off a ship. Does nothing during grace or once the game is over. Pass `after` to
 * leave a lost ship's crater and fragments for later.
 */
export function damageShip(
  world: World,
  ship: Ship,
  amount: number,
  cause: LossCause,
  after?: Aftermath,
): boolean {
  if (!ship.alive || ship.grace > 0 || world.status !== 'playing' || !(amount > 0)) return false;
  ship.shield = Math.max(0, ship.shield - amount);
  if (ship.shield <= 0) loseShip(world, ship, cause, after);
  return true;
}

export function endGame(world: World, status: 'won' | 'lost', winner: number | null): void {
  if (world.status !== 'playing') return;
  world.status = status;
  world.winner = winner;
  world.events.push({ type: 'end', status, winner });
}

/** Takes a ship out of play where it is, and puts back the pods it carried. */
export function downShip(world: World, ship: Ship): void {
  ship.alive = false;
  ship.shield = 0;
  ship.vx = 0;
  ship.vy = 0;
  ship.thrusting = false;
  ship.landed = false;
  ship.landedOn = null;
  ship.cargo = 0;
  world.pods.forEach((pod, i) => {
    if (pod.state !== 'carried' || pod.carrier !== ship.player) return;
    const origin = world.level.pods[i];
    pod.state = 'waiting';
    pod.carrier = null;
    if (origin) {
      pod.x = origin.x;
      pod.y = origin.y;
    }
  });
}

export function loseShip(world: World, ship: Ship, cause: LossCause, after?: Aftermath): void {
  if (!ship.alive || world.status !== 'playing') return;
  const { player, x, y, vx, vy } = ship;
  downShip(world, ship);
  ship.respawnIn = SHIP.respawnDelay;
  const event = { type: 'shipLost' as const, player, x, y, dug: false, cause };
  world.events.push(event);
  const own = after ?? newAftermath();
  own.craters.push({ x, y, r: CRASH.lostCrater, done: (dug) => (event.dug = dug) });
  own.bursts.push({ source: 'ship', x, y, vx, vy });

  if (world.level.mode === 'solo') {
    ship.lives -= 1;
    if (ship.lives <= 0) endGame(world, 'lost', null);
  } else {
    // However it happened, the point goes to the other team.
    const other = 1 - ship.team;
    world.scores[other] = (world.scores[other] ?? 0) + 1;
  }
  if (!after) settleAftermath(world, own);
}

/**
 * Ends a duel once a team has enough points. Called after everything in a step has happened, so
 * that ships lost together all count and seat order never picks the winner. Level at or above the
 * target is a draw.
 */
export function decideDuel(world: World): void {
  if (world.level.mode !== 'duel') return;
  const target = world.ships.length > 2 ? TEAM_KILLS : DUEL_KILLS;
  const [first = 0, second = 0] = world.scores;
  if (Math.max(first, second) < target) return;
  endGame(world, 'won', first === second ? null : first > second ? 0 : 1);
}
