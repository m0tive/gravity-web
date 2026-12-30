import { expect, test } from 'vitest';
import { MAX_AHEAD } from './index.ts';
import { agree, createRig, straight } from './rig.testing.ts';

/** Nothing from seat 1 reaches seat 0 for `ticks` ticks. */
function silence(ticks: number) {
  const rig = createRig({ link: { lat: 20 } });
  rig.run(5000);
  rig.sever(1, 0);
  const [first, second] = rig.phones;
  const before = first!.net.tick();
  rig.run((ticks * 1000) / 60);
  const during = { tick: first!.net.tick() - before, status: first!.net.status() };
  const waited = first!.net.stats().waited;
  rig.restore(1, 0);
  rig.run(4000);
  const expected = straight(rig.phones, first!.net.confirmed());
  expect(agree(rig.phones, expected)).toBeGreaterThan(10);
  for (const p of [first!, second!]) {
    expect(p.net.status().phase).not.toBe('broken');
    expect(p.net.stats().desyncs).toBe(0);
    expect(p.net.stats().maxRewind).toBeLessThanOrEqual(MAX_AHEAD);
  }
  expect(Math.abs(first!.net.tick() - second!.net.tick())).toBeLessThan(8);
  return { during, waited };
}

test('a silence of 11 ticks is guessed across', () => {
  expect(silence(11).waited).toBe(0);
});

test('a silence past the limit makes it wait, and go on after', () => {
  expect(silence(15).waited).toBeGreaterThan(0);
});

test('a long silence stops the game, names who, and it recovers', () => {
  const { during } = silence(300);
  // Stopped at the limit, not guessing on.
  expect(during.tick).toBeLessThanOrEqual(MAX_AHEAD + 3);
  expect(during.status.phase).toBe('waiting');
  expect(during.status.waitingFor).toEqual([1]);
});
