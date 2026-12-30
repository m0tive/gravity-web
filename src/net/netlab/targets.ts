/** Which addresses the two buttons may try, and no others. To be removed with `netlab/`. */

export const LIMITS = {
  /** One connection for each network of the scan, so this many at once. */
  connections: 8,
  perConnection: 254,
  scanMs: 30_000,
};

/** The usual home networks: [first three numbers, highest last number]. The last is an iPhone hotspot. */
export const NETWORKS: readonly (readonly [string, number])[] = [
  ['192.168.0', 254],
  ['192.168.1', 254],
  ['192.168.4', 254],
  ['192.168.68', 254],
  ['192.168.86', 254],
  ['192.168.178', 254],
  ['10.0.0', 254],
  ['172.20.10', 14],
];

export function isPrivate(address: string): boolean {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address)?.slice(1).map(Number);
  if (!parts || parts.some((n) => n > 255)) return false;
  const [a, b] = parts as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** What was typed: a last number (tried on each usual network) or a whole private address. */
export function typedTargets(text: string): string[] | null {
  const typed = text.trim().replace(/,/g, '.');
  if (/^\d{1,3}$/.test(typed)) {
    const last = Number(typed);
    const found = NETWORKS.filter(([, top]) => last >= 1 && last <= top);
    return found.length > 0 ? found.map(([net]) => `${net}.${last}`) : null;
  }
  const last = Number(typed.split('.').at(-1));
  return isPrivate(typed) && last >= 1 && last <= 254 ? [typed] : null;
}

/** One list for each connection of the scan. */
export const scanTargets = (): string[][] =>
  NETWORKS.slice(0, LIMITS.connections).map(([net, top]) =>
    Array.from({ length: Math.min(top, LIMITS.perConnection) }, (_, i) => `${net}.${i + 1}`),
  );
