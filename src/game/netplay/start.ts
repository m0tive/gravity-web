/**
 * Getting everybody off the line together. Each phone says hello until the start. The lowest seat
 * still there waits until it has heard them all and measured the way to them, then names a time
 * 3 seconds off; each of the others takes off half its own round trip. Hosting plays no part.
 */
import type { Clock } from './clock.ts';

const COUNTDOWN_MS = 3000;
const HELLO_MS = 250;
/** Round trips wanted, or this long spent trying. */
const SAMPLES = 5;
const SETTLE_MS = 1500;

export interface Start {
  hello(from: number): void;
  go(from: number, ms: number, now: number): void;
  /** Call each frame. Says hello, and names the time if it falls to this phone. */
  run(now: number, others: readonly number[], clock: Clock): void;
  /** When the countdown ends, or null if not agreed yet. */
  at(): number | null;
  heard(seat: number): boolean;
}

export function createStart(
  me: number,
  send: (message: { k: 'hello' } | { k: 'go'; in: number }) => void,
  trip: (seat: number) => number | null,
): Start {
  const heard = new Set<number>();
  let at: number | null = null;
  let saidAt = -Infinity;
  let allSince: number | null = null;

  return {
    hello: (from) => void heard.add(from),
    go(from, ms, now) {
      heard.add(from);
      if (from < me) at ??= now + ms - (trip(from) ?? 0) / 2;
    },
    run(now, others, clock) {
      if (at !== null) return;
      if (now - saidAt >= HELLO_MS) {
        saidAt = now;
        send({ k: 'hello' });
      }
      if (others.some((seat) => seat < me || !heard.has(seat))) return;
      allSince ??= now;
      const measured = others.every((seat) => clock.samples(seat) >= SAMPLES);
      if (!measured && now - allSince < SETTLE_MS) return;
      at = now + COUNTDOWN_MS;
      send({ k: 'go', in: COUNTDOWN_MS });
    },
    at: () => at,
    heard: (seat) => heard.has(seat),
  };
}
