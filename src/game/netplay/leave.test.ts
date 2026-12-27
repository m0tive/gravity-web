import { expect, test } from 'vitest';
import { leaveShip } from '../sim/index.ts';
import { agree, createRig, straight, type Link } from './rig.testing.ts';

type Rig = ReturnType<typeof createRig>;

/** The phones left agree with each other and with a straight run that drops the lost ones. */
function carryOn(rig: Rig, left: number[], lost: number[]) {
  rig.run(3000);
  const phones = left.map((seat) => rig.phones[seat]!);
  const leaves = Object.fromEntries(lost.map((seat) => [seat, rig.agreed(seat)!]));
  const confirmed = Math.min(...phones.map((p) => p.net.confirmed()));
  const expected = straight(rig.phones, confirmed, 1, leaves, leaveShip);
  expect(confirmed).toBeGreaterThan(Math.max(...Object.values(leaves)) + 60);
  expect(agree(phones, expected)).toBeGreaterThan(5 * left.length);
  for (const p of phones) {
    expect(p.net.status().gone).toEqual(lost);
    expect(p.net.status().phase).not.toBe('broken');
    expect(p.net.stats().desyncs).toBe(0);
    for (const seat of lost) expect(p.world.ships[seat]!.lives).toBe(0);
  }
}

test.each([0, 1])('two players: seat %i leaves and the match is over at once', (lost) => {
  const rig = createRig({ link: { lat: 60, jitter: 20, loss: 0.05 } });
  rig.run(6000);
  const here = rig.phones[1 - lost]!;
  rig.kill(lost);
  rig.run(100);
  here.net.gone(lost);
  rig.run(100);
  const status = here.net.status();
  expect(status.phase).toBe('over');
  expect(status.reason).toBe('the other player left');
  expect(status.result!.winner).toBe(1 - lost);
  expect(status.waitingFor).toEqual([]);
  // The world goes on a little and then rests.
  rig.run(3000);
  const tick = here.net.tick();
  rig.run(500);
  expect(here.net.tick()).toBe(tick);
});

test('two players: one leaves during the countdown', () => {
  const rig = createRig();
  rig.run(1000);
  rig.kill(1);
  rig.phones[0]!.net.gone(1);
  rig.run(200);
  expect(rig.phones[0]!.net.status().reason).toBe('the other player left');
});

/** Each phone notices at its own time, and has its own number of the leaver's last inputs. */
function lose(rig: Rig, lost: number, notice: number[], shortOf: number[] = []) {
  for (const seat of shortOf) rig.sever(lost, seat);
  rig.run(100);
  rig.kill(lost);
  notice.forEach((seat) => {
    rig.run(150);
    rig.phones[seat]!.net.gone(lost);
  });
}

const uneven = (a: number, b: number): Link => ({ lat: 20 + 25 * ((a + 2 * b) % 4), jitter: 20 });

test('four: the host leaves, seen at different times with different inputs', () => {
  const rig = createRig({ players: 4, link: uneven });
  rig.run(6000);
  lose(rig, 0, [2, 3, 1], [1, 3]);
  carryOn(rig, [1, 2, 3], [0]);
});

test('four: only one notices, the others learn from it', () => {
  const rig = createRig({ players: 4, link: uneven });
  rig.run(6000);
  lose(rig, 2, [3], [0]);
  carryOn(rig, [0, 1, 3], [2]);
});

test('four: two leave at nearly the same time', () => {
  const rig = createRig({ players: 4, link: uneven });
  rig.run(6000);
  rig.kill(1);
  rig.kill(2);
  rig.phones[0]!.net.gone(1);
  rig.phones[3]!.net.gone(2);
  rig.run(20);
  rig.phones[0]!.net.gone(2);
  rig.phones[3]!.net.gone(1);
  carryOn(rig, [0, 3], [1, 2]);
});

// The first to leave is found by all; the lowest seat vanishes with its word only half out.
test.each([0, 30, 60, 120])('four: a second is lost %i ms into the agreement', (wait) => {
  const rig = createRig({ players: 4, link: uneven });
  rig.run(6000);
  rig.kill(3);
  for (const seat of [0, 1, 2]) rig.phones[seat]!.net.gone(3);
  rig.sever(0, 2);
  rig.run(wait);
  rig.kill(0);
  rig.run(200);
  rig.phones[1]!.net.gone(0);
  rig.phones[2]!.net.gone(0);
  carryOn(rig, [1, 2], [0, 3]);
});

test('a player heard again after being lost is ignored', () => {
  const rig = createRig({ players: 4, link: { lat: 30 } });
  rig.run(6000);
  // The one gone is still running and sending.
  for (const seat of [0, 1, 2]) rig.sever(seat, 3);
  rig.phones[0]!.net.gone(3);
  carryOn(rig, [0, 1, 2], [3]);
});

test('the one cut off is told so', () => {
  const rig = createRig({ players: 4 });
  rig.run(6000);
  const alone = rig.phones[2]!;
  for (const seat of [0, 1, 3]) alone.net.gone(seat);
  expect(alone.net.status().phase).toBe('broken');
  expect(alone.net.status().reason).toContain('cut off');
  // And one whom the others give up on hears it from them.
  rig.phones[0]!.net.gone(1);
  rig.run(500);
  expect(rig.phones[1]!.net.status().reason).toContain('cut off');
});
