import { expect, test } from 'vitest';
import type { Link, Transport } from '../../net/transport.ts';
import { lagged, parseLag } from './lag.ts';

test('the switch is read', () => {
  expect(parseLag('100,40,5')).toEqual({ delay: 100, jitter: 40, loss: 0.05 });
  expect(parseLag('30')).toEqual({ delay: 30, jitter: 0, loss: 0 });
  expect(parseLag(null)).toBeNull();
  expect(parseLag('slow')).toBeNull();
});

test('packets are held back or lost, words are not', () => {
  const sent: string[] = [];
  const link = {
    sendPacket: (data: Uint8Array) => sent.push(`packet ${data[0]}`),
    sendText: (data: string) => sent.push(data),
  } as unknown as Link;
  const base: Transport = { open: () => ({ dial: () => link, close: () => {} }) };
  const held: (() => void)[] = [];
  const rolls = [0.9, 0.5, 0.01];
  const bad = lagged(
    base,
    { delay: 100, jitter: 40, loss: 0.05 },
    () => rolls.shift()!,
    (ms, fn) => {
      expect(ms).toBe(120);
      held.push(fn);
    },
  );
  const slow = bad.open('a', {} as never).dial('b');
  slow.sendPacket(Uint8Array.of(7));
  slow.sendPacket(Uint8Array.of(8));
  slow.sendText('hello');
  expect(sent).toEqual(['hello']);
  held.forEach((fn) => fn());
  expect(sent).toEqual(['hello', 'packet 7']);
});
