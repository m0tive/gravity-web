/** What the layer above sees of a room. */

export type Seat = number; // 0..3

export type RoomProblem =
  | 'no-such-room'
  | 'full'
  | 'started'
  | 'version'
  | 'no-answer' // the host is known to the matchmaking service but never answered
  | 'cannot-connect' // the two networks won't let the phones reach each other
  | 'broker' // the matchmaking service is not reachable
  | 'lost';

export interface SeatState {
  seat: Seat;
  you: boolean;
  /** The one who opened the room, and who starts the match instead of saying 'ready'. */
  host: boolean;
  ready: boolean;
  link: 'connecting' | 'direct' | 'relayed' | 'gone' | 'self';
  rtt: number | null;
}

export interface RoomState {
  role: 'host' | 'guest';
  phase: 'opening' | 'joining' | 'lobby' | 'playing' | 'closed';
  code: string;
  capacity: 2 | 4;
  levelId: string;
  seat: Seat | null;
  seats: SeatState[];
  problem: RoomProblem | null;
  /** Host only: somebody tried to get in and couldn't connect, and nobody has got in since. */
  joinFailed: boolean;
  /** Host only: `start()` would work now. */
  canStart: boolean;
}

export interface Match {
  matchId: number;
  levelId: string;
  seed: number;
  seats: Seat[];
}

export interface Room {
  state(): RoomState;
  /** The snapshot from `state()` stays the same object until something changes. */
  subscribe(fn: () => void): () => void;
  setReady(ready: boolean): void;
  moveTo(seat: Seat): void;
  /** Host only, in the lobby. A level the game doesn't have is ignored. Nobody stops being ready. */
  setLevel(levelId: string): void;
  /** Host only. Needs 2 or 4 seats filled, equal teams and every guest ready and linked. */
  start(): void;
  /** Host only. Everybody goes back to the lobby, not ready. */
  backToLobby(): void;
  leave(): void;
  onStart(fn: (match: Match) => void): () => void;
  /** Unreliable and unordered, up to 60 a second. */
  send(to: Seat | 'all', packet: Uint8Array): void;
  onPacket(fn: (from: Seat, packet: Uint8Array) => void): () => void;
  /** Reliable and ordered. `message` must be JSON. */
  sendApp(to: Seat | 'all', message: unknown): void;
  onApp(fn: (from: Seat, message: unknown) => void): () => void;
  onGone(fn: (seat: Seat) => void): () => void;
  /** Bytes waiting to be sent on the game channel: drop packets rather than queue when it grows. */
  buffered(): number;
}
