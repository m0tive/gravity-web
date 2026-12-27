import { expect, test } from 'vitest';
import { createScreens, type Facts } from './screen.ts';

const facts = (status: Partial<Facts['status']>, more: Partial<Facts> = {}): Facts => ({
  status: { phase: 'playing', startsIn: 0, reason: null, result: null, ...status },
  team: 0,
  alone: false,
  cutOff: false,
  away: false,
  ...more,
});
const over = (winner: number | null) =>
  facts({ phase: 'over', result: { winner, scores: [5, 2], time: 30 } });

test('a wait is only said once it has lasted, and a stutter starts the count again', () => {
  const screen = createScreens();
  const waiting = facts({ phase: 'waiting' });
  expect(screen(waiting, 0).kind).toBe('play');
  expect(screen(waiting, 400).kind).toBe('play');
  expect(screen(facts({}), 450).kind).toBe('play');
  expect(screen(waiting, 500).kind).toBe('play');
  expect(screen(waiting, 999).kind).toBe('play');
  expect(screen(waiting, 1000).kind).toBe('waiting');
});

test('the countdown, and a long silence before it', () => {
  const screen = createScreens();
  const counting = facts({ phase: 'counting' });
  expect(screen(counting, 0)).toEqual({ kind: 'count', n: 0 });
  expect(screen(counting, 3000)).toEqual({ kind: 'waiting' });
  expect(screen(facts({ phase: 'counting', startsIn: 3 }), 3100)).toEqual({ kind: 'count', n: 3 });
});

test('the result waits for the explosion, and is read from your side', () => {
  for (const [winner, ending] of [
    [0, 'win'],
    [1, 'lose'],
    [null, 'draw'],
  ] as const) {
    const screen = createScreens();
    expect(screen(over(winner), 0).kind).toBe('play');
    expect(screen(over(winner), 1300)).toEqual({ kind: 'end', ending });
    // It stays, with the other gone or not.
    expect(screen({ ...over(winner), alone: true }, 1400)).toEqual({ kind: 'end', ending });
  }
});

test('leaving, being cut off and being away', () => {
  const end = (f: Facts) => createScreens()(f, 0);
  expect(end(facts({}, { alone: true }))).toEqual({ kind: 'end', ending: 'left' });
  expect(end(facts({}, { alone: true, cutOff: true }))).toEqual({
    kind: 'end',
    ending: 'lost-here',
  });
  const walkover = { winner: 0, scores: [0, 0], time: 1 };
  expect(end(facts({ phase: 'over', result: walkover, reason: 'the other player left' }))).toEqual({
    kind: 'end',
    ending: 'left',
  });
  expect(end(facts({ phase: 'broken', reason: 'cut off from everybody else' }))).toEqual({
    kind: 'end',
    ending: 'lost-here',
  });
  expect(end(facts({ phase: 'broken', reason: 'twice' })).kind).toBe('broken');
  expect(end(facts({}, { alone: true, away: true }))).toEqual({ kind: 'end', ending: 'away' });
});
