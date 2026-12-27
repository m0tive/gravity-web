/** Which ships get a view, and how it behaves. */
import type { Mode } from '../types.ts';

export interface ViewPlan {
  /** How the canvas is split and scaled. */
  layout: Mode;
  /** The seat each view follows. */
  seats: number[];
  /** Whether a view glides home once its ship is lost, or stays at the wreck until it is back. */
  glides: boolean;
}

/** Online, `own` is your seat: one view, as when flying alone. */
export function planViews(mode: Mode, own: number | null): ViewPlan {
  if (own !== null) return { layout: 'solo', seats: [own], glides: false };
  return { layout: mode, seats: mode === 'duel' ? [0, 1] : [0], glides: true };
}
