/** Game codes and join links. */

/** No vowels (no accidental words) and no pairs that look alike. */
export const CODE_ALPHABET = 'BCDFGHJKMNPQRTVWXY3479';
export const CODE_LENGTH = 5;

export type RandomBytes = (bytes: Uint8Array<ArrayBuffer>) => void;

export const cryptoBytes: RandomBytes = (bytes) => {
  crypto.getRandomValues(bytes);
};

/** Evenly spread over `alphabet`: bytes past the last whole round are thrown away. */
export function randomText(length: number, alphabet: string, random: RandomBytes): string {
  const limit = 256 - (256 % alphabet.length);
  const byte = new Uint8Array(1);
  let out = '';
  while (out.length < length) {
    random(byte);
    if (byte[0]! < limit) out += alphabet[byte[0]! % alphabet.length];
  }
  return out;
}

export function makeCode(random: RandomBytes = cryptoBytes): string {
  return randomText(CODE_LENGTH, CODE_ALPHABET, random);
}

const CODE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** What a person typed or pasted (a code or a whole join link) as a code, or null. */
export function parseCode(input: string): string | null {
  const linked = /#\/join\/([^/?&#\s]*)/i.exec(input);
  const code = (linked ? linked[1]! : input).replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

/** The link that joins a game. Only the page's address and the code: no query, nothing personal. */
export function joinLink(base: string, code: string): string {
  const url = new URL(base);
  return `${url.origin}${url.pathname}#/join/${code}`;
}
