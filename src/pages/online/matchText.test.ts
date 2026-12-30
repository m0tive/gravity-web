import { expect, test } from 'vitest';
import { canPlayAgain, END_REASON, END_TITLE, goalText, scoreText } from './matchText.ts';

test('the score reads from your side', () => {
  expect(scoreText(3, 2)).toBe('You 3 - 2 Them');
  expect(goalText(5)).toBe('First to five');
  expect(goalText(10)).toBe('First to ten');
});

test('a played out match can be played again, while the other is there', () => {
  expect(END_TITLE.win).toBe('You win');
  expect(END_REASON.win).toBeUndefined();
  expect(canPlayAgain('lose', true)).toBe(true);
  expect(canPlayAgain('draw', false)).toBe(false);
  for (const ending of ['left', 'lost-here', 'away'] as const) {
    expect(canPlayAgain(ending, true)).toBe(false);
    expect(END_REASON[ending]).toBeTruthy();
  }
});
