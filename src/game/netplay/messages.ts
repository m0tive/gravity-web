/** The reliable messages, and the checking of what arrives. */

/** One gone player, as the sender of a report knows them. */
export interface GoneEntry {
  seat: number;
  /** Ticks of their input the sender has, or the tick agreed if `decided`. */
  have: number;
  decided: boolean;
  /** Their input for the ticks up to `have`, newest last. */
  codes: number[];
}

export type Message = { m: number } & (
  | { k: 'hello' }
  /** The countdown ends `in` ms after this was sent. */
  | { k: 'go'; in: number }
  | { k: 'gone'; seats: GoneEntry[] }
  | { k: 'hash'; t: number; h: number }
  | { k: 'snap'; t: number; h: number; i: number; n: number; s: string }
  | { k: 'repaired'; t: number }
  /** Sent on reaching the end: the sender's last inputs, from tick `t`. */
  | { k: 'last'; t: number; codes: number[] }
);

export const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 2 ** 32;

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isCodes = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length <= 128 && v.every((c) => isCount(c) && c <= 0xffff);

const isEntry = (v: unknown): boolean =>
  isObject(v) &&
  isCount(v.seat) &&
  isCount(v.have) &&
  typeof v.decided === 'boolean' &&
  isCodes(v.codes) &&
  v.codes.length <= v.have;

/** Each seat once at most. */
const isReport = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.length <= 4 &&
  v.every(isEntry) &&
  new Set(v.map((e) => (e as GoneEntry).seat)).size === v.length;

/** Null for junk and for other matches. */
export function readMessage(data: unknown, matchId: number): Message | null {
  if (!isObject(data) || data.m !== matchId) return null;
  const ok = {
    hello: () => true,
    go: () => isCount(data.in) && data.in <= 10_000,
    gone: () => isReport(data.seats),
    hash: () => isCount(data.t) && isCount(data.h),
    snap: () =>
      isCount(data.t) &&
      isCount(data.h) &&
      isCount(data.i) &&
      isCount(data.n) &&
      data.n <= 200 &&
      data.i < data.n &&
      typeof data.s === 'string' &&
      data.s.length <= 12_000,
    repaired: () => isCount(data.t),
    last: () => isCount(data.t) && isCodes(data.codes),
  };
  const { k } = data;
  if (typeof k !== 'string' || !Object.hasOwn(ok, k)) return null;
  return ok[k as keyof typeof ok]() ? (data as unknown as Message) : null;
}
