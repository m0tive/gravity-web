import { afterEach, describe, expect, it, vi } from 'vitest';
import type { World } from '../types.ts';
import { createSound } from './index.ts';

describe('createSound without Web Audio', () => {
  it('does nothing, quietly', () => {
    const sound = createSound();
    const world = { events: [], ships: [] } as unknown as World;
    expect(() => {
      sound.unlock();
      sound.onStep(world);
      sound.setPaused(true);
      sound.setPaused(false);
      sound.setMuted(true);
      sound.dispose();
      sound.dispose();
      sound.unlock();
    }).not.toThrow();
    expect(sound.muted).toBe(true);
  });
});

/** Enough of Web Audio to be built on: every node takes any call, the context keeps count. */
function fakeContext() {
  const calls: string[] = [];
  const node = (): unknown =>
    new Proxy(() => node(), {
      get: (_target, key) => (key === Symbol.toPrimitive ? () => 0 : node()),
    });
  class Context {
    state = 'interrupted';
    sampleRate = 100;
    currentTime = 0;
    destination = node();
    resume() {
      calls.push('resume');
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      calls.push('suspend');
      this.state = 'suspended';
      return Promise.resolve();
    }
    close = () => Promise.resolve();
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
    constructor() {
      return new Proxy(this, {
        get: (target, key) => (key in target ? Reflect.get(target, key) : () => node()),
      });
    }
  }
  return { Context, calls };
}

describe('mute', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('suspends the context, and unmuting resumes it at once', () => {
    vi.useFakeTimers();
    const { Context, calls } = fakeContext();
    vi.stubGlobal('AudioContext', Context);
    const sound = createSound();
    sound.unlock();
    expect(calls).toEqual(['resume']);

    sound.setMuted(true);
    vi.runAllTimers();
    expect(calls).toEqual(['resume', 'suspend']);
    // Neither a tap nor unpausing wakes it while muted.
    sound.unlock();
    sound.setPaused(true);
    sound.setPaused(false);
    vi.runAllTimers();
    expect(calls.filter((call) => call === 'resume')).toHaveLength(1);

    calls.length = 0;
    sound.setMuted(false);
    expect(calls).toEqual(['resume']);
    sound.dispose();
  });
});
