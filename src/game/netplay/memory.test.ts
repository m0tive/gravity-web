import { expect, test } from 'vitest';
import { createRig, cruiser } from './rig.testing.ts';

test('what is held does not grow as the match goes on', () => {
  const rig = createRig({ link: { lat: 40, jitter: 20, loss: 0.05 }, pilot: cruiser });
  const samples: number[] = [];
  for (let i = 0; i < 12; i++) {
    rig.run(10_000);
    for (const p of rig.phones) samples.push(p.net.stats().held);
  }
  expect(rig.phones[0]!.net.confirmed()).toBeGreaterThan(6500);
  expect(Math.max(...samples)).toBeLessThan(80);
});
