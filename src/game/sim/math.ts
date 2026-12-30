/**
 * The sim's own maths. Browsers disagree in the last digit of Math.sin and friends, which in a
 * rollback game soon means two different matches. These use only + - * /, rounding and sqrt, which
 * every engine must get exactly right. Accurate to better than 1e-9.
 */
export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The same angle in [-PI, PI). */
export const wrapAngle = (a: number): number => a - TAU * Math.floor((a + Math.PI) / TAU);

/** Move `from` towards `to` by at most `step`, without overshooting. */
export const approach = (from: number, to: number, step: number): number =>
  from + clamp(to - from, -step, step);

const HALF_PI = Math.PI / 2;
/** PI / 2 in two parts, so that taking away many quarter turns loses nothing. */
const HALF_PI_HIGH = 1.5707963267341256;
const HALF_PI_LOW = 6.077100506506192e-11;

/** Taylor series, for |x| up to about PI / 4. */
function sinSeries(x: number): number {
  const q = x * x;
  let p = -1 / 1307674368000;
  p = p * q + 1 / 6227020800;
  p = p * q - 1 / 39916800;
  p = p * q + 1 / 362880;
  p = p * q - 1 / 5040;
  p = p * q + 1 / 120;
  p = p * q - 1 / 6;
  return x + x * q * p;
}

function cosSeries(x: number): number {
  const q = x * x;
  let p = -1 / 87178291200;
  p = p * q + 1 / 479001600;
  p = p * q - 1 / 3628800;
  p = p * q + 1 / 40320;
  p = p * q - 1 / 720;
  p = p * q + 1 / 24;
  p = p * q - 1 / 2;
  return 1 + q * p;
}

/** sin(x + shift quarter turns), for x >= 0. */
function quarterSin(x: number, shift: number): number {
  const turns = Math.floor(x / HALF_PI + 0.5);
  const r = x - turns * HALF_PI_HIGH - turns * HALF_PI_LOW;
  const quadrant = (turns + shift) % 4;
  if (quadrant === 0) return sinSeries(r);
  if (quadrant === 1) return cosSeries(r);
  return quadrant === 2 ? -sinSeries(r) : -cosSeries(r);
}

/** Exactly odd: sin(-x) === -sin(x). */
export const sin = (x: number): number => (x < 0 ? -quarterSin(-x, 0) : quarterSin(x, 0));

/** Exactly even: cos(-x) === cos(x). */
export const cos = (x: number): number => quarterSin(Math.abs(x), 1);

/** atan of z in [0, 1]: halve the angle three times, then a short series. */
function atanUnit(z: number): number {
  for (let i = 0; i < 3; i++) z = z / (1 + Math.sqrt(1 + z * z));
  const q = z * z;
  let p = -1 / 11;
  p = p * q + 1 / 9;
  p = p * q - 1 / 7;
  p = p * q + 1 / 5;
  p = p * q - 1 / 3;
  return 8 * (z + z * q * p);
}

/** Like Math.atan2 for finite numbers (a zero of either sign counts as plus zero). */
export function atan2(y: number, x: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? atanUnit(ay / ax) : HALF_PI - atanUnit(ax / ay);
  if (x < 0) a = Math.PI - a;
  return y < 0 ? -a : a;
}

export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y);
