/**
 * What may be said about a connection attempt: kinds and counts. Nothing here gives back an
 * address, a port, a name or an id of any sort, so what it returns can go in the log. Every word in
 * its output is one of its own.
 */

const TYPES = ['host', 'srflx', 'prflx', 'relay'];
const PROTOCOLS = ['udp', 'tcp'];
const PAIR_STATES = [
  'frozen',
  'waiting',
  'in-progress',
  'inprogress',
  'failed',
  'succeeded',
  'cancelled',
];

export type Tally = Record<string, number>;

export interface PairSummary {
  pairs: number;
  states: Tally;
  /** Checks sent and received, and responses to ours; left out where the browser doesn't say. */
  sent?: number;
  received?: number;
  responses?: number;
  /** The kinds of the pair in use, ours first. */
  won?: string;
}

const oneOf = (list: string[], value: unknown): string => {
  const word = typeof value === 'string' ? value.toLowerCase() : '';
  return list.includes(word) ? word : 'other';
};

/** 'ipv4', 'ipv6 global', 'ipv6 local', 'mdns' (a .local name), or nothing if not given. */
function addressKind(address: unknown): string {
  if (typeof address !== 'string' || address === '') return '';
  if (/\.local$/i.test(address)) return 'mdns';
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(address)) return 'ipv4';
  // Global unicast is 2000::/3.
  if (address.includes(':')) {
    return /^\[?[23][0-9a-f]{3}:/i.test(address) ? 'ipv6 global' : 'ipv6 local';
  }
  return 'name';
}

const kind = (type: unknown, protocol: unknown, address: unknown): string =>
  [oneOf(TYPES, type), oneOf(PROTOCOLS, protocol), addressKind(address)].filter(Boolean).join(' ');

/** The kind of a candidate line, or null for none (the end of the list). */
export function candidateKind(line: unknown): string | null {
  if (typeof line !== 'string') return null;
  const words = line.trim().split(/\s+/);
  const typ = words.indexOf('typ');
  return typ < 0 ? null : kind(words[typ + 1], words[2], words[4]);
}

export function tally(words: string[]): Tally {
  const out: Tally = {};
  for (const word of words) out[word] = (out[word] ?? 0) + 1;
  return out;
}

type Stat = Record<string, unknown>;

/** From `getStats()`. Browsers differ in what they report, so anything may be missing. */
export function pairSummary(report: { forEach(fn: (stat: unknown) => void): void }): PairSummary {
  const all: Stat[] = [];
  report.forEach((stat) => {
    if (typeof stat === 'object' && stat !== null) all.push(stat as Stat);
  });
  const byId = new Map(all.filter((stat) => 'id' in stat).map((stat) => [stat.id, stat]));
  const pairs = all.filter((stat) => stat.type === 'candidate-pair');
  const out: PairSummary = {
    pairs: pairs.length,
    states: tally(pairs.map((pair) => oneOf(PAIR_STATES, pair.state))),
  };
  const sum = (key: string): number | undefined => {
    const given = pairs.map((pair) => pair[key]).filter((n) => typeof n === 'number');
    return given.length > 0 ? given.reduce((a, b) => a + b, 0) : undefined;
  };
  const counts = {
    sent: sum('requestsSent'),
    received: sum('requestsReceived'),
    responses: sum('responsesReceived'),
  };
  for (const [key, n] of Object.entries(counts)) {
    if (n !== undefined) out[key as keyof typeof counts] = n;
  }
  const chosen = all.find((stat) => stat.type === 'transport')?.selectedCandidatePairId;
  const won =
    pairs.find((pair) => pair.id === chosen) ??
    // Firefox marks the pair itself.
    pairs.find((pair) => pair.selected === true) ??
    pairs.find((pair) => pair.nominated === true && pair.state === 'succeeded');
  if (won) {
    const side = (id: unknown): string => {
      const c = byId.get(id);
      return c ? kind(c.candidateType, c.protocol, c.address ?? c.ip) : 'unknown';
    };
    out.won = `${side(won.localCandidateId)} > ${side(won.remoteCandidateId)}`;
  }
  return out;
}
