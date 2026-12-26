import { NO_INPUT } from '../types.ts';
import type { ShipInput } from '../types.ts';
import type { InputSource } from './source.ts';

/** Turns and buttons add up; the first heading that is set wins (the sim then ignores turn). */
export function mergeInputs(inputs: readonly ShipInput[]): ShipInput {
  const out: ShipInput = { ...NO_INPUT };
  for (const i of inputs) {
    out.turn += i.turn;
    out.heading ??= i.heading;
    out.thrust ||= i.thrust;
    out.fire ||= i.fire;
    out.bomb ||= i.bomb;
  }
  out.turn = Math.max(-1, Math.min(1, out.turn));
  return out;
}

export function combine(...sources: InputSource[]): InputSource {
  return {
    read: (player) => mergeInputs(sources.map((s) => s.read(player))),
    dispose: () => sources.forEach((s) => s.dispose()),
  };
}
