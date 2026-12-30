import { expect, test } from 'vitest';
import { Material } from '../types.ts';
import { fill } from '../sim/testing.ts';
import { agree, arena, createRig, straight, type Link, type RigOptions } from './rig.testing.ts';

/** Runs 20 s of fighting and holds every confirmed tick against a straight run. */
function match(name: string, options: RigOptions & { stalls?: boolean }) {
  const rig = createRig(options);
  rig.run(23_000);
  const { phones } = rig;
  const confirmed = Math.min(...phones.map((p) => p.net.confirmed()));
  const expected = straight(
    phones,
    Math.max(...phones.map((p) => p.net.confirmed())),
    options.seed,
    {},
    undefined,
    options.level,
  );
  expect(agree(phones, expected)).toBeGreaterThanOrEqual(phones.length * 8);
  const stats = phones.map((p) => p.net.stats());
  const frames = phones.reduce((sum, p) => sum + p.frames, 0);
  const again = stats.reduce((sum, s) => sum + s.resimulated, 0);
  const worst = Math.max(...stats.map((s) => s.maxRewind));
  const waited = stats.reduce((sum, s) => sum + s.waited, 0);
  console.log(
    `${name}: ${confirmed} ticks, ${(again / frames).toFixed(2)} played again a frame, ` +
      `rewinds up to ${worst}, ${waited} waits`,
  );
  expect(worst).toBeLessThanOrEqual(12);
  if (!options.stalls) expect(waited).toBe(0);
  for (const p of phones) expect([p.log, p.net.stats().desyncs]).toEqual([[], 0]);
  return { rig, confirmed, expected };
}

const uneven = (a: number, b: number): Link => ({ lat: a < b ? 140 : 15, jitter: 15, loss: 0.03 });

test('two phones, a good link: shots, hits, digging and deaths all agree', () => {
  const { rig, confirmed } = match('2p 10 ms', { link: { lat: 10 } });
  expect(confirmed).toBeGreaterThan(1100);
  const [first] = rig.phones;
  const seen = new Set(first!.events.map((e) => e.type));
  for (const type of ['shot', 'impact', 'bump', 'shipHit', 'shipLost', 'respawn'] as const) {
    expect(seen).toContain(type);
  }
  expect(first!.world.level.terrain.log!.cells.length).toBeGreaterThan(500);
});

test.each([
  ['2p 60 ms, jitter, 5% loss', { lat: 60, jitter: 30, loss: 0.05, dup: 0.02 }],
  ['2p 150 ms, 5% loss', { lat: 150, loss: 0.05 }],
  ['2p 100 ms, much jitter and reordering', { lat: 100, jitter: 50, dup: 0.1 }],
])('%s', (name, link) => {
  match(name, { link, seed: 2 });
});

test('2p, 10% loss', () => {
  match('2p 80 ms, 10% loss', { link: { lat: 80, jitter: 20, loss: 0.1 }, seed: 3, stalls: true });
});

test('2p, one way much slower than the other', () => {
  match('2p 140/15 ms', { link: uneven, seed: 4 });
});

test.each([
  ['4p 60 ms', { lat: 60, jitter: 30, loss: 0.05, dup: 0.02 }],
  ['4p uneven', uneven],
])('%s', (name, link) => {
  match(name, { players: 4, link, seed: 5 });
});

/** The small cave with dirt all about the pads, so that the ships are for ever digging. */
function buried() {
  const level = arena();
  fill(level, 0, 140, 320, 60, Material.Dirt);
  return level;
}

test('2p, much digging on a bad link ends in step', () => {
  const link = { lat: 90, jitter: 40, loss: 0.08, dup: 0.05 };
  const { rig } = match('2p digging', { link, seed: 5, level: buried, stalls: true });
  const [first] = rig.phones;
  expect(first!.events.filter((e) => e.type === 'plough').length).toBeGreaterThan(10);
  expect(first!.world.level.terrain.log!.cells.length).toBeGreaterThan(2000);
});
