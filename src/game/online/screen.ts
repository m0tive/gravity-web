/** What lies over the cave: from the netplay's status, who is left, and how long it has been so. */
import type { NetStatus } from '../netplay/index.ts';

export type Ending = 'win' | 'lose' | 'draw' | 'left' | 'lost-here' | 'away';

export type Screen =
  /** `n` is 0 before the time to start is agreed. */
  | { kind: 'count'; n: number }
  | { kind: 'play' }
  | { kind: 'waiting' }
  | { kind: 'repair' }
  | { kind: 'broken'; why: string }
  | { kind: 'end'; ending: Ending };

export interface Facts {
  status: Pick<NetStatus, 'phase' | 'startsIn' | 'reason' | 'result'>;
  /** Your team's number. */
  team: number;
  /** Nobody else is left in the room. */
  alone: boolean;
  /** It is this phone that dropped out. */
  cutOff: boolean;
  /** This phone was hidden for too long. */
  away: boolean;
}

/** A wait, a repair or a slow countdown shorter than this goes unsaid. */
export const WAIT_MS = 500;
export const REPAIR_MS = 2000;
export const AGREE_MS = 2500;
/** The explosion is seen before the result. */
export const END_MS = 1200;

const BROKEN = "The two phones fell out of step, so the match can't go on.";

export function createScreens(): (facts: Facts, now: number) => Screen {
  let held = '';
  let since = 0;
  let last: Screen = { kind: 'count', n: 0 };
  /** True once `key` has been so for `ms`. */
  const lasted = (key: string, ms: number, now: number) => {
    if (key !== held) [held, since] = [key, now];
    return now - since >= ms;
  };

  const next = ({ status, team, alone, cutOff, away }: Facts, now: number): Screen => {
    if (away) return { kind: 'end', ending: 'away' };
    const { result, reason, phase } = status;
    // Played to its end, not won because the other side went.
    if (result && !reason) {
      if (last.kind !== 'end' && !lasted('over', END_MS, now)) return { kind: 'play' };
      const { winner } = result;
      return { kind: 'end', ending: winner === null ? 'draw' : winner === team ? 'win' : 'lose' };
    }
    if (alone || result) return { kind: 'end', ending: cutOff ? 'lost-here' : 'left' };
    if (phase === 'broken') {
      if (reason?.startsWith('cut off')) return { kind: 'end', ending: 'lost-here' };
      return { kind: 'broken', why: BROKEN };
    }
    if (phase === 'counting') {
      if (status.startsIn > 0) return { kind: 'count', n: status.startsIn };
      return lasted('agree', AGREE_MS, now) ? { kind: 'waiting' } : { kind: 'count', n: 0 };
    }
    if (phase === 'waiting') {
      return lasted('waiting', WAIT_MS, now) ? { kind: 'waiting' } : { kind: 'play' };
    }
    if (phase === 'out-of-step') {
      return lasted('repair', REPAIR_MS, now) ? { kind: 'repair' } : { kind: 'play' };
    }
    held = '';
    return { kind: 'play' };
  };

  return (facts, now) => (last = next(facts, now));
}
