/** Every seat's buttons for the recent ticks, in rings, so that memory never grows. */
import { IDLE } from './input.ts';

export const RING = 512;

export interface InputLog {
  /** Ticks of this seat's input known, without a gap, from the start. */
  known(seat: number): number;
  add(seat: number, code: number): void;
  /** The real input if known, else a guess: the last one known, held. */
  get(seat: number, tick: number): number;
}

export function createInputLog(seats: number, delay: number): InputLog {
  const rings = Array.from({ length: seats }, () => new Uint16Array(RING).fill(IDLE));
  // Nobody can have pressed anything for the first `delay` ticks.
  const known: number[] = Array.from({ length: seats }, () => delay);
  return {
    known: (seat) => known[seat]!,
    add(seat, code) {
      rings[seat]![known[seat]! % RING] = code;
      known[seat]! += 1;
    },
    get(seat, tick) {
      const at = Math.min(tick, known[seat]! - 1);
      return at < 0 ? IDLE : rings[seat]![at % RING]!;
    },
  };
}
