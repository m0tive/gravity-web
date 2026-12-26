/** Geometry of the floating stick, in CSS pixels. Screen space: x right, y down. */
export const STICK = {
  /** Closer to the base than this: no heading. */
  dead: 12,
  /** The drawn inner ring. Thrust starts just past it and stops just inside it. */
  inner: 38,
  thrustOn: 41,
  thrustOff: 35,
  /** The drawn outer ring. Beyond it the base follows the thumb. */
  outer: 62,
  /** The thumb must travel this far after landing before the stick does anything. */
  slop: 5,
} as const;

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Stick {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  /** False until the thumb has moved. */
  armed: boolean;
  /** 0 is up, clockwise positive; null in the dead zone. */
  heading: number | null;
  thrust: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
}

/** Keeps the outer ring around a base at (x, y) inside `b`. */
function clampBase(x: number, y: number, b: Bounds): { baseX: number; baseY: number } {
  const r = STICK.outer;
  return {
    baseX: clamp(x, b.left + r, b.right - r),
    baseY: clamp(y, b.top + r, b.bottom - r),
  };
}

export function startStick(x: number, y: number, bounds: Bounds): Stick {
  return {
    ...clampBase(x, y, bounds),
    x,
    y,
    startX: x,
    startY: y,
    armed: false,
    heading: null,
    thrust: false,
  };
}

export function moveStick(stick: Stick, x: number, y: number, bounds: Bounds): Stick {
  const armed = stick.armed || Math.hypot(x - stick.startX, y - stick.startY) >= STICK.slop;
  if (!armed) return { ...stick, x, y };

  let { baseX, baseY } = stick;
  let dx = x - baseX;
  let dy = y - baseY;
  let d = Math.hypot(dx, dy);
  if (d > STICK.outer) {
    const k = 1 - STICK.outer / d;
    ({ baseX, baseY } = clampBase(baseX + dx * k, baseY + dy * k, bounds));
    dx = x - baseX;
    dy = y - baseY;
    d = Math.hypot(dx, dy);
  }
  return {
    ...stick,
    baseX,
    baseY,
    x,
    y,
    armed,
    heading: d < STICK.dead ? null : Math.atan2(dx, -dy),
    thrust: d >= (stick.thrust ? STICK.thrustOff : STICK.thrustOn),
  };
}
