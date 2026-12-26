import { describe, expect, it } from 'vitest';
import { frameTime, MAX_TEXT, parseMessage, PING, timeFrame } from './protocol.ts';

const member = { id: 'gravity-web-K7TQM', join: 0, seat: 0, ready: false, gone: false };

describe('messages', () => {
  it('are read when well formed', () => {
    for (const message of [
      { t: 'hello', v: 1, build: 'abc' },
      { t: 'welcome', join: 1, capacity: 4, levelId: 'bowl' },
      { t: 'seats', epoch: 1, members: [member] },
      { t: 'start', matchId: 1, levelId: 'bowl', seed: 7, seats: [0, 1] },
      { t: 'level', levelId: 'dust' },
      { t: 'app', msg: { any: ['thing'] }, to: 3 },
      { t: 'bye' },
    ]) {
      expect(parseMessage(JSON.stringify(message))).toMatchObject(message);
    }
  });

  it('are dropped when they are junk', () => {
    const junk: unknown[] = [
      null,
      7,
      'bye',
      [],
      {},
      { t: 'nope' },
      { t: 'hello', v: '1', build: 'abc' },
      { t: 'hello', v: 1, build: 'x'.repeat(65) },
      { t: 'welcome', join: 1, capacity: 3, levelId: 'bowl' },
      { t: 'refuse', reason: 'because' },
      { t: 'level', levelId: 7 },
      { t: 'level', levelId: 'x'.repeat(65) },
      { t: 'move', seat: 4 },
      { t: 'move', seat: -1 },
      { t: 'move', seat: 1.5 },
      { t: 'ready', ready: 1 },
      { t: 'seats', epoch: 1, members: [member, member] },
      { t: 'seats', epoch: 1, members: [{ ...member, id: '<b>' }] },
      { t: 'seats', epoch: 1, members: [{ ...member, seat: 9 }] },
      { t: 'seats', epoch: 1, members: Array(5).fill(member) },
      { t: 'start', matchId: 1, levelId: 'bowl', seed: 7, seats: [0, 0] },
      { t: 'start', matchId: 1, levelId: 'bowl', seed: -1, seats: [0] },
      { t: 'app' },
      { t: 'app', msg: 1, from: 'host' },
      { t: 'app', msg: 'x'.repeat(MAX_TEXT) },
    ];
    for (const value of junk) expect(parseMessage(JSON.stringify(value))).toBeNull();
    expect(parseMessage('{"t":')).toBeNull();
  });

  it('carry a time on the game channel', () => {
    expect(frameTime(timeFrame(PING, 123456))).toBe(123456);
    expect(frameTime(Uint8Array.of(PING, 1))).toBeNull();
  });
});
