/**
 * A player in the same page as the host: an in-memory link into the host's room, beside whatever
 * transport that room has. It is as slow as a fair connection, so that the match is a true test.
 */
import type { Clock, EndpointHandlers, Link, LinkHandlers, Transport } from './transport.ts';

/** One way: ms, up to this much more for game packets, and the share of those lost. */
export const LOCAL_LAG = { delay: 40, jitter: 15, loss: 0.01 };

interface End extends Link {
  other: End;
  handlers: LinkHandlers | null;
  shut: boolean;
  up(): void;
  down(): void;
}

function pair(clock: Clock, random: () => number, near: string, far: string): [End, End] {
  const end = (id: string): End => {
    /** Texts keep their order: never due before the one before. */
    let textDue = 0;
    let open = false;
    const link: End = {
      id,
      other: null as unknown as End,
      handlers: null,
      shut: false,
      buffered: 0,
      get open() {
        return open && !link.shut;
      },
      get answered() {
        return open;
      },
      listen: (handlers) => void (link.handlers = handlers),
      sendText(data) {
        if (!link.open) return;
        const now = clock.now();
        textDue = Math.max(textDue, now + LOCAL_LAG.delay);
        clock.after(textDue - now, () => {
          if (!link.other.shut) link.other.handlers?.text(data);
        });
      },
      sendPacket(data) {
        if (!link.open || random() < LOCAL_LAG.loss) return;
        const copy = data.slice();
        clock.after(LOCAL_LAG.delay + random() * LOCAL_LAG.jitter, () => {
          if (!link.other.shut) link.other.handlers?.packet(copy);
        });
      },
      up() {
        if (link.shut) return;
        open = true;
        link.handlers?.open();
      },
      down() {
        if (link.shut) return;
        link.shut = true;
        link.handlers?.down();
      },
      close() {
        if (link.shut) return;
        link.shut = true;
        clock.after(LOCAL_LAG.delay, () => link.other.down());
      },
    };
    return link;
  };
  // Each end is known by who is at the other.
  const a = end(far);
  const b = end(near);
  a.other = b;
  b.other = a;
  return [a, b];
}

export interface LocalDoor {
  /** For the host's room: the transport given, which the player in this page can also reach. */
  host: Transport;
  /** For that player's room. It can only dial the host. */
  player: Transport;
}

export function localDoor(real: Transport, clock: Clock, random: () => number): LocalDoor {
  let host: { id: string; handlers: EndpointHandlers } | null = null;
  const links = new Set<End>();
  return {
    host: {
      open(id, handlers) {
        const opened = { id, handlers };
        host = opened;
        const endpoint = real.open(id, handlers);
        return {
          dial: (to) => endpoint.dial(to),
          close() {
            if (host === opened) {
              host = null;
              links.forEach((link) => link.close());
              links.clear();
            }
            endpoint.close();
          },
        };
      },
    },
    player: {
      open(id, handlers) {
        clock.after(0, () => handlers.ready());
        const mine: End[] = [];
        return {
          dial(to) {
            const [near, far] = pair(clock, random, id, to);
            mine.push(near);
            links.add(far);
            clock.after(LOCAL_LAG.delay, () => {
              if (near.shut) return;
              if (host?.id !== to) return handlers.noPeer(to);
              host.handlers.incoming(far);
              clock.after(LOCAL_LAG.delay, () => {
                near.up();
                far.up();
              });
            });
            return near;
          },
          close: () => mine.forEach((link) => link.close()),
        };
      },
    },
  };
}

/** A transport for when there is no matchmaking: the room opens, and nobody outside can get in. */
export function offlineTransport(clock: Clock): Transport {
  return {
    open(_, handlers) {
      clock.after(0, () => {
        handlers.ready();
        handlers.broker(false);
      });
      return {
        dial: () => {
          throw new Error('offline');
        },
        close() {},
      };
    },
  };
}
