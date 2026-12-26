import { expect, test } from 'vitest';
import { planViews } from './view.ts';

test('online there is one view, of your own ship, whichever seat you have', () => {
  for (const seat of [0, 1, 3]) {
    expect(planViews('duel', seat)).toEqual({ layout: 'solo', seats: [seat], glides: false });
  }
});

test('offline the views are as before', () => {
  expect(planViews('solo', null)).toEqual({ layout: 'solo', seats: [0], glides: true });
  expect(planViews('duel', null)).toEqual({ layout: 'duel', seats: [0, 1], glides: true });
});
