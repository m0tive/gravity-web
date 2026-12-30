import { describe, expect, it } from 'vitest';
import { parseCode } from '../../net/code.ts';
import type { RoomProblem, RoomState, SeatState } from '../../net/room.ts';
import {
  choices,
  JOIN_FAILED,
  linkText,
  missing,
  PROBLEM_TEXT,
  roomStatus,
  showsCode,
} from './text.ts';

const PROBLEMS: RoomProblem[] = [
  'no-such-room',
  'full',
  'started',
  'version',
  'no-answer',
  'cannot-connect',
  'broker',
  'lost',
];

const seat = (seat: number, more: Partial<SeatState> = {}): SeatState => ({
  seat,
  you: seat === 0,
  host: seat === 0,
  ready: seat !== 0,
  link: seat === 0 ? 'self' : 'direct',
  rtt: null,
  ...more,
});

const room = (seats: SeatState[], more: Partial<RoomState> = {}): RoomState => ({
  role: 'host',
  phase: 'lobby',
  code: 'K7TQM',
  capacity: 2,
  levelId: 'the-bowl-duel',
  seat: 0,
  seats,
  problem: null,
  joinFailed: false,
  canStart: false,
  ...more,
});

describe('trouble', () => {
  it.each(PROBLEMS)('%s has a sentence and a way out', (problem) => {
    expect(PROBLEM_TEXT[problem].length).toBeGreaterThan(10);
    for (const role of ['host', 'guest'] as const) {
      expect(choices(problem, role).length).toBeGreaterThan(1);
    }
  });

  it('offers a reload only for another version, and keeps the code to hand in a chat app', () => {
    expect(PROBLEMS.filter((p) => choices(p, 'guest').includes('reload'))).toEqual(['version']);
    expect(PROBLEMS.filter((p) => showsCode(p, 'guest'))).toEqual(['cannot-connect', 'broker']);
    expect(showsCode('broker', 'host')).toBe(false);
  });
});

describe('what is missing before start', () => {
  it('names a player, the teams, or who is not ready', () => {
    expect(missing(room([seat(0)]))).toBe('Waiting for the other player.');
    expect(missing(room([seat(0), seat(1, { ready: false })]))).toBe(
      'The other player is not ready.',
    );
    const four = (seats: SeatState[]) => missing(room(seats, { capacity: 4 }));
    expect(four([seat(0), seat(1), seat(2)])).toBe('Waiting for a fourth player.');
    expect(four([seat(0), seat(2)])).toMatch(/teams are not equal/);
    expect(four([seat(0), seat(1), seat(2, { ready: false }), seat(3)])).toBe(
      'Player 3 is not ready.',
    );
    expect(four([seat(0), seat(1, { ready: false }), seat(2, { ready: false }), seat(3)])).toMatch(
      /everybody/,
    );
    expect(missing(room([seat(0), seat(1)]))).toBe('Still connecting...');
    expect(missing(room([seat(0), seat(1)], { canStart: true }))).toBeNull();
  });

  it('tells the host of a join that failed, while there is room', () => {
    expect(roomStatus(room([seat(0)], { joinFailed: true }))).toBe(JOIN_FAILED);
    expect(roomStatus(room([seat(0), seat(1)], { joinFailed: true }))).toBe('Still connecting...');
  });

  it('tells a guest what to do', () => {
    const guest = (ready: boolean) =>
      roomStatus(room([seat(0, { you: false }), seat(1, { you: true, ready })], { role: 'guest' }));
    expect(guest(false)).toMatch(/Press Ready/);
    expect(guest(true)).toMatch(/host to start/);
  });
});

describe('a link in words', () => {
  it('gives the time and the way', () => {
    expect(linkText(seat(1, { rtt: 48 }))).toBe('48 ms');
    expect(linkText(seat(1, { link: 'relayed' }))).toBe('by way of the host');
    expect(linkText(seat(0))).toBe('');
  });
});

describe('the code field', () => {
  it('takes any case, spaces and a pasted link, and nothing else', () => {
    for (const typed of ['k7tqm', ' K7 TQM ', 'https://x.github.io/gravity-web/#/join/k7tqm']) {
      expect(parseCode(typed)).toBe('K7TQM');
    }
    expect(parseCode('K7TQ')).toBeNull();
    expect(parseCode('AEIOU')).toBeNull();
  });
});
