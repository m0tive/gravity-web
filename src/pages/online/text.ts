/** The words of the online pages that depend on what is happening. */
import type { RoomProblem, RoomState, SeatState } from '../../net/room.ts';

export const ADDRESS_NOTE = "The other player's phone can see your internet address.";

const PATH_HINT =
  'Try the same Wi-Fi (not guest) or a hotspot, VPN off. iPhone: allow Local Network in Settings > Privacy & Security.';

/** For the host, after somebody tried and failed. */
export const JOIN_FAILED = `Someone tried to join but couldn't connect. ${PATH_HINT}`;

export const PROBLEM_TEXT: Record<RoomProblem, string> = {
  'no-such-room': "No game with that code. Is it still open on your friend's screen?",
  full: 'That game is full. If you were just in it, try again in a few seconds.',
  started: 'That game has already started.',
  version: 'You have different versions of the game. Reload the page on both phones.',
  'no-answer':
    "Found the game, but it didn't answer. Ask your friend to keep their screen on with the game open.",
  'cannot-connect': `The phones can't reach each other. ${PATH_HINT}`,
  broker: "Couldn't reach the matchmaking service. Check your connection.",
  lost: 'Lost the connection to the host.',
};

export type Choice = 'retry' | 'reload' | 'code' | 'start' | 'bot' | 'back';

export const CHOICE_LABEL: Record<Choice, string> = {
  retry: 'Try again',
  reload: 'Reload',
  code: 'Type a code',
  start: 'Host game',
  bot: 'Play against a bot',
  back: 'Back',
};

/**
 * What can be done about it, the best first. 'start' hosts a game of one's own; 'bot' plays one
 * that needs nobody to get in.
 */
export function choices(problem: RoomProblem, role: RoomState['role']): Choice[] {
  if (role === 'host') return problem === 'broker' ? ['retry', 'bot', 'back'] : ['retry', 'back'];
  if (problem === 'version') return ['reload', 'back'];
  if (problem === 'no-such-room') return ['code', 'retry', 'start', 'back'];
  return ['retry', 'start', 'back'];
}

/** A phone inside another app's browser may fail these, so the code is shown to carry over. */
export const showsCode = (problem: RoomProblem, role: RoomState['role']): boolean =>
  role === 'guest' && (problem === 'cannot-connect' || problem === 'broker');

export const teamOf = (seat: number): 0 | 1 => (seat % 2 === 0 ? 0 : 1);

/** Why the host can't start yet, or null when they can. */
export function missing(state: RoomState): string | null {
  if (state.canStart) return null;
  const { seats, capacity } = state;
  if (seats.length < 2) return 'Waiting for the other player.';
  if (seats.length === 3) return 'Waiting for a fourth player.';
  const left = seats.filter((s) => teamOf(s.seat) === 0).length;
  if (left * 2 !== seats.length) return 'The teams are not equal. Somebody has to move.';
  const slow = seats.filter((s) => !s.you && !s.ready);
  if (slow.length === 0) return 'Still connecting...';
  if (capacity === 2) return 'The other player is not ready.';
  if (slow.length === 1) return `Player ${slow[0]!.seat + 1} is not ready.`;
  return 'Waiting for everybody to be ready.';
}

/** What a sentence about the other player says when that is a bot. */
export const named = (text: string, bot: boolean): string =>
  bot ? text.replace(/(t)he other player/i, '$1he bot') : text;

/** The line that says what is going on in the waiting room. */
export function roomStatus(state: RoomState, bot = false): string {
  if (state.role === 'host') {
    if (state.joinFailed && state.seats.length < state.capacity) return JOIN_FAILED;
    return named(missing(state) ?? 'Ready to go. Press Start.', bot);
  }
  const me = state.seats.find((s) => s.you);
  return me?.ready ? 'Waiting for the host to start.' : 'Press Ready when you are.';
}

export function linkText(seat: SeatState): string {
  const time = seat.rtt === null ? null : `${seat.rtt} ms`;
  switch (seat.link) {
    case 'self':
      return '';
    case 'connecting':
      return 'connecting...';
    case 'gone':
      return 'gone';
    case 'relayed':
      return time ? `${time}, by way of the host` : 'by way of the host';
    case 'direct':
      return time ?? 'connected';
  }
}
