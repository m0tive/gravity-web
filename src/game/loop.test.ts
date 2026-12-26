import { describe, expect, it } from 'vitest';
import { DT } from './config.ts';
import { accumulate, MAX_STEPS, startLoop } from './loop.ts';

describe('accumulate', () => {
  it('takes one step per DT', () => {
    expect(accumulate(0, DT)).toEqual({ steps: 1, rest: 0 });
  });

  it('carries the remainder over', () => {
    const first = accumulate(0, DT * 0.6);
    expect(first.steps).toBe(0);
    const second = accumulate(first.rest, DT * 0.6);
    expect(second.steps).toBe(1);
    expect(second.rest).toBeCloseTo(DT * 0.2);
  });

  it('drops the excess after a stall', () => {
    const result = accumulate(0, 3 + DT / 2);
    expect(result.steps).toBe(MAX_STEPS);
    expect(result.rest).toBeLessThan(DT);
  });

  it('ignores time going backwards', () => {
    expect(accumulate(0, -1)).toEqual({ steps: 0, rest: 0 });
  });
});

function fakeFrames() {
  const queue = new Map<number, (time: number) => void>();
  let id = 0;
  return {
    queue,
    request: (callback: (time: number) => void) => {
      queue.set(++id, callback);
      return id;
    },
    cancel: (handle: number) => void queue.delete(handle),
    tick(time: number) {
      const callbacks = [...queue.values()];
      queue.clear();
      callbacks.forEach((callback) => callback(time));
    },
  };
}

describe('startLoop', () => {
  it('steps while running, only draws while stopped, and can be stopped', () => {
    const frames = fakeFrames();
    let running = true;
    let steps = 0;
    const drawn: number[] = [];
    const stop = startLoop(
      {
        running: () => running,
        step: () => void steps++,
        draw: (_alpha, frameDt) => void drawn.push(frameDt),
      },
      frames,
    );
    frames.tick(1000);
    frames.tick(1000 + 2000 * DT);
    expect(steps).toBe(2);

    running = false;
    frames.tick(5000);
    expect(steps).toBe(2);
    expect(drawn.at(-1)).toBe(0);

    // Time spent stopped is not caught up.
    running = true;
    frames.tick(5000 + 1000 * DT);
    expect(steps).toBe(3);

    stop();
    expect(frames.queue.size).toBe(0);
  });
});
