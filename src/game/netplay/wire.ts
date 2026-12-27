/** The unreliable packet: buttons not yet acknowledged, and what is needed to match clocks. */

export interface Packet {
  matchId: number;
  /** The sender is not stepping (waiting, or not started), so don't run its clock forward. */
  still: boolean;
  /** The sender's tick, with a fraction. */
  tick: number;
  /** Ticks of the receiver's input that the sender has. */
  ack: number;
  /** The sender's clock in ms, and the last one heard from the receiver, held for `hold` ms. */
  time: number;
  echo: number | null;
  hold: number;
  /** Tick of the first input. */
  first: number;
  codes: number[];
}

const KIND = 0x47;
const HEADER = 29;
/** Inputs in one packet at most: about 160 bytes. */
export const MAX_CODES = 64;

export function encodePacket(p: Packet): Uint8Array {
  const data = new Uint8Array(HEADER + p.codes.length * 2);
  const view = new DataView(data.buffer);
  view.setUint8(0, KIND);
  view.setUint8(1, (p.still ? 1 : 0) | (p.echo === null ? 0 : 2));
  view.setUint32(2, p.matchId >>> 0);
  view.setUint32(6, Math.floor(p.tick * 256));
  view.setUint32(10, p.ack);
  view.setUint32(14, p.time >>> 0);
  view.setUint32(18, (p.echo ?? 0) >>> 0);
  view.setUint16(22, Math.min(65535, Math.max(0, Math.round(p.hold))));
  view.setUint32(24, p.first);
  view.setUint8(28, p.codes.length);
  p.codes.forEach((code, i) => view.setUint16(HEADER + i * 2, code));
  return data;
}

/** Null for anything that is not a well formed packet. */
export function decodePacket(data: Uint8Array): Packet | null {
  if (data.length < HEADER || data[0] !== KIND) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint8(28);
  if (count > MAX_CODES || data.length !== HEADER + count * 2) return null;
  const flags = view.getUint8(1);
  return {
    matchId: view.getUint32(2),
    still: (flags & 1) !== 0,
    tick: view.getUint32(6) / 256,
    ack: view.getUint32(10),
    time: view.getUint32(14),
    echo: flags & 2 ? view.getUint32(18) : null,
    hold: view.getUint16(22),
    first: view.getUint32(24),
    codes: Array.from({ length: count }, (_, i) => view.getUint16(HEADER + i * 2)),
  };
}
