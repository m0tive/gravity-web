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

export interface LoopOptions {
  /** False while time stands still (briefing, pause). Drawing carries on. */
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

/** Calls `frame` with the seconds since the last one, until stopped. */
export function startFrames(
  frame: (elapsed: number) => void,
  frames: Frames = browserFrames,
): () => void {
  let last: number | null = null;
  let stopped = false;

  const next = (time: number) => {
    if (stopped) return;
    const elapsed = last === null ? 0 : Math.max(0, (time - last) / 1000);
    last = time;
    frame(elapsed);
    // The frame may have stopped the loop.
    if (!stopped) handle = frames.request(next);
  };
  let handle = frames.request(next);

  return () => {
    stopped = true;
    frames.cancel(handle);
  };
}

/** Fixed-step game loop. Returns a function that stops it. */
export function startLoop(options: LoopOptions, frames: Frames = browserFrames): () => void {
  let rest = 0;
  return startFrames((elapsed) => {
    const running = options.running();
    if (running) {
      const next = accumulate(rest, elapsed);
      rest = next.rest;
      for (let i = 0; i < next.steps && options.running(); i++) options.step();
    }
    options.draw(rest / DT, running ? Math.min(elapsed, MAX_STEPS * DT) : 0);
  }, frames);
}
