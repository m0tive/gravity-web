/**
 * Agreeing when a player who has gone stops flying, with nobody in charge.
 *
 * A phone that learns of a loss stops listening to that player and tells everyone its "view": who
 * is gone, and how many ticks of their input it has (with those inputs). A report that names
 * someone new makes its reader add them and report again. Once a phone holds reports with exactly
 * its own view from everyone still there, it takes the largest count: the player is out from that
 * tick, and the inputs before it come from whoever had them. Everyone who decides for a view
 * works from the same reports, its own as sent. A decision already made is carried in later
 * reports and taken over, so that a phone disappearing half way changes nothing. With two players
 * there is nobody to ask, and it is decided at once.
 *
 * No phone can have confirmed past the tick agreed, as it takes no more of that player's input
 * after sending its count.
 */
import type { InputLog } from './inputLog.ts';
import type { GoneEntry } from './messages.ts';

/** More than one phone can ever be ahead of another. */
const SHARED = 96;

export interface Leaving {
  isGone(this: void, seat: number): boolean;
  /** Gone, and the tick they left on is agreed. */
  isSettled(seat: number): boolean;
  /** Seats lost so far. */
  list(): number[];
  /** Adds lost seats, and returns the report to send if that is news. */
  lose(seats: readonly number[]): GoneEntry[] | null;
  /** A report from `from`; returns one to send back if it named someone new. */
  report(from: number, entries: GoneEntry[]): GoneEntry[] | null;
  /** If all the reports are in, calls `out` for each player newly agreed. */
  decide(out: (seat: number, tick: number, codes: number[]) => void): void;
}

export function createLeaving(me: number, seats: number, inputs: InputLog): Leaving {
  const gone = new Set<number>();
  const decided = new Map<number, number>();
  /** The latest report from each seat, this one's own included. */
  const reports = new Map<number, GoneEntry[]>();

  const entry = (seat: number): GoneEntry => {
    const cut = decided.get(seat);
    const have = cut ?? inputs.known(seat);
    const codes: number[] = [];
    for (let t = Math.max(0, have - SHARED); t < have; t++) codes.push(inputs.get(seat, t));
    return { seat, have, decided: cut !== undefined, codes };
  };

  const lose = (lost: readonly number[]) => {
    const news = lost.filter((s) => s !== me && s < seats && !gone.has(s));
    if (news.length === 0) return null;
    for (const seat of news) gone.add(seat);
    const mine = [...gone].sort().map(entry);
    reports.set(me, mine);
    return mine;
  };

  const sameView = (entries: GoneEntry[]) =>
    entries.length === gone.size && entries.every((e) => gone.has(e.seat));

  return {
    isGone: (seat) => gone.has(seat),
    isSettled: (seat) => decided.has(seat),
    list: () => [...gone].sort(),
    lose,
    report(from, entries) {
      reports.set(from, entries);
      return lose(entries.map((e) => e.seat));
    },
    decide(out) {
      const open = [...gone].filter((seat) => !decided.has(seat));
      if (open.length === 0) return;
      const views: GoneEntry[][] = [];
      for (let seat = 0; seat < seats; seat++) {
        if (gone.has(seat)) continue;
        const view = reports.get(seat);
        if (!view || !sameView(view)) return;
        views.push(view);
      }
      for (const seat of open) {
        const said = views.map((view) => view.find((e) => e.seat === seat)!);
        const tick = said.find((e) => e.decided)?.have ?? Math.max(...said.map((e) => e.have));
        const from = inputs.known(seat);
        const full = said.find((e) => e.have === tick);
        const missing = Math.max(0, tick - from);
        decided.set(seat, tick);
        out(seat, tick, missing && full ? full.codes.slice(-missing) : []);
      }
    },
  };
}
