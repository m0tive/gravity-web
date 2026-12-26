import { POD_RADIUS, SHIP } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { endGame } from './damage.ts';

export function pickUpPods(world: World, ship: Ship): void {
  if (!ship.alive || world.status !== 'playing') return;
  const reach = SHIP.radius + POD_RADIUS;
  for (const pod of world.pods) {
    if (pod.state !== 'waiting' || Math.hypot(pod.x - ship.x, pod.y - ship.y) > reach) continue;
    pod.state = 'carried';
    pod.carrier = ship.player;
    ship.cargo += 1;
    world.events.push({ type: 'pickup', player: ship.player, x: pod.x, y: pod.y });
  }
}

/** Solo: unload at the home pad, and win once every pod is home. */
export function deliverPods(world: World, ship: Ship): void {
  if (world.level.mode !== 'solo' || world.status !== 'playing' || ship.cargo === 0) return;
  let count = 0;
  for (const pod of world.pods) {
    if (pod.state !== 'carried' || pod.carrier !== ship.player) continue;
    pod.state = 'delivered';
    pod.carrier = null;
    count += 1;
  }
  ship.cargo = 0;
  world.events.push({ type: 'deliver', player: ship.player, count, x: ship.x, y: ship.y });
  if (world.pods.every((pod) => pod.state === 'delivered')) endGame(world, 'won', null);
}
