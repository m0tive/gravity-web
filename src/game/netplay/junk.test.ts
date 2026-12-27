import { expect, test } from 'vitest';
import { generator } from '../sim/bits.ts';
import { agree, createRig, straight } from './rig.testing.ts';
import { decodePacket, encodePacket, type Packet } from './wire.ts';

const packet: Packet = {
  matchId: 77,
  still: false,
  tick: 100,
  ack: 2,
  time: 5,
  echo: 4,
  hold: 1,
  first: 100,
  codes: [1, 2, 3],
};

test('a packet survives the trip and damaged ones do not', () => {
  const data = encodePacket(packet);
  expect(data.length).toBeLessThanOrEqual(1200);
  expect(decodePacket(data)).toEqual(packet);
  expect(decodePacket(data.slice(0, -1))).toBeNull();
  expect(decodePacket(new Uint8Array(40))).toBeNull();
  expect(decodePacket(new Uint8Array(0))).toBeNull();
});

test('junk changes nothing', () => {
  const rig = createRig({ link: { lat: 30 } });
  rig.run(5000);
  const random = generator(4);
  const messages: unknown[] = [
    null,
    7,
    'x',
    [],
    {},
    { m: 77 },
    { m: 77, k: 'nonsense' },
    { m: 77, k: 'constructor' },
    { m: 1, k: 'gone', seats: [{ seat: 0, have: 3, decided: true, codes: [] }] },
    { m: 77, k: 'gone', seats: [{ seat: 0 }] },
    { m: 77, k: 'hash', t: -30, h: 1 },
    { m: 77, k: 'go', in: 1e12 },
    { m: 77, k: 'snap', t: 30, h: 1, i: 5, n: 2, s: '' },
  ];
  for (let i = 0; i < 100; i++) {
    const noise = Uint8Array.from({ length: Math.floor(random() * 90) }, () => random() * 256);
    if (i % 2) noise[0] = 0x47;
    rig.deliver(0, 1, noise);
    rig.deliver(0, 1, messages[i % messages.length] as object);
  }
  const tick = rig.phones[0]!.net.tick();
  // Wrong match, wrong seat, absurd ticks, and more acknowledged than was ever sent.
  const bad: Partial<Packet>[] = [
    { matchId: 76, first: tick },
    { first: 1e6 },
    { tick: 1e6, first: tick },
    { ack: 1e6, first: tick },
  ];
  for (const part of bad) rig.deliver(0, 1, encodePacket({ ...packet, ...part }));
  for (const from of [0, 2, -1, 9]) rig.deliver(0, from, encodePacket(packet));
  rig.run(3000);
  const expected = straight(rig.phones, rig.phones[0]!.net.confirmed());
  expect(agree(rig.phones, expected)).toBeGreaterThan(10);
  expect(rig.phones[0]!.net.status().phase).toBe('playing');
});
