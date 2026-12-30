/**
 * Which events to play at once, and never twice.
 *
 * At once, from guesses (they may turn out not to have happened): shot, impact, bump, shipHit,
 * turretLost, chip, land, fuelLow. Held until the tick is confirmed: shipLost, respawn, end,
 * pickup, deliver.
 */
import type { GameEvent } from '../types.ts';

const HELD = new Set<GameEvent['type']>(['shipLost', 'respawn', 'end', 'pickup', 'deliver']);

export const isHeld = (event: GameEvent): boolean => HELD.has(event.type);

/** A replay may move an event by a few ticks and pixels and it is still the same one. */
const TICKS = 3;
const REACH = 24;

interface Played {
  key: string;
  tick: number;
  x: number;
  y: number;
  /** An event of the present timeline accounts for this one. */
  claimed: boolean;
}

function describe(event: GameEvent): Omit<Played, 'tick' | 'claimed'> {
  const parts = event as { type: string; kind?: string; owner?: number; player?: number };
  const at = event as { x?: number; y?: number };
  const key = [parts.type, parts.kind, parts.owner, parts.player].join(' ');
  return { key, x: at.x ?? 0, y: at.y ?? 0 };
}

export interface EventFilter {
  /** True if `event`, of the step from `tick`, has not been played yet. */
  isNew(event: GameEvent, tick: number): boolean;
  /** The ticks from `tick` on are about to be played again. */
  rewind(tick: number): void;
  /** Nothing before `tick` will be replayed. */
  forget(tick: number): void;
  size(): number;
}

export function createEventFilter(): EventFilter {
  let played: Played[] = [];
  return {
    isNew(event, tick) {
      const seen = describe(event);
      const old = played.find(
        (p) =>
          !p.claimed &&
          p.key === seen.key &&
          Math.abs(p.tick - tick) <= TICKS &&
          Math.abs(p.x - seen.x) <= REACH &&
          Math.abs(p.y - seen.y) <= REACH,
      );
      if (old) Object.assign(old, seen, { tick, claimed: true });
      else played.push({ ...seen, tick, claimed: true });
      return !old;
    },
    rewind(tick) {
      for (const p of played) if (p.tick >= tick) p.claimed = false;
    },
    forget(tick) {
      played = played.filter((p) => p.tick >= tick - TICKS);
    },
    size: () => played.length,
  };
}
