import { NO_INPUT, type ShipInput, type World } from '../types.ts';
import { decideDuel, newAftermath, settleAftermath } from './damage.ts';
import { stepFragments } from './fragments.ts';
import { pickUpPods } from './pods.ts';
import { collideShips } from './shipCollisions.ts';
import { applyKnocks, checkStranded, fire, flyShip, respawn, scrape, service } from './ship.ts';
import { stepShots } from './shots.ts';
import { stepTurrets } from './turrets.ts';

/** Where everything was, for drawing between steps. */
function rememberPositions(world: World): void {
  for (const ship of world.ships) {
    ship.prevX = ship.x;
    ship.prevY = ship.y;
    ship.prevAngle = ship.angle;
  }
  for (const shot of world.shots) {
    shot.prevX = shot.x;
    shot.prevY = shot.y;
  }
  for (const fragment of world.fragments) {
    fragment.prevX = fragment.x;
    fragment.prevY = fragment.y;
  }
}

/**
 * Every ship goes through one phase before any goes on to the next, so that seat order never
 * matters. A ship that respawns does nothing more until the next step.
 */
function stepShips(world: World, inputs: readonly ShipInput[]) {
  const input = (player: number) => inputs[player] ?? NO_INPUT;
  const acting = world.ships.filter((ship) => ship.alive);
  respawn(world);
  applyKnocks(
    world,
    acting.map((ship) => ({ ship, knock: flyShip(world, ship, input(ship.player)) })),
  );
  collideShips(world);

  const after = newAftermath();
  for (const ship of acting) {
    if (ship.alive && ship.landedOn !== null) service(world, ship);
    else if (ship.alive) scrape(world, ship, after);
    if (ship.alive) checkStranded(world, ship, after);
  }
  settleAftermath(world, after);
  pickUpPods(world, acting);
  return acting.flatMap((ship) => fire(world, ship, input(ship.player)));
}

/** Advances the world by one DT. `inputs` is indexed by player. */
export function stepWorld(world: World, inputs: readonly ShipInput[]): void {
  world.events = [];
  world.tick += 1;
  rememberPositions(world);
  stepShots(world, stepShips(world, inputs));
  stepTurrets(world);
  stepFragments(world);
  decideDuel(world);
}
