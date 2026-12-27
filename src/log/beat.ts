/** Sums up the frames of play, to be noted every few seconds. Costs a few sums a frame. */
export const BEAT_S = 5;
/** A frame longer than this is one the player sees. */
const SLOW_S = 0.05;

export interface Frames {
  fps: number;
  longestMs: number;
  over50ms: number;
}

export interface Beat {
  /** One frame, `seconds` after the last. */
  frame(seconds: number): void;
  /** Play has stopped: what was gathered is dropped. */
  reset(): void;
}

export function createBeat(emit: (frames: Frames) => void): Beat {
  let time = 0;
  let count = 0;
  let longest = 0;
  let slow = 0;
  const reset = () => {
    time = count = longest = slow = 0;
  };
  return {
    reset,
    frame(seconds) {
      time += seconds;
      count++;
      if (seconds > longest) longest = seconds;
      if (seconds > SLOW_S) slow++;
      if (time < BEAT_S) return;
      emit({
        fps: Math.round(count / time),
        longestMs: Math.round(longest * 1000),
        over50ms: slow,
      });
      reset();
    },
  };
}
