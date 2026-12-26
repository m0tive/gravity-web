export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The same angle in [-PI, PI). */
export const wrapAngle = (a: number): number => a - TAU * Math.floor((a + Math.PI) / TAU);

/** Move `from` towards `to` by at most `step`, without overshooting. */
export const approach = (from: number, to: number, step: number): number =>
  from + clamp(to - from, -step, step);
