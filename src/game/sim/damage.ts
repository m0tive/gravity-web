import { CRASH, DUEL_KILLS, SHIP } from '../config.ts';
import type { LossCause, Ship, World } from '../types.ts';
import { throwFragments } from './fragments.ts';
import { digCircle } from './terrain.ts';
import { dropUnmountedTurrets } from './turrets.ts';

/** Takes shield off a ship. Does nothing during grace or once the game is over. */
export function damageShip(world: World, ship: Ship, amount: number, cause: LossCause): boolean {
  if (!ship.alive || ship.grace > 0 || world.status !== 'playing' || !(amount > 0)) return false;
  ship.shield = Math.max(0, ship.shield - amount);
  if (ship.shield <= 0) loseShip(world, ship, cause);
  return true;
}

export function endGame(world: World, status: 'won' | 'lost', winner: number | null): void {
  if (world.status !== 'playing') return;
  world.status = status;
  world.winner = winner;
  world.events.push({ type: 'end', status, winner });
}

export function loseShip(world: World, ship: Ship, cause: LossCause): void {
  if (!ship.alive || world.status !== 'playing') return;
  ship.alive = false;
  ship.shield = 0;
  ship.respawnIn = SHIP.respawnDelay;
  const { vx, vy } = ship;
  ship.vx = 0;
  ship.vy = 0;
  ship.thrusting = false;
  ship.landed = false;
  ship.landedOn = null;
  ship.cargo = 0;
  const dug = digCircle(world.level.terrain, ship.x, ship.y, CRASH.lostCrater);
  world.events.push({ type: 'shipLost', player: ship.player, x: ship.x, y: ship.y, dug, cause });
  throwFragments(world, 'ship', ship.x, ship.y, vx, vy);
  if (dug) dropUnmountedTurrets(world);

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

  if (world.level.mode === 'solo') {
    ship.lives -= 1;
    if (ship.lives <= 0) endGame(world, 'lost', null);
  } else {
    // However it happened, the point goes to the opponent.
    const other = world.ships.find((s) => s.player !== ship.player);
    if (other) other.kills += 1;
  }
}

/**
 * Ends a duel once somebody has enough kills. Called after everything in a step has happened, so
 * that two ships lost together both count and player order never picks the winner. Level at the
 * target is a draw.
 */
export function decideDuel(world: World): void {
  if (world.level.mode !== 'duel') return;
  const best = Math.max(...world.ships.map((s) => s.kills));
  if (best < DUEL_KILLS) return;
  const [leader, tied] = world.ships.filter((s) => s.kills === best);
  endGame(world, 'won', leader && !tied ? leader.player : null);
}
