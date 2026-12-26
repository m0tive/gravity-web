import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOUCH_SCHEMES } from './game/input/index.ts';
import { getBest, getTouchScheme, saveBest, setTouchScheme } from './storage.ts';

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

describe('storage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the fastest time', () => {
    vi.stubGlobal('localStorage', memory());
    expect(getBest('a')).toBeNull();
    expect(saveBest('a', 30)).toBe(true);
    expect(saveBest('a', 31)).toBe(false);
    expect(saveBest('a', 29.5)).toBe(true);
    expect(getBest('a')).toBe(29.5);
    expect(getBest('b')).toBeNull();
  });

  it('remembers the touch scheme, buttons by default', () => {
    vi.stubGlobal('localStorage', memory());
    expect(getTouchScheme()).toBe('buttons');
    for (const scheme of TOUCH_SCHEMES) {
      setTouchScheme(scheme);
      expect(getTouchScheme()).toBe(scheme);
    }
  });

  it('reads a stick saved before it had a side, and ignores nonsense', () => {
    const storage = memory();
    vi.stubGlobal('localStorage', storage);
    storage.setItem('gravity-web:touch', 'stick');
    expect(getTouchScheme()).toBe('stick-left');
    storage.setItem('gravity-web:touch', 'pedals');
    expect(getTouchScheme()).toBe('buttons');
  });

  it('survives storage that throws', () => {
    const fail = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail });
    expect(getBest('a')).toBeNull();
    expect(() => saveBest('a', 1)).not.toThrow();
  });
});
