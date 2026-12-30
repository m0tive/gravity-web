/**
 * For development: a bad link. Game packets leave late or not at all. The reliable messages are
 * left alone.
 */
import type { Link, LinkHandlers, Transport } from '../../net/transport.ts';

export interface Lag {
  /** One way, in ms, plus up to this much more. */
  delay: number;
  jitter: number;
  /** Share of packets lost, 0 to 1. */
  loss: number;
}

/** "100,40,5": delay ms, jitter ms, loss %. Null for anything else. */
export function parseLag(text: string | null): Lag | null {
  const [delay, jitter = 0, loss = 0] = (text ?? '').split(',').map(Number);
  if (!text || ![delay, jitter, loss].every((n) => Number.isFinite(n) && n! >= 0)) return null;
  return { delay: delay!, jitter, loss: loss / 100 };
}

export function lagged(
  transport: Transport,
  { delay, jitter, loss }: Lag,
  random: () => number = Math.random,
  later: (ms: number, fn: () => void) => void = (ms, fn) => void setTimeout(fn, ms),
): Transport {
  const slow = (link: Link): Link => ({
    id: link.id,
    get open() {
      return link.open;
    },
    get answered() {
      return link.answered;
    },
    get buffered() {
      return link.buffered;
    },
    listen: (handlers: LinkHandlers) => link.listen(handlers),
    sendText: (data) => link.sendText(data),
    sendPacket(data) {
      if (random() < loss) return;
      const copy = data.slice();
      later(delay + random() * jitter, () => link.sendPacket(copy));
    },
    close: () => link.close(),
  });
  return {
    open(id, handlers) {
      const endpoint = transport.open(id, {
        ...handlers,
        incoming: (link) => handlers.incoming(slow(link)),
      });
      return { dial: (to) => slow(endpoint.dial(to)), close: () => endpoint.close() };
    },
  };
}
