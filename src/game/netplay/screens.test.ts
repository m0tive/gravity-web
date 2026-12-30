/** Phones whose screens refresh faster than the game draws. */
import { expect, test } from 'vitest';
import { NO_INPUT, type ShipInput } from '../types.ts';
import { agree, createRig, straight } from './rig.testing.ts';

test.each([
  [60, 60],
  [90, 90],
  [120, 120],
  [144, 144],
  [60, 144],
  [90, 120],
])('phones at %s and %s Hz keep step, at full speed', (one, two) => {
  const rig = createRig({ seed: 4, screens: [one, two] });
  // Past the countdown.
  rig.run(5000);
  const from = rig.phones.map((phone) => phone.world.tick);
  rig.run(5000);
  const [a, b] = rig.phones;
  for (const phone of rig.phones) {
    expect(Math.abs(phone.world.tick - from[phone.seat]! - 300)).toBeLessThanOrEqual(6);
    expect(phone.net.stats().waited).toBe(0);
    expect(phone.net.stats().desyncs).toBe(0);
    expect(phone.net.stats().maxRewind).toBeLessThanOrEqual(6);
    expect(phone.most).toBeLessThanOrEqual(2);
  }
  expect(Math.abs(a!.world.tick - b!.world.tick)).toBeLessThanOrEqual(2);
  const ticks = Math.min(a!.world.tick, b!.world.tick);
  expect(agree(rig.phones, straight(rig.phones, ticks, 4))).toBeGreaterThan(20);
});

test.each([60, 90, 120, 144])('a change goes with every frame at %s Hz', (hz) => {
  let held: ShipInput = NO_INPUT;
  const rig = createRig({
    screens: [hz, hz],
    pilot: (seed) => () => (seed % 31 === 0 ? held : NO_INPUT),
  });
  rig.run(5000);
  const [phone] = rig.phones;
  let frames = 0;
  let sent = 0;
  for (let press = 0; press < 20; press++) {
    held = press % 2 ? NO_INPUT : { ...NO_INPUT, fire: true };
    // A button is read two frames before the tick it is for.
    rig.run(20);
    const at = rig.time();
    const before = phone!.frames;
    rig.run(20);
    frames += phone!.frames - before;
    sent += phone!.sent.filter((t) => t > at && t <= rig.time()).length;
    rig.run(200 + press * 7);
  }
  expect(sent).toBe(frames);
});
