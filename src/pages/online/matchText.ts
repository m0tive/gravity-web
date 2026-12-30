/** The words of a match. */
import type { Ending } from '../../game/online/screen.ts';
import type { Wished } from '../../game/online/rematch.ts';

export const GONE_TEXT = 'The other player left or lost the connection.';

export const scoreText = (mine: number, theirs: number) => `You ${mine} - ${theirs} Them`;

export const goalText = (goal: number) => `First to ${goal === 5 ? 'five' : 'ten'}`;

export const END_TITLE: Record<Ending, string> = {
  win: 'You win',
  lose: 'You lose',
  draw: 'A draw',
  left: 'Match over',
  'lost-here': 'Match over',
  away: 'Match over',
};

/** Why it ended, where the title does not say. */
export const END_REASON: Partial<Record<Ending, string>> = {
  left: GONE_TEXT,
  'lost-here': 'This phone lost the connection.',
  away: 'You were away too long, so the match ended.',
};

/** Whether 'Play again' can be offered. */
export const canPlayAgain = (ending: Ending, together: boolean) =>
  together && (ending === 'win' || ending === 'lose' || ending === 'draw');

export const WISH_TEXT: Record<Wished, string | null> = {
  none: null,
  mine: 'Waiting for the other player',
  theirs: 'The other player wants to play again',
  agreed: 'Starting...',
};
