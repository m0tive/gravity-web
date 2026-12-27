/** How often packets go out, and that the result arrives however few. */
import { expect, test } from 'vitest';
import { DUEL_KILLS, TEAM_KILLS } from '../config.ts';
import { NO_INPUT, type ShipInput } from '../types.ts';
import { createRig, type Phone } from './rig.testing.ts';

/** Packets a second that `phone` sent from `from` to `to`. */
const rate = (phone: Phone, from: number, to: number) =>
  (phone.sent.filter((at) => at >= from && at < to).length * 1000) / (to - from);

const still = () => () => NO_INPUT;

test.each([
  ['a near link', 40, 25, 31],
  ['a far one', 130, 58, 61],
])('with nothing pressed, on %s', (_, lat, least, most) => {
  const rig = createRig({ link: { lat }, pilot: still });
  rig.run(8000);
  for (const phone of rig.phones) {
    expect(rate(phone, 5000, 8000)).toBeGreaterThanOrEqual(least);
    expect(rate(phone, 5000, 8000)).toBeLessThanOrEqual(most);
  }
});

test('a change goes at once, and with the frames that follow', () => {
  let held: ShipInput = NO_INPUT;
  const rig = createRig({ pilot: (seed) => () => (seed % 31 === 0 ? held : NO_INPUT) });
  rig.run(5000);
  const [phone] = rig.phones;
  for (let press = 0; press < 5; press++) {
    held = press % 2 ? NO_INPUT : { ...NO_INPUT, fire: true };
    const at = rig.time();
    rig.run(50);
    // Three frames' packets, the first in the frame that read the button.
    const after = phone!.sent.filter((t) => t >= at);
    expect(after[0]! - at).toBeLessThanOrEqual(1000 / 60);
    expect(after[1]! - after[0]!).toBeLessThan(20);
    expect(after[2]! - after[1]!).toBeLessThan(20);
    rig.run(200 + press * 7);
  }
});

const over = (rig: ReturnType<typeof createRig>) =>
  rig.phones.every((p) => p.net.status().phase === 'over');

test('once a match is over, two a second are enough', () => {
  const rig = createRig({ seed: 6 });
  rig.until(() => over(rig), 120_000);
  rig.run(3000);
  const from = rig.time();
  rig.run(5000);
  for (const phone of rig.phones) expect(rate(phone, from, from + 5000)).toBeLessThanOrEqual(2);
});

test.each([2, 4])('%i phones get the result though most packets are lost at the end', (players) => {
  for (const seed of [2, 6, 9]) {
    let loss = 0.05;
    const options = { players, seed, link: () => ({ lat: 40, jitter: 20, loss }) };
    /** One point from the end, on all alike, to be quick about it. */
    const nearly = () => {
      const rig = createRig(options);
      for (const phone of rig.phones)
        phone.world.scores.fill((players > 2 ? TEAM_KILLS : DUEL_KILLS) - 1);
      return rig;
    };
    const clean = nearly();
    clean.until(() => over(clean), 180_000);
    // Long enough for the loss to fall on the end itself.
    expect(clean.time()).toBeGreaterThan(2000);
    const rig = nearly();
    rig.run(Math.max(0, clean.time() - 1500));
    loss = 0.7;
    rig.until(() => over(rig));
    const results = rig.phones.map((p) => p.net.status().result);
    for (const result of results) expect(result).toEqual(results[0]);
  }
});
