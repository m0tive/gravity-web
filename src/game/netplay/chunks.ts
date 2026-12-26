/** A world as JSON, cut into messages small enough to send, and put together again. */

/** Escaped inside a message a part can double, and a message holds 12,000 characters. */
const PART = 5500;

export function split(text: string): string[] {
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += PART) parts.push(text.slice(i, i + PART));
  return parts;
}

export interface Joiner {
  /** Returns the whole text once its last part is in. Parts arrive in order from one sender. */
  add(from: number, tick: number, i: number, n: number, part: string): string | null;
}

export function createJoiner(): Joiner {
  let key = '';
  let parts: string[] = [];
  return {
    add(from, tick, i, n, part) {
      const next = `${from} ${tick} ${n}`;
      if (i === 0) {
        key = next;
        parts = [];
      }
      if (next !== key || i !== parts.length) return null;
      parts.push(part);
      if (parts.length < n) return null;
      const text = parts.join('');
      key = '';
      parts = [];
      return text;
    },
  };
}
