import { expect, test } from 'vitest';
import { createWorld, stepWorld } from '../sim/index.ts';
import { NO_INPUT, type GameEvent } from '../types.ts';
import { createEventFilter } from './events.ts';
import { DELAY } from './index.ts';
import { arena, createRig, type Phone } from './rig.testing.ts';

const shot: GameEvent = { type: 'shot', kind: 'bullet', owner: 0, x: 50, y: 50 };

test('a replayed event is played once, and a second one still is', () => {
  const filter = createEventFilter();
  expect(filter.isNew(shot, 10)).toBe(true);
  filter.rewind(5);
  // Moved a little by the replay.
  expect(filter.isNew({ ...shot, x: 55 }, 11)).toBe(false);
  expect(filter.isNew(shot, 11)).toBe(true);
  expect(filter.isNew({ ...shot, owner: 1 }, 11)).toBe(true);
  filter.rewind(5);
  expect(filter.isNew(shot, 20)).toBe(true);
  filter.forget(100);
  expect(filter.size()).toBe(0);
});

/** The events of a straight run with what the phones pressed. */
function truth(phones: Phone[], ticks: number, seed: number): GameEvent[] {
  const world = createWorld(arena(), seed, phones.length);
  const all: GameEvent[] = [];
  for (let t = 0; t < ticks; t++) {
    stepWorld(
      world,
      phones.map((p) => (t < DELAY ? NO_INPUT : (p.inputs[t - DELAY] ?? NO_INPUT))),
    );
    all.push(...world.events);
  }
  return all;
}

test('on a bad link shots are not doubled, and losses are told once and only when sure', () => {
  const rig = createRig({ link: { lat: 120, jitter: 40, loss: 0.05 }, seed: 8 });
  rig.run(20_000);
  const real = truth(rig.phones, rig.phones[0]!.net.confirmed(), 8);
  const count = (events: GameEvent[], type: string) => events.filter((e) => e.type === type).length;
  expect(count(real, 'shipLost')).toBeGreaterThan(1);
  for (const phone of rig.phones) {
    expect(phone.net.stats().resimulated).toBeGreaterThan(400);
    for (const type of ['shipLost', 'respawn']) {
      expect(count(phone.events, type)).toBe(count(real, type));
    }
    // A few more than there were, from guesses that did not come true. Without the filter,
    // half as many again.
    expect(count(phone.events, 'shot')).toBeGreaterThan(count(real, 'shot') * 0.97);
    expect(count(phone.events, 'shot')).toBeLessThan(count(real, 'shot') * 1.2);
  }
});
