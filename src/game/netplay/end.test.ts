import { expect, test } from 'vitest';
import { createRig } from './rig.testing.ts';

const options = { link: { lat: 40, jitter: 20, loss: 0.05 }, seed: 2 };

/** The same match up to when the first phone has its result, and which phone that is. */
function find(): { at: number; seat: number } {
  const rig = createRig(options);
  rig.until(() => rig.phones.some((p) => p.net.status().phase === 'over'), 120_000);
  return { at: rig.time(), seat: rig.phones.findIndex((p) => p.net.status().phase === 'over') };
}

test('both reach the same end, once, though the last packets are lost and one is put away', () => {
  const { at, seat } = find();
  const rig = createRig(options);
  const done = rig.phones[seat]!;
  const other = rig.phones[1 - seat]!;
  // `find` looks every tenth of a second, so the end came in the tenth before `at`.
  rig.run(at - 200);
  rig.mute(seat, other.seat);
  rig.until(() => done.net.status().phase === 'over', 2000);
  expect(other.net.status().phase).not.toBe('over');
  rig.run(20);
  rig.kill(seat);
  rig.run(1500);
  other.net.gone(seat);
  rig.run(1500);
  const result = done.net.status().result!;
  expect(Math.max(...result.scores)).toBe(5);
  expect(other.net.status()).toMatchObject({ phase: 'over', reason: null, result });
  for (const p of rig.phones) expect(p.events.filter((e) => e.type === 'end').length).toBe(1);
});
