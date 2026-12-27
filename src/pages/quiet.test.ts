import { describe, expect, it } from 'vitest';
import { QUIET_MS, SHOWN_MS, shutFor } from './quiet.ts';

describe('the guard on the end menu', () => {
  it('opens after a moment for hands that are off', () => {
    expect(shutFor(1000, 1000, false, -Infinity)).toBe(SHOWN_MS);
    expect(shutFor(1000 + SHOWN_MS, 1000, false, -Infinity)).toBe(0);
  });

  it('stays shut while anything is held, however long', () => {
    expect(shutFor(60_000, 1000, true, 1000)).toBeGreaterThan(0);
  });

  it('waits for a rest after the last press or lift', () => {
    expect(shutFor(5000, 1000, false, 4900)).toBe(QUIET_MS - 100);
    expect(shutFor(4900 + QUIET_MS, 1000, false, 4900)).toBe(0);
  });
});
