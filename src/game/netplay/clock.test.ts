import { expect, test } from 'vitest';
import { createRig, type Phone } from './rig.testing.ts';

/** When each phone took its first step. */
function starts(rig: ReturnType<typeof createRig>): number[] {
  const at: number[] = [];
  while (at.filter(Boolean).length < rig.phones.length && rig.time() < 10_000) {
    rig.run(4);
    rig.phones.forEach((p, i) => {
      if (p.net.tick() > 0) at[i] ||= rig.time();
    });
  }
  return at;
}

test.each([2, 4])('%i phones start together, however late each was ready', (players) => {
  // Far apart, and not all equally.
  const link = (from: number, to: number) => ({ lat: 60 + (from + to) * 30, jitter: 6 });
  const rig = createRig({ players, link, joins: [0, 900, 300, 1200] });
  const at = starts(rig);
  expect(Math.max(...at) - Math.min(...at)).toBeLessThan(40);
  // Three seconds of countdown after the last one was ready.
  expect(Math.min(...at)).toBeGreaterThan(players === 2 ? 3900 : 4200);
});

test('the countdown is told', () => {
  const rig = createRig();
  const seen = new Set<number>();
  for (let i = 0; i < 40; i++) {
    rig.run(100);
    const status = rig.phones[1]!.net.status();
    if (status.phase === 'counting') seen.add(status.startsIn);
  }
  expect([...seen]).toEqual(expect.arrayContaining([3, 2, 1]));
});

const apart = (a: Phone, b: Phone) => Math.abs(a.net.tick() - b.net.tick());

test('a clock 1% fast is held back, smoothly and without waiting', () => {
  const rig = createRig({ link: { lat: 50, jitter: 20 }, drift: [1.01, 1] });
  const [fast, slow] = rig.phones;
  rig.run(30_000);
  // Left alone they would be 18 ticks apart by now.
  expect(apart(fast!, slow!)).toBeLessThanOrEqual(3);
  for (const p of rig.phones) {
    expect(p.net.stats().waited).toBe(0);
    // Never a jump: a tick more or less now and then.
    expect(p.most).toBeLessThanOrEqual(2);
  }
});

test('a phone that slept catches up quickly', () => {
  const rig = createRig({ link: { lat: 50 } });
  rig.run(6000);
  rig.sleep(1, 3000);
  rig.run(3000);
  const [first, second] = rig.phones;
  rig.run(1000);
  expect(apart(first!, second!)).toBeLessThanOrEqual(4);
  expect(second!.net.status().phase).toBe('playing');
});
