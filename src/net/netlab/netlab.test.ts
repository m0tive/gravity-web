import { describe, expect, it } from 'vitest';
import { createLog } from '../../log/core.ts';
import { resultText, verdict, type Findings, type Outcome, type Step } from './decide.ts';
import { candidateLine, cleanSdp, parseCandidate, parseMessage } from './messages.ts';
import { isPrivate, LIMITS, NETWORKS, scanTargets, typedTargets } from './targets.ts';

const NAME = '3f2a9c1e-7b44-4d0a-9a51-0c6f1d2e8b90.local';
const facts = { mdns: true, ipv4: false, ipv6: false, stun: true, hairpin: 'no' } as const;
const ok = (won = 'host udp mdns > prflx udp ipv4'): Outcome => ({ ok: true, tries: 1, won });
const no: Outcome = { ok: false, tries: 7, won: '' };
const failed: Findings['outcomes'] = {
  'normal-a': no,
  'retry-a': no,
  'normal-b': no,
  'retry-b': no,
};
const says = (outcomes: Findings['outcomes'], more: Partial<typeof facts> | object = {}) =>
  verdict({ facts: { a: { ...facts, ...more }, b: facts }, outcomes });

describe('what the results mean', () => {
  it('tells the cases apart', () => {
    const fine = { 'normal-a': ok(), 'normal-b': ok() };
    expect(says(fine)).toContain('connect here');
    expect(says(fine, { stun: false })).toContain('STUN');
    const srflx = ok('srflx udp ipv4 > srflx udp ipv4');
    expect(says({ 'normal-a': srflx, 'normal-b': srflx })).toContain('by way of the router');
    expect(says({ 'normal-a': ok(), 'normal-b': no, 'retry-b': no })).toContain('first phone');
    expect(says({ 'normal-a': no, 'retry-a': ok(), 'normal-b': ok() })).toContain('first try');
    expect(says({ 'normal-a': ok() })).toContain('Still testing');
    expect(says({ 'normal-a': no })).toBe('Testing...');
    expect(says(failed)).toContain('buttons below');
    for (const step of ['typed', 'scan', 'mic'] as Step[]) {
      expect(says({ ...failed, typed: no, [step]: ok() })).toContain('names are probably blocked');
    }
    expect(says({ ...failed, typed: no })).toContain('keeps the phones apart');
    expect(says({ ...failed, typed: no }, { stun: false })).toContain('UDP');
    const hairpin = { facts: { a: { ...facts, hairpin: 'yes' as const } }, outcomes: {} };
    expect(verdict({ ...hairpin, outcomes: { ...failed, scan: no } })).toContain('Not clear');
  });
});

describe('what may be tried', () => {
  it('takes a last number or a whole private address', () => {
    expect(typedTargets(' 23 ')).toEqual(NETWORKS.slice(0, 7).map(([net]) => `${net}.23`));
    expect(typedTargets('9')).toContain('172.20.10.9');
    expect(typedTargets('192.168.50.7')).toEqual(['192.168.50.7']);
    expect(typedTargets('10,1,2,3')).toEqual(['10.1.2.3']);
    for (const bad of ['', '0', '255', '8.8.8.8', '192.168.1', '192.168.1.255', 'a.local', '1e2'])
      expect(typedTargets(bad)).toBeNull();
    expect(isPrivate('172.32.0.1')).toBe(false);
    expect(isPrivate('192.168.1.999')).toBe(false);
  });

  it('keeps the scan within its limits and private', () => {
    const lists = scanTargets();
    expect(lists.length).toBeLessThanOrEqual(LIMITS.connections);
    for (const list of lists) {
      expect(list.length).toBeLessThanOrEqual(LIMITS.perConnection);
      expect(list.every(isPrivate)).toBe(true);
    }
    expect(LIMITS.scanMs).toBeLessThanOrEqual(30_000);
  });
});

describe('what the other phone says', () => {
  const line = (address: string, port: number, type = 'host', protocol = 'udp') =>
    `candidate:842 1 ${protocol} 2122260223 ${address} ${port} typ ${type} generation 0 ufrag x`;

  it('takes only candidates of the sorts a browser gives, rebuilt', () => {
    const c = parseCandidate(line(NAME, 50_000))!;
    expect(candidateLine(c)).toBe(`candidate:1 1 udp 2122260223 ${NAME} 50000 typ host`);
    expect(parseCandidate(line('84.213.17.201', 40, 'srflx'))).not.toBeNull();
    for (const bad of [
      line('84.213.17.201', 5000),
      line('192.168.1.2', 53),
      line('192.168.1.2', 70_000),
      line('224.0.0.251', 5353),
      line('127.0.0.1', 5000),
      line('example.com', 5000),
      line('router.local', 5000),
      line('192.168.1.2', 5000, 'relay'),
      line('192.168.1.2', 5000, 'host', 'tcp'),
    ])
      expect(parseCandidate(bad)).toBeNull();
  });

  it('drops candidates hidden in a description, and anything but data', () => {
    const sdp = `v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=${line('192.168.1.2', 5000)}\r\n`;
    expect(cleanSdp(sdp)).not.toContain('candidate');
    expect(cleanSdp(`${sdp}m=audio 9 RTP/AVP 0\r\n`)).toBeNull();
  });

  it('has no message that starts anything, and checks the rest', () => {
    for (const t of ['scan', 'mic', 'typed', 'press']) expect(parseMessage({ t })).toBeNull();
    const c = { type: 'host', address: '8.8.8.8', port: 5000, priority: 1 };
    expect(parseMessage({ t: 'cand', d: true, n: 1, c })).toBeNull();
    expect(parseMessage({ t: 'outcome', step: 'x', outcome: no })).toBeNull();
    expect(parseMessage({ t: 'outcome', step: 'scan', outcome: ok('at 192.168.1.2') })).toEqual({
      t: 'outcome',
      step: 'scan',
      outcome: { ok: true, tries: 1, won: '' },
    });
  });
});

describe('the result to copy or log', () => {
  it('has kinds and outcomes, and nothing of any address', () => {
    const secrets = ['192.168', '84.213', '.local', '3f2a9c1e', '50000', 'BCDFG', 'MyPhone'];
    const dirty = `192.168.1.23:50000 84.213.17.201 ${NAME} BCDFG MyPhone`;
    const heard = [
      { t: 'facts', facts: { ...facts, hairpin: dirty, name: dirty } },
      { t: 'outcome', step: 'typed', outcome: { ok: true, tries: 1, won: dirty, typed: dirty } },
    ].map(parseMessage);
    const findings: Findings = { facts: {}, outcomes: { ...failed } };
    for (const m of heard) {
      if (m?.t === 'facts') findings.facts.b = m.facts;
      if (m?.t === 'outcome') findings.outcomes[m.step] = m.outcome;
    }
    const log = createLog();
    log.note('netlab', { ...findings.facts.b, ...findings.outcomes.typed });
    const text = resultText(findings);
    expect(text).toContain('Typed number: connected');
    for (const secret of secrets) {
      expect(text).not.toContain(secret);
      expect(log.report()).not.toContain(secret);
    }
  });
});
