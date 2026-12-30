/**
 * Finding that phones have come apart, and who is right.
 *
 * Every phone sends the hash of each 30th confirmed tick. Once all still playing have sent theirs
 * for a tick and they differ, the largest group is right, or among equals the one with the lowest
 * seat (with two players, the lower seat). Its lowest seat sends its world to the others. Nothing
 * more is compared until those have said that they took it.
 */

/** Ticks between hashes: twice a second. */
export const HASH_EVERY = 30;

export interface Incident {
  tick: number;
  /** Who sends the world, and who needs it. */
  sender: number;
  losers: number[];
}

export interface Desync {
  note(seat: number, tick: number, hash: number): void;
  /** Says that `seat` has taken a world and stands by nothing up to `tick`. */
  repaired(seat: number, tick: number): void;
  /**
   * Compares what can be compared. Returns a new incident once; `live` are the seats playing.
   */
  check(live: readonly number[]): Incident | null;
  /** The one not yet repaired. */
  open(): Incident | null;
  /** The last tick before any mismatch on which all had the same hash, or 0. */
  agreed(): number;
  count(): number;
  size(): number;
}

export function createDesync(log: (line: string) => void): Desync {
  const hashes = new Map<number, Map<number, number>>();
  const repairs = new Map<number, number>();
  let done = -1;
  let agreed = 0;
  let incident: Incident | null = null;
  let count = 0;

  const drop = () => {
    for (const tick of hashes.keys()) if (tick <= done) hashes.delete(tick);
  };

  /** Ends the incident once every loser still there has its repair. */
  const settle = (live: readonly number[]) => {
    if (!incident) return;
    const { tick, losers } = incident;
    const waiting = losers.filter((s) => live.includes(s) && !((repairs.get(s) ?? -1) >= tick));
    if (waiting.length > 0) return;
    done = Math.max(done, ...losers.map((s) => repairs.get(s) ?? -1));
    incident = null;
    drop();
  };

  return {
    note(seat, tick, hash) {
      if (tick <= done || tick % HASH_EVERY !== 0) return;
      // Bounded even if someone never sends theirs.
      if (!hashes.has(tick) && hashes.size >= 64) hashes.delete(Math.min(...hashes.keys()));
      const at = hashes.get(tick) ?? new Map<number, number>();
      hashes.set(tick, at.set(seat, hash));
    },
    repaired(seat, tick) {
      repairs.set(seat, Math.max(tick, repairs.get(seat) ?? -1));
    },
    check(live) {
      settle(live);
      let found: Incident | null = null;
      for (const tick of [...hashes.keys()].sort((a, b) => a - b)) {
        if (incident || tick <= done) break;
        const at = hashes.get(tick);
        if (!at || !live.every((seat) => at.has(seat))) continue;
        const groups = new Map<number, number[]>();
        for (const seat of [...live].sort()) {
          const hash = at.get(seat)!;
          groups.set(hash, [...(groups.get(hash) ?? []), seat]);
        }
        done = tick;
        if (groups.size < 2) {
          if (count === 0) agreed = tick;
          continue;
        }
        const [right] = [...groups.values()].sort((a, b) => b.length - a.length || a[0]! - b[0]!);
        const losers = live.filter((seat) => !right!.includes(seat));
        count += 1;
        const said = live.map((seat) => `${seat}:${at.get(seat)!.toString(16)}`).join(' ');
        log(`out of step at tick ${tick}: ${said}`);
        incident = found = { tick, sender: right![0]!, losers };
        settle(live);
      }
      drop();
      return found;
    },
    open: () => incident,
    agreed: () => agreed,
    count: () => count,
    size: () => hashes.size,
  };
}
