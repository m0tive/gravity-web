/** Ships digging the same ground at once: seats, sides and rewinding must not matter. */
import { expect, test } from 'vitest';
import { FRAGMENT, SHIP } from '../config.ts';
import { Material, type ShipInput, type World } from '../types.ts';
import {
  createWorld,
  hashWorld,
  restoreState,
  saveState,
  startRecording,
  stepWorld,
} from './index.ts';
import { randomPilots } from './known.ts';
import { box, fill, place } from './testing.ts';

const WIDTH = 400;
/** Two from each side, into the same block of dirt and each other's tunnels. */
const STARTS = [
  { x: 85, y: 150, vx: 90, angle: Math.PI / 2 },
  { x: 315, y: 150, vx: -90, angle: -Math.PI / 2 },
  { x: 88, y: 158, vx: 70, angle: Math.PI / 2 },
  { x: 312, y: 158, vx: -70, angle: -Math.PI / 2 },
];

function start(players: number, seats: readonly number[], flip: boolean): World {
  const level = box(WIDTH, 300, {
    mode: 'duel',
    starts: [
      { x: 40, y: 40 },
      { x: 360, y: 40 },
    ],
  });
  fill(level, 100, 80, 200, 220, Material.Dirt);
  const world = createWorld(level, 3, players);
  startRecording(world);
  seats.slice(0, players).forEach((from, seat) => {
    const at = STARTS[from]!;
    const ship = place(world, flip ? WIDTH - at.x : at.x, at.y, flip ? -at.vx : at.vx, 0, seat);
    ship.angle = flip ? -at.angle : at.angle;
  });
  return world;
}

const mirror = (input: ShipInput): ShipInput => ({
  ...input,
  turn: -input.turn,
  heading: input.heading === null ? null : -input.heading,
});

/** Thumbs that mostly push on, so that there is much digging. */
function thumbs(players: number) {
  const random = randomPilots(9, players);
  let tick = 0;
  return () => {
    const push = tick++ % 80 < 60;
    return random().map((input) => ({ ...input, bomb: false, thrust: push || input.thrust }));
  };
}

const flat = (world: World) =>
  world.ships.map((s) => [s.x, s.y, s.vx, s.vy, s.shield, s.alive, s.carved] as const);

test.each([2, 4])('%i ships digging: seats swapped and mirrored come out the same', (players) => {
  const max = FRAGMENT.max;
  const delay = SHIP.respawnDelay;
  // Explosions throw fragments at random angles, which no mirror can follow. A lost ship stays
  // lost: a new one would start on its team's side, not the side it flew from.
  Object.assign(FRAGMENT, { max: 0 });
  Object.assign(SHIP, { respawnDelay: 1e9 });
  try {
    const order = [0, 1, 2, 3];
    const a = start(players, order, false);
    // Seat i here flies what seat swap[i] flies there.
    const swap = players === 2 ? [1, 0] : [3, 2, 1, 0];
    const b = start(players, swap, false);
    const m = start(players, order, true);
    const pilots = thumbs(players);
    for (let tick = 0; tick < 500; tick++) {
      const inputs = pilots();
      stepWorld(a, inputs);
      stepWorld(
        b,
        swap.slice(0, players).map((i) => inputs[i]!),
      );
      stepWorld(m, inputs.map(mirror));
      const ships = flat(a);
      expect(flat(b), `tick ${tick}`).toEqual(swap.slice(0, players).map((i) => ships[i]));
      expect(b.level.terrain.log!.hash).toBe(a.level.terrain.log!.hash);
      flat(m).forEach(([x, y, vx, vy, shield, alive], i) => {
        expect(WIDTH - x, `tick ${tick}`).toBeCloseTo(ships[i]![0], 6);
        expect([y, -vx, vy, shield].map((v) => v.toFixed(6))).toEqual(
          ships[i]!.slice(1, 5).map((v) => (v as number).toFixed(6)),
        );
        expect(alive).toBe(ships[i]![5]);
      });
      // Comparing the whole map is slow: now and then will do.
      if (tick % 50 !== 49) continue;
      expect(b.level.terrain.cells).toEqual(a.level.terrain.cells);
      const { cells } = a.level.terrain;
      const odd = cells.findIndex((v, i) => {
        const x = i % WIDTH;
        return v !== m.level.terrain.cells[i - x + WIDTH - 1 - x];
      });
      expect(odd, `tick ${tick}`).toBe(-1);
    }
    expect(a.level.terrain.log!.cells.length).toBeGreaterThan(1000);
    expect(new Set(a.level.terrain.log!.cells).size).toBe(a.level.terrain.log!.cells.length);
  } finally {
    Object.assign(FRAGMENT, { max });
    Object.assign(SHIP, { respawnDelay: delay });
  }
});

test('two that cut the same cells in one step both pay for them', () => {
  const world = start(2, [0, 0], false);
  for (let i = 0; i < 40; i++) {
    // Kept on the very same spot.
    Object.assign(world.ships[1]!, { ...world.ships[0]!, player: 1, team: 1 });
    stepWorld(world, []);
    expect(world.ships[1]!.shield).toBe(world.ships[0]!.shield);
  }
  expect(world.ships[0]!.shield).toBeLessThan(100);
});

test('rewinding in the middle of digging gives the same ground and hash again', () => {
  const world = start(4, [0, 1, 2, 3], false);
  const pilots = thumbs(4);
  const inputs = Array.from({ length: 200 }, pilots);
  inputs.slice(0, 40).forEach((i) => stepWorld(world, i));
  const saved = saveState(world);
  const dug = world.level.terrain.log!.cells.length;
  inputs.slice(40).forEach((i) => stepWorld(world, i));
  const hash = hashWorld(world);
  const cells = world.level.terrain.cells.slice();
  expect(world.level.terrain.log!.cells.length).toBeGreaterThan(dug + 200);
  restoreState(world, saved);
  inputs.slice(40).forEach((i) => stepWorld(world, i));
  expect(hashWorld(world)).toBe(hash);
  expect(world.level.terrain.cells).toEqual(cells);
});
