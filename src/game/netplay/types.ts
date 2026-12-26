/** What the screens see of the engine. */
import type { GameEvent, ShipInput, World } from '../types.ts';
import type { Drawn } from './smoothing.ts';

export interface NetplayOptions {
  /** Fresh from createWorld(level, match.seed, players). */
  world: World;
  /** Your seat. */
  you: number;
  matchId: number;
  sendPacket(to: number | 'all', packet: Uint8Array): void;
  /** Reliable and ordered. */
  sendMessage(to: number | 'all', message: unknown): void;
  /** A clock in ms. */
  now(): number;
  /** For out-of-step reports. Defaults to console.warn. */
  log?: (line: string) => void;
}

export interface FrameResult {
  /** New ticks stepped. */
  steps: number;
  /** How far between the last two ticks to draw. */
  alpha: number;
  /** To play now; also left in `world.events`. */
  events: GameEvent[];
  /** The past was changed in this frame. */
  corrected: boolean;
}

export interface NetStatus {
  phase: 'counting' | 'playing' | 'waiting' | 'out-of-step' | 'over' | 'broken';
  /** Seats holding things up. */
  waitingFor: number[];
  /** Whole seconds of countdown left: 3, 2, 1; 0 once started, or before the time is agreed. */
  startsIn: number;
  /** Seats that have left. */
  gone: number[];
  /** Why it is broken, or "the other player left" (or team) when that is how it ended. */
  reason: string | null;
  result: { winner: number | null; scores: number[]; time: number } | null;
  /** Points by team on the confirmed tick. */
  score: number[];
}

export interface Netplay {
  /** Once per animation frame. `read` is called once for each new tick. */
  frame(elapsedMs: number, read: () => ShipInput): FrameResult;
  packet(from: number, data: Uint8Array): void;
  message(from: number, message: unknown): void;
  gone(seat: number): void;
  /** The same object until something in it changes. */
  status(): NetStatus;
  tick(): number;
  /** Every tick before this is final. */
  confirmed(): number;
  /** Where to draw a ship: between the last two ticks, with any correction eased in. */
  drawn(seat: number, alpha: number): Drawn;
  stats(): {
    resimulated: number;
    rewinds: number;
    maxRewind: number;
    /** Ticks not stepped for want of another's input. */
    waited: number;
    repairs: number;
    desyncs: number;
    /** The hash of the world as the game ended, or null. */
    endHash: number | null;
    /** Saves, events and hashes being held. */
    held: number;
  };
}
