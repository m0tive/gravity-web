/**
 * A ShipInput in 16 bits. Bits 0 to 2 are thrust, fire and bomb; bit 3 says that the top 12 bits
 * are a heading (4096 steps a turn), else they are a turn of -127 to 127 steps, plus 127.
 */
import type { ShipInput } from '../types.ts';

const HEADINGS = 4096;
const HEADING_STEP = (Math.PI * 2) / HEADINGS;
const TURNS = 127;

/** No buttons, no turn. */
export const IDLE = TURNS << 4;

export function packInput({ turn, heading, thrust, fire, bomb }: ShipInput): number {
  const buttons = (thrust ? 1 : 0) | (fire ? 2 : 0) | (bomb ? 4 : 0);
  if (heading !== null && Number.isFinite(heading)) {
    const step = Math.round(heading / HEADING_STEP) % HEADINGS;
    return buttons | 8 | (((step + HEADINGS) % HEADINGS) << 4);
  }
  const held = Number.isFinite(turn) ? Math.min(1, Math.max(-1, turn)) : 0;
  return buttons | ((Math.round(held * TURNS) + TURNS) << 4);
}

export function unpackInput(code: number): ShipInput {
  const value = code >> 4;
  const aimed = (code & 8) !== 0;
  return {
    turn: aimed ? 0 : Math.min(1, (value - TURNS) / TURNS),
    heading: aimed ? (value > HEADINGS / 2 ? value - HEADINGS : value) * HEADING_STEP : null,
    thrust: (code & 1) !== 0,
    fire: (code & 2) !== 0,
    bomb: (code & 4) !== 0,
  };
}

/** The input as every phone will see it. The local sim must use this too. */
export const quantize = (input: ShipInput): ShipInput => unpackInput(packInput(input));
