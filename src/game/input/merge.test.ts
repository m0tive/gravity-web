import { describe, expect, it } from 'vitest';
import { NO_INPUT } from '../types.ts';
import { combine, mergeInputs } from './merge.ts';

describe('mergeInputs', () => {
  it('ORs buttons, clamps turn and keeps the heading', () => {
    expect(
      mergeInputs([
        { ...NO_INPUT, turn: 1, fire: true },
        { ...NO_INPUT, turn: 1, heading: 0, thrust: true },
      ]),
    ).toEqual({ turn: 1, heading: 0, thrust: true, fire: true, bomb: false });
  });

  it('gives no input with no sources', () => {
    expect(mergeInputs([])).toEqual(NO_INPUT);
  });

  it('reads and disposes every source', () => {
    let disposed = 0;
    const source = { read: () => ({ ...NO_INPUT, bomb: true }), dispose: () => void disposed++ };
    const both = combine(source, source);
    expect(both.read(0).bomb).toBe(true);
    both.dispose();
    expect(disposed).toBe(2);
  });
});
