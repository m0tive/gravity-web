import type { ShipInput } from '../types.ts';

export interface InputSource {
  /** What `player` is asking for at this sim step. Reading consumes quick taps. */
  read(player: number): ShipInput;
  dispose(): void;
}
