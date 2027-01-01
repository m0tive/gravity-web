import { HEAVY_POD, POD_RADIUS, SHIP } from '../config.ts';
import type { Ship, World } from '../types.ts';
import { endGame } from './damage.ts';
import { hypot } from './math.ts';

/** Each waiting pod goes to the nearest ship in reach; level distances take turns. */
export function pickUpPods(world: World, ships: readonly Ship[]): void {
  if (world.status !== 'playing') return;
  const reach = SHIP.radius + POD_RADIUS;
  for (const [i, pod] of world.pods.entries()) {
    if (pod.state !== 'waiting') continue;
    let best = reach;
    let nearest: Ship[] = [];
    for (const ship of ships) {
      const distance = hypot(pod.x - ship.x, pod.y - ship.y);
      if (!ship.alive || distance > best) continue;
      if (distance < best) nearest = [];
      best = distance;
      nearest.push(ship);
    }
    const ship = nearest[world.tick % nearest.length];
    if (!ship) continue;
    pod.state = 'carried';
    pod.carrier = ship.player;
    ship.cargo += world.level.pods[i]?.heavy ? HEAVY_POD : 1;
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
