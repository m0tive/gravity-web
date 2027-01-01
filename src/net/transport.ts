/** What a room needs from the outside world. PeerJS in the game, an in-memory fake in tests. */

export interface LinkHandlers {
  /** Both channels are ready. */
  open(): void;
  /** From the reliable channel. */
  text(data: string): void;
  /** From the game channel: unordered, may be lost. */
  packet(data: Uint8Array): void;
  /** The connection closed or failed. */
  down(): void;
}

/** One connection to one other phone. */
export interface Link {
  /** The other end's id. */
  readonly id: string;
  readonly open: boolean;
  /** The other phone has answered our dial, whether or not the two can reach each other. */
  readonly answered: boolean;
  /** Bytes waiting on the game channel. */
  readonly buffered: number;
  listen(handlers: LinkHandlers): void;
  sendText(data: string): void;
  sendPacket(data: Uint8Array): void;
  close(): void;
}

export interface EndpointHandlers {
  /** Registered with the matchmaking service. */
  ready(): void;
  incoming(link: Link): void;
  /** The wanted id belongs to somebody else. */
  idTaken(): void;
  /** Nobody is registered under the id dialled. */
  noPeer(id: string): void;
  /** Never got as far as `ready`. */
  failed(): void;
  /** The service dropped out (false) or came back (true) after `ready`. */
  broker(up: boolean): void;
}

export interface Endpoint {
  dial(id: string): Link;
  close(): void;
}

export interface Transport {
  open(id: string, handlers: EndpointHandlers): Endpoint;
}

export interface Clock {
  now(): number;
  /** Runs `fn` every `ms` until the returned function is called. */
  every(ms: number, fn: () => void): () => void;
  after(ms: number, fn: () => void): void;
}

export const realClock: Clock = {
  now: () => performance.now(),
  every: (ms, fn) => {
    const timer = setInterval(fn, ms);
    return () => clearInterval(timer);
  },
  after: (ms, fn) => {
    setTimeout(fn, ms);
  },
};
