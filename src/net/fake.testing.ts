/**
 * For tests: a clock moved by hand, and a network in memory with delay, loss, reordering, pairs that
 * cannot connect and dropped connections. The reliable channel keeps order and loses nothing.
 */
import type { RoomDeps } from './core.ts';
import type { Clock, EndpointHandlers, Link, LinkHandlers, Transport } from './transport.ts';

export class FakeClock implements Clock {
  private time = 1000;
  private order = 0;
  private tasks: { at: number; order: number; fn: () => void }[] = [];

  now = (): number => this.time;

  after = (ms: number, fn: () => void): void => {
    this.tasks.push({ at: this.time + ms, order: this.order++, fn });
  };

  every = (ms: number, fn: () => void): (() => void) => {
    let stopped = false;
    const run = () => {
      if (stopped) return;
      fn();
      this.after(ms, run);
    };
    this.after(ms, run);
    return () => {
      stopped = true;
    };
  };

  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      let next = -1;
      this.tasks.forEach((task, i) => {
        const best = this.tasks[next];
        if (task.at > end) return;
        if (!best || task.at < best.at || (task.at === best.at && task.order < best.order))
          next = i;
      });
      if (next < 0) break;
      const [task] = this.tasks.splice(next, 1);
      this.time = task!.at;
      task!.fn();
    }
    this.time = end;
  }
}

class FakeLink implements Link {
  other!: FakeLink;
  open = false;
  dead = false;
  answered = false;
  /** A pair with no way between them: closing one end is not heard at the other. */
  noPath = false;
  buffered = 0;
  private handlers: LinkHandlers | null = null;
  private textDue = 0;

  constructor(
    readonly id: string,
    readonly owner: string,
    private net: FakeNet,
  ) {}

  listen(handlers: LinkHandlers): void {
    this.handlers = handlers;
  }

  private cut(): boolean {
    return this.net.isCut(this.owner, this.id);
  }

  sendText(data: string): void {
    if (!this.open || this.cut()) return;
    const now = this.net.clock.now();
    // Ordered: never ahead of what went before.
    this.textDue = Math.max(this.textDue, now + this.net.delay);
    this.net.clock.after(this.textDue - now, () => {
      if (this.other.open) this.other.handlers?.text(data);
    });
  }

  sendPacket(data: Uint8Array): void {
    if (!this.open || this.cut() || this.net.chance() < this.net.loss) return;
    const copy = data.slice();
    this.net.clock.after(this.net.delay + this.net.chance() * this.net.jitter, () => {
      if (this.other.open) this.other.handlers?.packet(copy);
    });
  }

  opened(): void {
    if (this.dead) return;
    this.open = true;
    this.handlers?.open();
  }

  failed(): void {
    if (this.dead) return;
    this.dead = true;
    this.open = false;
    this.handlers?.down();
  }

  close(): void {
    if (this.dead) return;
    this.dead = true;
    this.open = false;
    if (!this.cut() && !this.noPath)
      this.net.clock.after(this.net.delay, () => this.other.failed());
  }
}

interface Node {
  handlers: EndpointHandlers;
  links: FakeLink[];
}

export class FakeNet {
  readonly clock = new FakeClock();
  delay = 20;
  jitter = 0;
  loss = 0;
  /** The matchmaking service is unreachable. */
  brokerDown = false;
  /** Every id is taken this many times over. */
  takenIds = 0;
  /** How long a new link takes to open, if not as long as two messages. */
  openMs: number | null = null;
  private nodes = new Map<string, Node>();
  private refused: ((a: string, b: string) => boolean)[] = [];
  private unreachable = new Set<string>();
  private cuts: ((a: string, b: string) => boolean)[] = [];
  private seed = 1;

  /** Repeatable "random" numbers in [0, 1). */
  chance = (): number => {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  };

  deps = (): RoomDeps => ({
    transport: this.transport,
    clock: this.clock,
    random: (bytes) => {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(this.chance() * 256);
    },
    onPageHide: () => () => {},
  });

  /** The service drops everybody, or takes them back. Connections already made stay up. */
  broker(up: boolean): void {
    for (const node of this.nodes.values()) node.handlers.broker(up);
  }

  /** Ids of everybody registered, in order of arrival. */
  ids(): string[] {
    return [...this.nodes.keys()];
  }

  /** These two will never manage to connect. */
  refuse(a: string, b: string): void {
    this.refused.push((x, y) => (x === a && y === b) || (x === b && y === a));
  }

  /** Nobody will manage to connect to this one. */
  refuseAll(id: string): void {
    this.refused.push((_, to) => to === id);
  }

  /** This one answers whoever dials it, and no link to it ever opens. */
  noPath(id: string): void {
    this.unreachable.add(id);
  }

  /** No two guests will manage to connect. */
  refuseGuestPairs(): void {
    this.refused.push((x, y) => x.includes('-g-') && y.includes('-g-'));
  }

  /** From now on nothing passes between the two, and neither is told. */
  cut(a: string, b: string): void {
    this.cuts.push((x, y) => (x === a && y === b) || (x === b && y === a));
  }

  isCut(a: string, b: string): boolean {
    return this.cuts.some((match) => match(a, b));
  }

  /** The connection between the two fails, and both are told. */
  fail(a: string, b: string): void {
    for (const link of this.nodes.get(a)?.links ?? []) {
      if (link.id !== b || link.dead) continue;
      link.other.failed();
      link.failed();
    }
  }

  readonly transport: Transport = {
    open: (id, handlers) => {
      const node: Node = { handlers, links: [] };
      this.clock.after(this.delay, () => {
        if (this.brokerDown) handlers.failed();
        else if (this.takenIds > 0) {
          this.takenIds--;
          handlers.idTaken();
        } else {
          this.nodes.set(id, node);
          handlers.ready();
        }
      });
      return {
        dial: (remote) => this.dial(id, node, remote),
        close: () => {
          if (this.nodes.get(id) === node) this.nodes.delete(id);
          for (const link of node.links) link.close();
        },
      };
    },
  };

  private dial(id: string, node: Node, remote: string): Link {
    const near = new FakeLink(remote, id, this);
    const far = new FakeLink(id, remote, this);
    near.other = far;
    far.other = near;
    node.links.push(near);
    this.clock.after(this.delay * 2, () => {
      const target = this.nodes.get(remote);
      if (!target) {
        node.handlers.noPeer(remote);
        return;
      }
      // A refused pair just never opens.
      if (near.dead || this.refused.some((match) => match(id, remote))) return;
      target.links.push(far);
      near.noPath = far.noPath = this.unreachable.has(remote);
      target.handlers.incoming(far);
      near.answered = true;
      if (near.noPath) return;
      this.clock.after(this.openMs ?? this.delay * 2, () => {
        near.opened();
        far.opened();
      });
    });
    return near;
  }

  /** What a page that crashed or was killed looks like: it stops, saying nothing. */
  vanish(id: string): void {
    for (const other of this.ids()) if (other !== id) this.cut(id, other);
  }
}
