import { DT } from './config.ts';

/** At most this many steps per drawn frame; anything beyond it is dropped, not caught up. */
export const MAX_STEPS = 5;

export interface Accumulated {
  steps: number;
  /** Time left over, less than one step. */
  rest: number;
}

/** Turn elapsed seconds into a whole number of fixed steps. */
export function accumulate(rest: number, elapsed: number): Accumulated {
  const total = rest + Math.max(0, elapsed);
  // The small margin stops 0.999999 of a step being held back by rounding.
  const whole = Math.floor(total / DT + 1e-6);
  const left = Math.max(0, total - whole * DT);
  return { steps: Math.min(whole, MAX_STEPS), rest: left };
}

/** Drawn frames are never closer than this on average. */
export const FRAME_MS = 1000 / 60;
/** How early a callback may come and still count. */
const SLACK_MS = 3;
/** A screen whose callbacks are this far apart shows about 60 a second or fewer: all are used. */
const SLOW_SCREEN_MS = 15.5;

/**
 * Caps frames at 60 a second on faster screens. Returns a function that takes the time of each
 * callback and says whether to use it. The remainder is carried, so that 90 Hz gives two frames in
 * three and not one in two, and a 60 Hz screen never loses one to jitter.
 */
export function createLimiter(): (time: number) => boolean {
  let due = -Infinity;
  let seen = -Infinity;
  return (time) => {
    const gap = time - seen;
    seen = time;
    const slow = gap >= SLOW_SCREEN_MS;
    if (!slow && time < due - SLACK_MS) return false;
    // Start afresh on a slow screen and after a stall.
    due = slow || time > due + FRAME_MS ? time + FRAME_MS : due + FRAME_MS;
    return true;
  };
}

export interface LoopOptions {
  /**
   * False while time stands still (briefing, pause, end screen). The loop then draws once and
   * sleeps until woken.
   */
  running(): boolean;
  step(): void;
  /** `alpha` is how far between the last two steps to draw; `frameDt` is 0 while stopped. */
  draw(alpha: number, frameDt: number): void;
}

export interface Frames {
  request(callback: (time: number) => void): number;
  cancel(handle: number): void;
}

const browserFrames: Frames = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

/** Call to stop for good. */
export interface Loop {
  (): void;
  /** Ask for frames again, after `frame` has said to sleep. */
  wake: () => void;
}

/**
 * Calls `frame` with the seconds since the last one, at most 60 times a second, until stopped. A
 * `frame` that returns false puts the loop to sleep until woken.
 */
export function startFrames(
  frame: (elapsed: number) => boolean | void,
  frames: Frames = browserFrames,
): Loop {
  let last: number | null = null;
  let stopped = false;
  /** The frame asked for, or null while asleep or inside one. */
  let handle: number | null = null;
  const due = createLimiter();

  const request = () => {
    handle = frames.request(next);
  };

  const next = (time: number) => {
    handle = null;
    if (stopped) return;
    if (!due(time)) return request();
    const elapsed = last === null ? 0 : Math.max(0, (time - last) / 1000);
    last = time;
    const goOn = frame(elapsed);
    // The frame may have stopped the loop, or woken it.
    if (stopped || handle !== null) return;
    if (goOn !== false) request();
    // Asleep. Time spent asleep is not caught up.
    else last = null;
  };
  request();

  const stop = () => {
    stopped = true;
    if (handle !== null) frames.cancel(handle);
  };
  const wake = () => {
    if (!stopped && handle === null) request();
  };
  return Object.assign(stop, { wake });
}

/** Fixed-step game loop, which sleeps while time stands still. */
export function startLoop(options: LoopOptions, frames: Frames = browserFrames): Loop {
  let rest = 0;
  return startFrames((elapsed) => {
    const running = options.running();
    if (running) {
      const next = accumulate(rest, elapsed);
      rest = next.rest;
      for (let i = 0; i < next.steps && options.running(); i++) options.step();
    }
    options.draw(rest / DT, running ? Math.min(elapsed, MAX_STEPS * DT) : 0);
    return options.running();
  }, frames);
}
