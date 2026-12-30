/**
 * What the phones say to each other. Everything that arrives is checked here: its shape, its size and
 * its numbers. Who sent it is decided by the link it came on, never by what it says.
 */
import type { RoomProblem, Seat } from './types.ts';

export const PROTOCOL_VERSION = 1;
export const MAX_TEXT = 16_384;
export const MAX_APP = 12_000;
export const MAX_PACKET = 1200;

export interface MemberInfo {
  /** Id to dial. */
  id: string;
  /** Order of arrival (the host is 0). Of two guests, the later one dials. */
  join: number;
  seat: Seat;
  ready: boolean;
  gone: boolean;
}

export type Refusal = Extract<RoomProblem, 'full' | 'started' | 'version'>;

export type Message =
  | { t: 'hello'; v: number; build: string }
  | { t: 'welcome'; join: number; capacity: 2 | 4; levelId: string }
  | { t: 'refuse'; reason: Refusal }
  | { t: 'seats'; epoch: number; members: MemberInfo[] }
  /** The host chose another level. */
  | { t: 'level'; levelId: string }
  | { t: 'ready'; ready: boolean }
  | { t: 'move'; seat: Seat }
  /** Guest to host: every pair of mine for this `epoch` is direct or relayed. */
  | { t: 'linked'; epoch: number }
  | { t: 'start'; matchId: number; levelId: string; seed: number; seats: Seat[] }
  | { t: 'lobby' }
  /** `to`: pass it on (guest to host). `from`: passed on (host to guest). */
  | { t: 'app'; msg: unknown; to?: Seat; from?: Seat }
  | { t: 'bye' };

export const isSeat = (v: unknown): v is Seat => isCount(v) && v < 4;
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 64;
const isId = (v: unknown): v is string => isText(v) && /^[A-Za-z0-9-]+$/.test(v);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const distinct = (list: unknown[]) => new Set(list).size === list.length;

function parseMember(v: unknown): MemberInfo | null {
  if (!isObject(v)) return null;
  const { id, join, seat, ready, gone } = v;
  if (!isId(id) || !isCount(join) || !isSeat(seat)) return null;
  if (typeof ready !== 'boolean' || typeof gone !== 'boolean') return null;
  return { id, join, seat, ready, gone };
}

export function parseMessage(text: string): Message | null {
  if (text.length > MAX_TEXT) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  switch (v.t) {
    case 'hello':
      return isCount(v.v) && isText(v.build) ? { t: 'hello', v: v.v, build: v.build } : null;
    case 'welcome': {
      const { join, capacity, levelId } = v;
      if (!isCount(join) || (capacity !== 2 && capacity !== 4) || !isText(levelId)) return null;
      return { t: 'welcome', join, capacity, levelId };
    }
    case 'refuse':
      return v.reason === 'full' || v.reason === 'started' || v.reason === 'version'
        ? { t: 'refuse', reason: v.reason }
        : null;
    case 'seats': {
      if (!isCount(v.epoch) || !Array.isArray(v.members) || v.members.length > 4) return null;
      const members = v.members.map(parseMember);
      if (!members.every((m) => m !== null)) return null;
      const ok = (['id', 'join', 'seat'] as const).every((k) => distinct(members.map((m) => m[k])));
      return ok ? { t: 'seats', epoch: v.epoch, members } : null;
    }
    case 'level':
      return isText(v.levelId) ? { t: 'level', levelId: v.levelId } : null;
    case 'ready':
      return typeof v.ready === 'boolean' ? { t: 'ready', ready: v.ready } : null;
    case 'move':
      return isSeat(v.seat) ? { t: 'move', seat: v.seat } : null;
    case 'linked':
      return isCount(v.epoch) ? { t: 'linked', epoch: v.epoch } : null;
    case 'start': {
      const { matchId, levelId, seed, seats } = v;
      if (!isCount(matchId) || !isText(levelId) || !isCount(seed)) return null;
      if (!Array.isArray(seats) || !seats.every(isSeat) || !distinct(seats)) return null;
      return { t: 'start', matchId, levelId, seed, seats };
    }
    case 'lobby':
      return { t: 'lobby' };
    case 'app': {
      const { msg, to, from } = v;
      if (msg === undefined) return null;
      if (to !== undefined && !isSeat(to)) return null;
      if (from !== undefined && !isSeat(from)) return null;
      return { t: 'app', msg, to, from };
    }
    case 'bye':
      return { t: 'bye' };
    default:
      return null;
  }
}

/** Game channel frames: a kind byte and what follows it. */
export const DATA = 0;
export const PING = 1;
export const PONG = 2;
export const BYE = 3;
/** Guest to host: [UP, seat for, inner frame]. Host to guest: [DOWN, seat from, inner frame]. */
export const UP = 4;
export const DOWN = 5;

export function frame(head: number[], body: Uint8Array): Uint8Array {
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}

export function timeFrame(kind: typeof PING | typeof PONG, time: number): Uint8Array {
  const out = new Uint8Array(5);
  out[0] = kind;
  new DataView(out.buffer).setUint32(1, time >>> 0);
  return out;
}

export function frameTime(data: Uint8Array): number | null {
  if (data.length !== 5) return null;
  return new DataView(data.buffer, data.byteOffset, 5).getUint32(1);
}
