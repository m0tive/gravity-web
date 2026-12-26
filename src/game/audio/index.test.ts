import { describe, expect, it } from 'vitest';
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
