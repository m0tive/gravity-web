import { expect, test } from 'vitest';
import { generator } from './bits.ts';
import { atan2, cos, hypot, sin } from './math.ts';

test('sin, cos, atan2 and hypot agree with Math to 1e-9', () => {
  const random = generator(1);
  let worst = 0;
  for (let i = 0; i < 100_000; i++) {
    // Angles are never wrapped, so they can be many turns; and some sit near quarter turns.
    const a =
      i % 2 === 0 ? (random() - 0.5) * 2000 : Math.round(random() * 200 - 100) * (Math.PI / 4);
    const x = (random() - 0.5) * 800;
    const y = (random() - 0.5) * (i % 3 === 0 ? 1e-3 : 800);
    worst = Math.max(
      worst,
      Math.abs(sin(a) - Math.sin(a)),
      Math.abs(cos(a) - Math.cos(a)),
      Math.abs(atan2(y, x) - Math.atan2(y, x)),
      Math.abs(hypot(x, y) - Math.hypot(x, y)),
    );
  }
  expect(worst).toBeLessThan(1e-9);
  expect([atan2(0, 0), atan2(0, -1), atan2(1, 0), atan2(-1, 0)]).toEqual([
    0,
    Math.PI,
    Math.PI / 2,
    -Math.PI / 2,
  ]);
});

test('the symmetries are exact, so that left and right come out alike', () => {
  const random = generator(2);
  for (let i = 0; i < 20_000; i++) {
    const a = (random() - 0.5) * 100;
    const x = (random() - 0.5) * 100;
    expect(sin(-a) === -sin(a) && cos(-a) === cos(a), `${a}`).toBe(true);
    expect(atan2(-a, x) === -atan2(a, x), `${a} ${x}`).toBe(true);
    expect(Math.abs(atan2(a, -x) - (Math.sign(a) * Math.PI - atan2(a, x)))).toBeLessThan(1e-15);
  }
});
