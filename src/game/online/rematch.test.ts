import { afterEach, expect, test } from 'vitest';
import { FakeNet } from '../../net/fake.testing.ts';
import { hostRoom, joinRoom, type Room } from '../../net/room.ts';
import { createRematch, readWish, wishMessage } from './rematch.ts';

const made: Room[] = [];
afterEach(() => made.splice(0).forEach((room) => room.leave()));

function playing() {
  const net = new FakeNet();
  const host = hostRoom({ capacity: 2, levelId: 'the-bowl-duel', build: 'x' }, net.deps());
  net.clock.advance(200);
  const guest = joinRoom({ code: host.state().code, build: 'x' }, net.deps());
  made.push(host, guest);
  net.clock.advance(600);
  guest.setReady(true);
  net.clock.advance(300);
  host.start();
  net.clock.advance(300);
  const matches: number[] = [];
  host.onStart((m) => matches.push(m.matchId));
  const both = [host, guest].map((room) => {
    const rematch = createRematch(room, 1, (fn) => net.clock.after(0, fn));
    room.onApp((from, data) => rematch.message(from, data));
    room.subscribe(() => rematch.step());
    return rematch;
  });
  return { net, host, guest, a: both[0]!, b: both[1]!, matches };
}

test('only this match and only these words are heard', () => {
  expect(readWish(wishMessage('again', 3), 3)).toBe('again');
  expect(readWish(wishMessage('again', 2), 3)).toBeNull();
  expect(readWish({ m: 3, k: 'hello' }, 3)).toBeNull();
  expect(readWish(null, 3)).toBeNull();
});

test.each(['host first', 'guest first'])('both wishes start the next match: %s', (order) => {
  const { net, host, guest, a, b, matches } = playing();
  const [first, second] = order === 'host first' ? [a, b] : [b, a];
  first.want();
  net.clock.advance(1000);
  expect(first.wished()).toBe('mine');
  expect(second.wished()).toBe('theirs');
  expect(host.state().phase).toBe('playing');
  expect(matches).toEqual([]);
  second.want();
  net.clock.advance(2000);
  expect(matches).toEqual([2]);
  expect([host.state().phase, guest.state().phase]).toEqual(['playing', 'playing']);
});

test('a guest can ask for the waiting room, and nobody is made ready', () => {
  const { net, host, guest, b, matches } = playing();
  b.toLobby();
  net.clock.advance(1000);
  expect([host.state().phase, guest.state().phase]).toEqual(['lobby', 'lobby']);
  expect(matches).toEqual([]);
});

test('one who wishes alone after the other left stays put', () => {
  const { net, host, guest, a } = playing();
  guest.leave();
  net.clock.advance(1000);
  a.want();
  net.clock.advance(1000);
  expect(a.wished()).toBe('mine');
  expect(host.state().phase).toBe('playing');
});
