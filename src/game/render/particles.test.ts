import { expect, test } from 'vitest';
import { MAX_PARTICLES, Particles } from './particles.ts';

test('the pool is capped and particles expire', () => {
  const pool = new Particles();
  for (let i = 0; i < MAX_PARTICLES + 50; i++) pool.spawn(0, 0, 0, 0, 1, 0);
  expect(pool.alive).toBe(MAX_PARTICLES);
  pool.update(2, () => false);
  expect(pool.alive).toBe(0);
});

test('rubble comes to rest on terrain', () => {
  const pool = new Particles();
  pool.spawn(0, 0, 0, 100, 5, 0, 1, 100, 0, 2);
  for (let i = 0; i < 60; i++) pool.update(1 / 60, (_, y) => y >= 10);
  expect(pool.y[0]).toBeLessThan(10);
  expect(pool.vy[0]).toBe(0);
  expect(pool.alive).toBe(1);
});
