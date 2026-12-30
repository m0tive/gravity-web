import { expect, test } from 'vitest';
import { generator } from '../sim/bits.ts';
import { NO_INPUT } from '../types.ts';
import { IDLE, packInput, quantize, unpackInput } from './input.ts';

test('buttons fit 16 bits, and quantizing twice changes nothing', () => {
  const random = generator(2);
  for (let i = 0; i < 2000; i++) {
    const input = {
      turn: random() * 3 - 1.5,
      heading: i % 2 ? random() * 40 - 20 : null,
      thrust: random() < 0.5,
      fire: random() < 0.5,
      bomb: random() < 0.5,
    };
    const code = packInput(input);
    expect(code >>> 0).toBeLessThan(65536);
    const once = quantize(input);
    expect(quantize(once)).toEqual(once);
    expect([once.thrust, once.fire, once.bomb]).toEqual([input.thrust, input.fire, input.bomb]);
    if (input.heading !== null) {
      expect(Math.cos(once.heading! - input.heading)).toBeGreaterThan(0.999999);
    } else if (Math.abs(input.turn) < 1) {
      expect(Math.abs(once.turn - input.turn)).toBeLessThan(0.005);
    }
  }
  for (const turn of [-1, 0, 1]) expect(quantize({ ...NO_INPUT, turn }).turn).toBe(turn);
  expect(unpackInput(IDLE)).toEqual(NO_INPUT);
  expect(quantize({ ...NO_INPUT, turn: NaN, heading: Infinity })).toEqual(NO_INPUT);
});
