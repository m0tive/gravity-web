/** Mixing numbers into 32-bit hashes, the same in every engine. */
const view = new DataView(new ArrayBuffer(8));

export function mixInt(h: number, word: number): number {
  h = Math.imul(h ^ word, 0x9e3779b1);
  return h ^ (h >>> 15);
}

/** Mixes in the exact bits of a number. Minus zero counts as zero, as it does after JSON. */
export function mixFloat(h: number, value: number): number {
  view.setFloat64(0, value + 0, true);
  return mixInt(mixInt(h, view.getUint32(0, true)), view.getUint32(4, true));
}

/** mulberry32: repeatable numbers in [0, 1) from a seed. */
export function generator(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
