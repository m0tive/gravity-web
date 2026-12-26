/**
 * The receiving side of a repair. A world is taken only for a mismatch this phone has seen itself,
 * only from the player whose world counts for it, only if this phone is one that differs, and only
 * once. It can get here before the mismatch is seen (with four players, the sender's world can
 * overtake a third player's hash), so one is held until then.
 */
import { DT, SHIP } from '../config.ts';
import type { WorldData } from '../sim/index.ts';
import type { World } from '../types.ts';
import { createJoiner, type Joiner } from './chunks.ts';
import type { Message } from './messages.ts';
import type { Incident } from './repair.ts';
import { isWorldData } from './snapshotCheck.ts';

/** A held world that no mismatch has claimed after this many confirmed ticks is dropped. */
const STALE = 600;
/** A ship can't be lost again sooner than this: the wait to respawn, then the grace. */
const LOSS_TICKS = Math.floor((SHIP.respawnDelay + SHIP.spawnGrace) / DT) - 2;

export interface Repair {
  data: WorldData;
  hash: number;
}

/** What is known here and now, to hold a world up against. */
export interface Here {
  you: number;
  open: Incident | null;
  confirmed: number;
  /** Ticks of this phone's own input: the sender can't have confirmed past what it got. */
  mine: number;
  /** The last tick on which every phone had the same world, and the score on it. */
  agreed: { tick: number; scores: readonly number[] };
  isGone(seat: number): boolean;
}

export interface RepairIn {
  part(from: number, message: Extract<Message, { k: 'snap' }>, open: Incident | null): void;
  /** The world to apply now, if there is one. */
  take(here: Here): Repair | null;
}

/** No more than each team's ships could have scored since the phones last agreed. */
function scoresFit(data: WorldData, { agreed }: Here): boolean {
  const most = (data.ships.length / 2) * (Math.floor((data.tick - agreed.tick) / LOSS_TICKS) + 1);
  return data.scores.every((score, team) => {
    const before = agreed.scores[team] ?? 0;
    return score >= before && score <= before + most;
  });
}

export function createRepairIn(world: World, you: number, log: (line: string) => void): RepairIn {
  /** One for each sender, so that nobody can break into another's parts. */
  const joiners: Joiner[] = world.ships.map(() => createJoiner());
  let held: (Repair & { from: number }) | null = null;
  let taken = false;

  return {
    part(from, { t, h, i, n, s }, open) {
      if (taken || (open && !open.losers.includes(you))) return;
      const text = joiners[from]!.add(from, t, i, n, s);
      if (text === null) return;
      let data: unknown = null;
      try {
        data = JSON.parse(text);
      } catch {
        // Left null, and refused below.
      }
      if (!isWorldData(data, world) || data.tick !== t) return log(`bad world from seat ${from}`);
      // Not to be pushed out by someone whose world does not count.
      if (open && from !== open.sender && held?.from === open.sender) return;
      held = { from, data, hash: h };
    },
    take(here) {
      if (!held) return null;
      const { open, confirmed } = here;
      if (!open) {
        if (confirmed > held.data.tick + STALE) held = null;
        return null;
      }
      if (!open.losers.includes(here.you)) held = null;
      // It may yet fall to the one who sent this, should the sender leave.
      if (!held || held.from !== open.sender) return null;
      const { from, data, hash } = held;
      held = null;
      const sound =
        data.tick >= open.tick &&
        data.tick <= here.mine &&
        data.ships.every((ship, seat) => ship.lives !== 0 || here.isGone(seat)) &&
        scoresFit(data, here);
      if (!sound) {
        log(`bad world from seat ${from}`);
        return null;
      }
      taken = true;
      return { data, hash };
    },
  };
}
