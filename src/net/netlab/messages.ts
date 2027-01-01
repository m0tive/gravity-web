/**
 * Everything the other phone says, checked. Nothing it says can start a test, a scan or the
 * microphone here: the most it gets is an answer to a connection it offers, to addresses of the
 * sorts a browser gives out. To be removed with `netlab/`.
 */
import { STEPS, type Facts, type Outcome, type Step } from './decide.ts';
import { isPrivate } from './targets.ts';

export type Message =
  | { t: 'hello' }
  | { t: 'welcome' }
  | { t: 'go' }
  | { t: 'facts'; facts: Facts }
  | { t: 'outcome'; step: Step; outcome: Outcome }
  /** `d`: the sender is the one who offered attempt `n`. */
  | { t: 'sdp'; d: boolean; n: number; sdp: string }
  | { t: 'cand'; d: boolean; n: number; c: Candidate }
  | { t: 'done'; n: number };

export interface Candidate {
  type: 'host' | 'srflx';
  address: string;
  port: number;
  priority: number;
}

const NAME = /^[0-9a-f-]{8,40}\.local$/i;
const IPV6 = /^[0-9a-f:]{3,39}$/i;

function addressAllowed(type: string, address: string): boolean {
  if (NAME.test(address)) return type === 'host';
  if (address.includes(':')) return IPV6.test(address) && !/^(::|ff)/i.test(address);
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(address)) return false;
  const [a, b, ...rest] = address.split('.').map(Number) as [number, number, number, number];
  if ([a, b, ...rest].some((n) => n > 255) || a === 0 || a === 127 || a >= 224) return false;
  // A phone's own address is a private one, or a carrier's shared one.
  return type === 'srflx' || isPrivate(address) || (a === 100 && b >= 64 && b <= 127);
}

/** A UDP candidate line as its parts, or null if it is not one to be tried. */
export function parseCandidate(line: unknown): Candidate | null {
  if (typeof line !== 'string' || line.length > 300) return null;
  const words = line.trim().split(/\s+/);
  const [, component, protocol, priority, address = '', port, typ, type = ''] = words;
  if (component !== '1' || protocol?.toLowerCase() !== 'udp' || typ !== 'typ') return null;
  return checkCandidate({ type, address, port: Number(port), priority: Number(priority) });
}

export function checkCandidate(value: unknown): Candidate | null {
  if (typeof value !== 'object' || value === null) return null;
  const { type, address, port, priority } = value as Record<string, unknown>;
  if ((type !== 'host' && type !== 'srflx') || typeof address !== 'string') return null;
  if (!whole(port, type === 'host' ? 1024 : 1, 65_535) || !whole(priority, 1, 2 ** 32)) return null;
  return addressAllowed(type, address) ? { type, address, port, priority } : null;
}

/** The line built afresh, so that nothing else comes through. */
export const candidateLine = (c: Candidate): string =>
  `candidate:1 1 udp ${c.priority} ${c.address} ${c.port} typ ${c.type}` +
  (c.type === 'srflx' ? ' raddr 0.0.0.0 rport 0' : '');

/** A description with no candidates in it (those come one by one, checked) and data only. */
export function cleanSdp(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 8000) return null;
  const lines = value.split(/\r?\n/).filter((l) => !/^a=(candidate|end-of-candidates)/.test(l));
  const media = lines.filter((l) => l.startsWith('m='));
  return media.length === 1 && media[0]!.startsWith('m=application') ? lines.join('\r\n') : null;
}

const whole = (n: unknown, low: number, high: number): n is number =>
  Number.isInteger(n) && (n as number) >= low && (n as number) <= high;

const WORDS =
  /^(host|srflx|prflx|relay|udp|tcp|ipv4|ipv6|global|local|mdns|name|unknown|other|>| )*$/;

export const checkWon = (won: unknown): string =>
  typeof won === 'string' && won.length <= 60 && WORDS.test(won) ? won : '';

export function parseMessage(value: unknown): Message | null {
  if (typeof value !== 'object' || value === null) return null;
  const m = value as Record<string, unknown>;
  switch (m.t) {
    case 'hello':
    case 'welcome':
    case 'go':
      return { t: m.t };
    case 'facts': {
      const f = m.facts as Partial<Facts> | undefined;
      if (typeof f !== 'object' || f === null) return null;
      const hairpin = f.hairpin === 'yes' || f.hairpin === 'no' ? f.hairpin : 'unknown';
      const facts: Facts = {
        mdns: f.mdns === true,
        ipv4: f.ipv4 === true,
        ipv6: f.ipv6 === true,
        stun: f.stun === true,
        hairpin,
      };
      return { t: 'facts', facts };
    }
    case 'outcome': {
      const o = m.outcome as Partial<Outcome> | undefined;
      const step = STEPS.find((s) => s === m.step);
      if (!step || typeof o !== 'object' || o === null || !whole(o.tries, 1, 99)) return null;
      const outcome = { ok: o.ok === true, tries: o.tries, won: checkWon(o.won) };
      return { t: 'outcome', step, outcome };
    }
    case 'sdp': {
      const sdp = cleanSdp(m.sdp);
      return sdp && whole(m.n, 1, 999) ? { t: 'sdp', d: m.d === true, n: m.n, sdp } : null;
    }
    case 'cand': {
      const c = checkCandidate(m.c);
      return c && whole(m.n, 1, 999) ? { t: 'cand', d: m.d === true, n: m.n, c } : null;
    }
    case 'done':
      return whole(m.n, 1, 999) ? { t: 'done', n: m.n } : null;
    default:
      return null;
  }
}
