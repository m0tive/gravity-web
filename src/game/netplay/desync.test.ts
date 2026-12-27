import { expect, test } from 'vitest';
import { digCircle, materialAt } from '../sim/index.ts';
import { Material } from '../types.ts';
import { createRig, type Phone } from './rig.testing.ts';

/** Fast links, so that no rewind takes back what is done to a world by hand. */
const rigOf = (players = 2) => createRig({ players, link: { lat: 4 } });

/** Changes one cell of ground, or one speed, on one phone only. */
function spoil(phone: Phone, how: 'cell' | 'speed'): void {
  const { terrain } = phone.world.level;
  if (how === 'speed') {
    const ship = phone.world.ships.find((s) => s.alive && !s.landed)!;
    ship.vx += 25;
    return;
  }
  for (let x = 0; x < terrain.width; x++) {
    if (materialAt(terrain, x, 20) !== Material.Dirt) continue;
    if (digCircle(terrain, x + 0.5, 20.5, 0.6)) return;
  }
  throw new Error('no dirt left');
}

/** Runs on until the worlds are apart and then together again. */
function heals(rig: ReturnType<typeof rigOf>, odd: number) {
  const { phones } = rig;
  const at = phones[0]!.net.tick();
  rig.until(() => phones.every((p) => p.net.stats().desyncs === 1), 3000);
  expect(phones[0]!.net.tick() - at).toBeLessThanOrEqual(60);
  rig.run(3000);
  expect(phones.map((p) => p.net.stats().repairs)).toEqual(phones.map((p) => +(p.seat === odd)));
  const last = Math.min(...phones.map((p) => Math.max(...p.hashes.keys())));
  expect(last).toBeGreaterThan(at + 120);
  for (const p of phones) {
    expect(p.net.status().phase).toBe('playing');
    expect(p.hashes.get(last)).toBe(phones[0]!.hashes.get(last));
    expect(p.log.join()).toContain('out of step at tick');
  }
}

test.each(['cell', 'speed'] as const)('one %s changed: found, repaired, in step', (how) => {
  const rig = rigOf();
  rig.run(5000);
  spoil(rig.phones[1]!, how);
  heals(rig, 1);
});

test('with two, the lower seat is right even when it is the one changed', () => {
  const rig = rigOf();
  rig.run(5000);
  spoil(rig.phones[0]!, 'cell');
  const dug = rig.phones[0]!.world.level.terrain.log!.cells;
  const cell = dug[dug.length - 1]!;
  heals(rig, 1);
  expect(rig.phones[1]!.world.level.terrain.cells[cell]).toBe(Material.Empty);
});

test('with four, the majority is right', () => {
  const rig = rigOf(4);
  rig.run(5000);
  spoil(rig.phones[0]!, 'speed');
  heals(rig, 0);
});

test('a second time ends the match', () => {
  const rig = rigOf();
  rig.run(5000);
  spoil(rig.phones[1]!, 'cell');
  heals(rig, 1);
  spoil(rig.phones[1]!, 'cell');
  rig.run(3000);
  for (const p of rig.phones) {
    expect(p.net.status().phase).toBe('broken');
    expect(p.net.status().reason).toContain('twice');
  }
});

test('a bad world is refused and does no harm', () => {
  const rig = rigOf();
  rig.run(3000);
  const phone = rig.phones[1]!;
  const t = phone.net.confirmed();
  for (const s of ['{', 'null', '{"tick":1}', JSON.stringify({ tick: t, ships: [] })]) {
    rig.deliver(1, 0, { m: 77, k: 'snap', t, h: 1, i: 0, n: 1, s });
  }
  rig.run(1000);
  expect(phone.net.status().phase).toBe('playing');
  expect(phone.net.stats().repairs).toBe(0);
  expect(phone.log.length).toBe(4);
});
