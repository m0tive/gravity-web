import { CRASH, DUEL_KILLS, SHIP } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { digCircle } from './terrain.ts';
import { dropUnmountedTurrets } from './turrets.ts';

/** Takes shield off a ship. Does nothing during grace or once the game is over. */
export function damageShip(world: World, ship: Ship, amount: number): boolean {
  if (!ship.alive || ship.grace > 0 || world.status !== 'playing' || !(amount > 0)) return false;
  ship.shield = Math.max(0, ship.shield - amount);
  if (ship.shield <= 0) loseShip(world, ship);
  return true;
}

export function endGame(world: World, status: 'won' | 'lost', winner: number | null): void {
  if (world.status !== 'playing') return;
  world.status = status;
  world.winner = winner;
  world.events.push({ type: 'end', status, winner });
}

export function loseShip(world: World, ship: Ship): void {
  if (!ship.alive || world.status !== 'playing') return;
  ship.alive = false;
  ship.shield = 0;
  ship.respawnIn = SHIP.respawnDelay;
  ship.vx = 0;
  ship.vy = 0;
  ship.thrusting = false;
  ship.landed = false;
  ship.landedOn = null;
  ship.cargo = 0;
  world.events.push({ type: 'shipLost', player: ship.player, x: ship.x, y: ship.y });
  if (digCircle(world.level.terrain, ship.x, ship.y, CRASH.lostCrater)) dropUnmountedTurrets(world);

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
    if (!other) return;
    other.kills += 1;
    if (other.kills >= DUEL_KILLS) endGame(world, 'won', other.player);
  }
}
