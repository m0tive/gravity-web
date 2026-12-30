/**
 * The transport over PeerJS. PeerJS finds the other phone and gives a reliable channel; the game
 * channel is a second one that we open on the same connection, the same way at both ends.
 * PeerJS is loaded only when a room is opened, so that solo players never download it.
 */
import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import { note } from '../log/index.ts';
import { ICE_SERVERS } from './ice.ts';
import { watchIce, type IceWatch } from './iceWatch.ts';
import type { Endpoint, EndpointHandlers, Link, LinkHandlers, Transport } from './transport.ts';

/** Both ends must use the same number. High, so that it stays clear of PeerJS's own channel. */
const GAME_CHANNEL_ID = 100;
const RECONNECT_MS = 2000;

export interface PeerTransportOptions {
  /** Another matchmaking server than PeerJS's public one. */
  broker?: Pick<PeerOptions, 'host' | 'port' | 'path' | 'secure' | 'key'>;
  iceServers?: RTCIceServer[];
}

class PeerLink implements Link {
  private handlers: LinkHandlers | null = null;
  private game: RTCDataChannel | null = null;
  private dead = false;
  private opened = false;
  private watch: IceWatch | null = null;
  answered = false;

  constructor(
    readonly id: string,
    private conn: DataConnection | null,
    side: 'dial' | 'answer',
  ) {
    const pc = conn?.peerConnection;
    if (!conn || !pc) {
      this.dead = true;
      return;
    }
    this.watch = watchIce(pc, side, note);
    // Latched: a closed connection forgets.
    pc.addEventListener('signalingstatechange', () => {
      if (pc.remoteDescription) this.answered = true;
    });
    const game = pc.createDataChannel('game', {
      negotiated: true,
      id: GAME_CHANNEL_ID,
      ordered: false,
      maxRetransmits: 0,
    });
    game.binaryType = 'arraybuffer';
    game.onopen = () => this.checkOpen();
    game.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) this.handlers?.packet(new Uint8Array(event.data));
    };
    game.onclose = () => this.drop();
    this.game = game;
    conn.on('open', () => this.checkOpen());
    conn.on('data', (data) => {
      if (typeof data === 'string') this.handlers?.text(data);
    });
    conn.on('close', () => this.drop());
    conn.on('error', () => this.drop());
    // PeerJS says nothing when a connection fails before it opened.
    pc.addEventListener('iceconnectionstatechange', () => {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') this.drop();
    });
  }

  get open(): boolean {
    return !this.dead && this.opened;
  }

  get buffered(): number {
    return this.game?.bufferedAmount ?? 0;
  }

  private checkOpen(): void {
    if (this.dead || this.opened) return;
    if (!this.conn?.open || this.game?.readyState !== 'open') return;
    this.opened = true;
    this.watch?.opened();
    this.handlers?.open();
  }

  private drop(): void {
    if (this.dead) return;
    this.close();
    this.handlers?.down();
  }

  listen(handlers: LinkHandlers): void {
    this.handlers = handlers;
    // A dial that could not even start.
    if (this.dead) queueMicrotask(() => this.handlers?.down());
  }

  sendText(data: string): void {
    // Without waiting for the game channel: a hello may be answered before that is open here.
    if (!this.dead && this.conn?.open) void this.conn.send(data);
  }

  sendPacket(data: Uint8Array): void {
    if (this.open && this.game?.readyState === 'open') {
      this.game.send(data as Uint8Array<ArrayBuffer>);
    }
  }

  close(): void {
    this.watch?.ended();
    this.dead = true;
    this.conn?.close();
  }
}

export function peerTransport(options: PeerTransportOptions = {}): Transport {
  return {
    open(id: string, handlers: EndpointHandlers): Endpoint {
      let peer: Peer | null = null;
      let closed = false;
      let ready = false;
      let down = false;
      let retry: ReturnType<typeof setTimeout> | undefined;

      const start = (PeerClass: typeof Peer) => {
        if (closed) return;
        const made = new PeerClass(id, {
          ...options.broker,
          config: { iceServers: options.iceServers ?? ICE_SERVERS, sdpSemantics: 'unified-plan' },
        });
        peer = made;
        made.on('open', () => {
          if (!ready) {
            ready = true;
            handlers.ready();
          } else if (down) {
            down = false;
            handlers.broker(true);
          }
        });
        made.on('connection', (conn) => handlers.incoming(new PeerLink(conn.peer, conn, 'answer')));
        made.on('disconnected', () => {
          if (closed || !ready) return;
          if (!down) {
            down = true;
            handlers.broker(false);
          }
          clearTimeout(retry);
          retry = setTimeout(() => {
            if (!closed && !made.destroyed && made.disconnected) made.reconnect();
          }, RECONNECT_MS);
        });
        made.on('error', (error) => {
          if (closed) return;
          if (error.type === 'peer-unavailable') {
            handlers.noPeer(error.message.split(' ').pop() ?? '');
          } else if (!ready && error.type === 'unavailable-id') handlers.idTaken();
          else if (!ready && error.type !== 'webrtc') handlers.failed();
        });
      };

      import('peerjs').then(
        (module) => start(module.Peer),
        () => {
          if (!closed) handlers.failed();
        },
      );

      return {
        dial(remote: string): Link {
          // `connect` gives nothing back while the matchmaking service is away.
          const conn = peer?.connect(remote, { reliable: true, serialization: 'raw' });
          return new PeerLink(remote, conn ?? null, 'dial');
        },
        close() {
          closed = true;
          clearTimeout(retry);
          peer?.destroy();
        },
      };
    },
  };
}
