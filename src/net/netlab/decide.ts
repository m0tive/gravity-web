/**
 * What the connection test found, and what that means. To be removed with the rest of `netlab/`.
 * Kinds and outcomes only: nothing here holds an address, a port, a name or what was typed.
 */

export const STEPS = [
  'normal-a',
  'retry-a',
  'normal-b',
  'retry-b',
  'typed',
  'scan',
  'mic',
] as const;
export type Step = (typeof STEPS)[number];
export const BUTTONS = ['typed', 'scan', 'mic'] as const;
export type Button = (typeof BUTTONS)[number];

/** 'a' pressed Start, 'b' typed the code. */
export type Side = 'a' | 'b';

export interface Facts {
  /** Offers a .local name, a plain IPv4 address, a public IPv6 one. */
  mdns: boolean;
  ipv4: boolean;
  ipv6: boolean;
  stun: boolean;
  /** Whether the router passes this phone's traffic back to itself. */
  hairpin: 'yes' | 'no' | 'unknown';
}

export interface Outcome {
  ok: boolean;
  tries: number;
  /** The kinds of the route used, such as 'host udp mdns > prflx udp ipv4'. */
  won: string;
}

export interface Findings {
  facts: Partial<Record<Side, Facts>>;
  outcomes: Partial<Record<Step, Outcome>>;
}

const AUTO: Step[] = ['normal-a', 'retry-a', 'normal-b', 'retry-b'];

/** Whether the four automatic tests have said all they will. */
export const autoDone = (o: Findings['outcomes']): boolean =>
  (['a', 'b'] as const).every((s) => o[`normal-${s}`]?.ok || o[`retry-${s}`]);

/** One line in plain words: what it means and what to try. */
export function verdict({ facts, outcomes }: Findings): string {
  const worked = AUTO.filter((step) => outcomes[step]?.ok);
  const bothStun = facts.a?.stun !== false && facts.b?.stun !== false;
  if (worked.length > 0) {
    if (!autoDone(outcomes)) return 'They can connect. Still testing...';
    const routes = worked.map((step) => outcomes[step]!.won);
    if (routes.every((won) => /^srflx.* > (srflx|prflx)/.test(won))) {
      return 'They connect, but only by way of the router: the direct way is probably blocked. The game should manage here.';
    }
    const starts = (side: Side) => worked.some((step) => step.endsWith(side));
    if (!starts('a') || !starts('b')) {
      return `They connect only when the ${starts('a') ? 'first' : 'second'} phone starts. Try hosting the game on that one.`;
    }
    if (!outcomes['normal-a']?.ok || !outcomes['normal-b']?.ok) {
      return 'They connect, but not always at the first try. In the game, try joining again.';
    }
    return bothStun
      ? 'These phones connect here. Probably nothing is blocking them.'
      : "These phones connect here, but one couldn't reach the address service (STUN): other networks may fail.";
  }
  if (!autoDone(outcomes)) return 'Testing...';
  const found = BUTTONS.filter((step) => outcomes[step]?.ok);
  if (found.length > 0) {
    return 'Local names are probably blocked: they connect once an address is known. The game could carry the address.';
  }
  if (!bothStun) {
    return "A phone couldn't reach the address service (STUN): UDP is probably blocked. Try another network or a hotspot.";
  }
  if (!BUTTONS.some((step) => outcomes[step])) {
    return "They can't connect by themselves. Try the buttons below to find out why.";
  }
  if (facts.a?.hairpin === 'no' || facts.b?.hairpin === 'no') {
    return 'The network probably keeps the phones apart. Try one phone as a hotspot; otherwise the game needs a relay.';
  }
  return 'Not clear: perhaps the phones are kept apart, or not on the same Wi-Fi. Check that, then try a hotspot.';
}

const STEP_WORDS: Record<Step, string> = {
  'normal-a': 'First phone starts',
  'retry-a': 'First phone, retrying',
  'normal-b': 'Second phone starts',
  'retry-b': 'Second phone, retrying',
  typed: 'Typed number',
  scan: 'Network scan',
  mic: 'Microphone',
};

export const outcomeText = (step: Step, o: Outcome): string =>
  `${STEP_WORDS[step]}: ${o.ok ? 'connected' : 'no'}${o.tries > 1 ? ` (${o.tries} tries)` : ''}`;

const yes = (value: boolean): string => (value ? 'yes' : 'no');

export const factsText = (f: Facts): string =>
  `hidden name ${yes(f.mdns)}, IPv4 ${yes(f.ipv4)}, IPv6 ${yes(f.ipv6)}, STUN ${yes(f.stun)}, hairpin ${f.hairpin}`;

/** For 'Copy result' and the log. */
export function resultText(findings: Findings): string {
  const lines = ['Connection test'];
  for (const side of ['a', 'b'] as const) {
    const f = findings.facts[side];
    if (f) lines.push(`${side === 'a' ? 'First' : 'Second'} phone: ${factsText(f)}`);
  }
  for (const step of STEPS) {
    const o = findings.outcomes[step];
    if (o) lines.push(outcomeText(step, o) + (o.won ? ` [${o.won}]` : ''));
  }
  lines.push(verdict(findings));
  return lines.join('\n');
}
