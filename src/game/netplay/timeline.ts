/** The world as it is stepped, rewound and played again. `world.tick` is where it has got to. */
import {
  hashWorld,
  leaveShip,
  restoreState,
  saveState,
  stepWorld,
  type SavedState,
} from '../sim/index.ts';
import { NO_INPUT, type GameEvent, type World } from '../types.ts';
import { createEventFilter, isHeld } from './events.ts';
import { unpackInput } from './input.ts';
import { RING, type InputLog } from './inputLog.ts';

interface Save {
  state: SavedState;
  /** The hash of the cells dug by then. */
  dug: number;
}

export interface Timeline {
  /** Steps one tick with the inputs known or guessed. */
  step(): void;
  /**
   * Goes back to `tick`, or as near as there are saves for, and plays forward to where it was.
   * Returns the ticks played again. `back` is called while it is there.
   */
  rewind(tick: number, back?: () => void): number;
  /** The first tick from `from` on which `seat` was not stepped with what is now known. */
  firstWrong(seat: number, from: number): number | null;
  /** The player is out from the step of `tick` on. */
  leave(seat: number, tick: number): void;
  /** Everything before `tick` is certain: hands out the held events and drops old saves. */
  confirm(tick: number): void;
  /** The hash of the state at a tick not before the last confirmed. */
  hashAt(tick: number): number | null;
  statusAt(tick: number): World['status'];
  /** A copy of the score at a tick not before the last confirmed. */
  scoresAt(tick: number): number[];
  /** The world was replaced by a repair: what was saved is no use. */
  reset(): void;
  /** Events to play now, since the last call. */
  take(): GameEvent[];
  /** The tick on which the game ended, once confirmed. */
  endedAt(): number | null;
  /** How much is being held, for watching memory. */
  held(): number;
}

export function createTimeline(world: World, inputs: InputLog): Timeline {
  const saves = new Map<number, Save>();
  const waiting = new Map<number, GameEvent[]>();
  const used = world.ships.map(() => new Uint16Array(RING));
  const leaves = new Map<number, number>();
  const filter = createEventFilter();
  let out: GameEvent[] = [];
  /** Ticks before this have had their held events handed out. */
  let given = world.tick;
  let ended: number | null = null;

  function step(): void {
    const tick = world.tick;
    saves.set(tick, { state: saveState(world), dug: world.level.terrain.log!.hash });
    world.events = [];
    for (const [seat, at] of leaves) if (at === tick) leaveShip(world, seat);
    const early = world.events;
    stepWorld(
      world,
      used.map((ring, seat) => {
        const code = inputs.get(seat, tick);
        ring[tick % RING] = code;
        return unpackInput(code);
      }),
    );
    const held: GameEvent[] = [];
    for (const event of [...early, ...world.events]) {
      if (isHeld(event)) held.push(event);
      else if (filter.isNew(event, tick)) out.push(event);
    }
    waiting.set(tick, held);
    world.events = [];
  }

  function stateAt(tick: number): World | null {
    if (tick === world.tick) return world;
    const save = saves.get(tick);
    if (!save) return null;
    // hashWorld and the status need nothing of the level but the hash of the dug cells.
    const level = { terrain: { log: { hash: save.dug } } };
    return { ...save.state, level } as unknown as World;
  }

  return {
    step,
    rewind(tick, back) {
      const target = world.tick;
      let from = tick;
      while (from < target && !saves.has(from)) from++;
      if (from >= target) return 0;
      filter.rewind(from);
      restoreState(world, saves.get(from)!.state);
      back?.();
      while (world.tick < target) step();
      return target - from;
    },
    firstWrong(seat, from) {
      for (let t = from; t < world.tick; t++) {
        if (used[seat]![t % RING] !== inputs.get(seat, t)) return t;
      }
      return null;
    },
    leave(seat, tick) {
      leaves.set(seat, tick);
    },
    confirm(tick) {
      for (; given < tick; given++) {
        for (const event of waiting.get(given) ?? []) {
          if (event.type === 'end') ended = given + 1;
          out.push(event);
        }
        waiting.delete(given);
      }
      for (const old of saves.keys()) if (old < tick) saves.delete(old);
      filter.forget(tick);
    },
    hashAt(tick) {
      const state = stateAt(tick);
      return state && hashWorld(state);
    },
    statusAt: (tick) => (stateAt(tick) ?? world).status,
    scoresAt: (tick) => [...(stateAt(tick) ?? world).scores],
    reset() {
      saves.clear();
      waiting.clear();
      filter.rewind(world.tick);
      given = world.tick;
    },
    take() {
      const events = out;
      out = [];
      return events;
    },
    endedAt: () => ended,
    held: () => saves.size + waiting.size + filter.size(),
  };
}

/** For the ticks after the end, which nobody needs to agree on. */
export function stepOn(world: World): GameEvent[] {
  stepWorld(
    world,
    world.ships.map(() => NO_INPUT),
  );
  const { events } = world;
  world.events = [];
  return events;
}
