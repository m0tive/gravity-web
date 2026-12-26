import { expect, test } from 'vitest';
import { lossReason } from './session.ts';

test('a crash on an empty tank says the fuel ran out', () => {
  expect(lossReason({ by: 'crash', dry: true }, 0)).toBe('Ran out of fuel and fell.');
  expect(lossReason({ by: 'crash', dry: false }, 0)).toBe('The impact was too hard.');
});
