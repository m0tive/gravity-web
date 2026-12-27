import { describe, expect, it } from 'vitest';
import { DT } from './config.ts';
import { accumulate, createLimiter, MAX_STEPS, startFrames, startLoop } from './loop.ts';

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
  function counting(frames = fakeFrames()) {
    const seen = { running: true, steps: 0, drawn: [] as number[], frames };
    const loop = startLoop(
      {
        running: () => seen.running,
        step: () => void seen.steps++,
        draw: (_alpha, frameDt) => void seen.drawn.push(frameDt),
      },
      frames,
    );
    return Object.assign(seen, { loop });
  }

  it('steps while running and can be stopped', () => {
    const game = counting();
    game.frames.tick(1000);
    game.frames.tick(1000 + 2000 * DT);
    expect(game.steps).toBe(2);
    game.loop();
    expect(game.frames.queue.size).toBe(0);
    game.loop.wake();
    expect(game.frames.queue.size).toBe(0);
  });

  it('draws once and asks for no frame while stopped', () => {
    const game = counting();
    game.frames.tick(1000);
    game.frames.tick(1000 + 1000 * DT);
    game.running = false;
    game.frames.tick(1000 + 2000 * DT);
    expect(game.drawn).toHaveLength(3);
    expect(game.drawn.at(-1)).toBe(0);
    expect(game.frames.queue.size).toBe(0);

    // Woken for a change on screen: one frame, then asleep again.
    game.loop.wake();
    game.loop.wake();
    expect(game.frames.queue.size).toBe(1);
    game.frames.tick(3000);
    expect(game.drawn).toHaveLength(4);
    expect(game.frames.queue.size).toBe(0);
    expect(game.steps).toBe(1);

    // Time spent asleep is not caught up.
    game.running = true;
    game.loop.wake();
    game.frames.tick(9000);
    expect(game.steps).toBe(1);
    game.frames.tick(9000 + 1000 * DT);
    expect(game.steps).toBe(2);
  });

  it('sleeps after a step that ends the game, and stays stopped if a step stops it', () => {
    const frames = fakeFrames();
    let running = true;
    let draws = 0;
    let quit = false;
    const loop = startLoop(
      {
        running: () => running,
        step: () => {
          running = false;
          if (quit) loop();
          else loop.wake();
        },
        draw: () => void draws++,
      },
      frames,
    );
    frames.tick(1000);
    frames.tick(1020);
    // The wake asked for during the step costs one more frame.
    frames.tick(1040);
    expect(draws).toBe(3);
    expect(frames.queue.size).toBe(0);

    quit = true;
    running = true;
    loop.wake();
    frames.tick(2000);
    frames.tick(2020);
    // The frame that was under way is drawn out.
    expect(draws).toBe(5);
    expect(frames.queue.size).toBe(0);
  });

  /** Ten seconds of callbacks at `hz`, each off its time by up to `jitter` ms either way. */
  function run(hz: number, jitter = 0) {
    const frames = fakeFrames();
    const drawn: number[] = [];
    let steps = 0;
    let now = 0;
    startLoop(
      { running: () => true, step: () => void steps++, draw: () => void drawn.push(now) },
      frames,
    );
    const count = Math.round(hz * 10);
    for (let i = 0; i <= count; i++) {
      // A repeatable scatter.
      now = 1000 + (i * 1000) / hz + jitter * Math.sin(i * 12.9898);
      frames.tick(now);
    }
    const gaps = drawn.slice(1).map((t, i) => t - drawn[i]!);
    return {
      drawn: (drawn.length - 1) / 10,
      steps: steps / 10,
      callbacks: count / 10,
      shortest: Math.min(...gaps),
      longest: Math.max(...gaps),
    };
  }

  it.each([30, 48, 59.94, 60, 60.24])('draws every callback at %s Hz, jitter and all', (hz) => {
    for (const jitter of [0, 1]) {
      const got = run(hz, jitter);
      expect(got.drawn).toBeCloseTo(got.callbacks, 5);
      expect(got.steps).toBeCloseTo(60, 0);
    }
  });

  it.each([
    [90, 2],
    [120, 2],
    [144, 3],
  ])('draws 60 a second, evenly, at %s Hz', (hz, most) => {
    for (const jitter of [0, 0.5]) {
      const got = run(hz, jitter);
      expect(got.drawn).toBeGreaterThan(59.5);
      expect(got.drawn).toBeLessThanOrEqual(60.1);
      expect(got.steps).toBeCloseTo(60, 0);
      // Never more than the next whole number of refreshes apart, and never two in a row too close.
      expect(got.shortest).toBeGreaterThan(1000 / hz - 2 * jitter - 0.01);
      expect(got.longest).toBeLessThan((most * 1000) / hz + 2 * jitter + 0.01);
    }
  });

  it('keeps 16.6 and 16.7 ms timestamps', () => {
    const take = createLimiter();
    let time = 0;
    for (let i = 0; i < 6000; i++) {
      time += i % 3 === 0 ? 16.6 : 16.7;
      expect(take(time)).toBe(true);
    }
  });
});

describe('startFrames', () => {
  it('caps a fast screen, and takes every frame of a slow timer', () => {
    const frames = fakeFrames();
    const elapsed: number[] = [];
    startFrames((seconds) => void elapsed.push(seconds), frames);
    let time = 1000;
    for (let i = 0; i < 120; i++) frames.tick((time += 1000 / 120));
    expect(elapsed).toHaveLength(60);
    expect(elapsed.at(-1)).toBeCloseTo(1 / 60);
    for (let i = 0; i < 4; i++) frames.tick((time += 250));
    expect(elapsed).toHaveLength(64);
    expect(elapsed.at(-1)).toBeCloseTo(0.25);
  });
});
