/** mm:ss.t, rounding down so that a clock never shows a time not yet reached. */
export function clockText(seconds: number): string {
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-6);
  const min = Math.floor(tenths / 600);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${String(min).padStart(2, '0')}:${rest}`;
}

/** A gauge as a whole percentage, showing 1 rather than 0 while anything is left. */
export function percent(value: number, full: number): number {
  return Math.ceil(Math.min(1, Math.max(0, value / full)) * 100);
}

export type Tone = 'green' | 'yellow' | 'red';

/** The shield bar's colour: yellow under half, red under a quarter. */
export function shieldTone(share: number): Tone {
  return share < 25 ? 'red' : share < 50 ? 'yellow' : 'green';
}

export interface Readout {
  text: string;
  tone: Tone;
}

/**
 * The speed and landing read-out. Below `safe` nothing hurts; below `max` only the legs can take
 * it.
 */
export function speedReadout(speed: number, safe: number, max: number): Readout {
  const whole = Math.round(speed);
  if (whole > max) return { text: `${whole} fast`, tone: 'red' };
  if (whole > safe) return { text: `${whole} ok to land`, tone: 'yellow' };
  return { text: `${whole} safe`, tone: 'green' };
}
