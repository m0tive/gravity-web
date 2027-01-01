import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLog } from '../log/core.ts';
import { candidateKind, pairSummary } from './iceReport.ts';
import { watchIce } from './iceWatch.ts';

/** Every kind, over IPv4 and IPv6: kind, address, port. */
const CANDIDATES: [string, string, number][] = [
  ['host udp ipv4', '192.168.86.23', 54321],
  ['host udp mdns', '3f2a9c1e-7b44-4d0a-9a51-0c6f1d2e8b90.local', 61234],
  ['host udp ipv6 global', '2a02:8071:5e40:9b00:1c3f:aa12:77de:41b9', 49877],
  ['host udp ipv6 local', 'fe80::a8bb:ccff:fedd:eeff', 50111],
  ['host tcp ipv4', '10.0.14.7', 9],
  ['srflx udp ipv4', '84.213.17.201', 37999],
  ['srflx udp ipv6 global', '2001:4860:4860::8888', 42424],
  ['prflx udp ipv4', '100.71.3.19', 45678],
  ['relay udp ipv4', '203.0.113.77', 58231],
  ['relay tcp ipv6 local', 'fd12:3456:789a::1', 33333],
];
const UFRAG = 'qZ4v';

const line = ([kind, address, port]: (typeof CANDIDATES)[number]) => {
  const [type, protocol] = kind.split(' ');
  return (
    `candidate:2938475610 1 ${protocol} 2122260223 ${address} ${port} typ ${type}` +
    ` raddr 172.16.254.3 rport 40404 generation 0 ufrag ${UFRAG} network-id 1`
  );
};

/** Nothing that could tell who or where. */
const SECRETS = [
  ...CANDIDATES.flatMap(([, address, port]) => [address, ...(port > 9 ? [String(port)] : [])]),
  ...['3f2a9c1e', '.local', '2a02', 'fe80', '4860', 'fd12', '192.168', '172.16', '40404'],
  ...[UFRAG, '2938475610', '2122260223', 'candidate:', 'stun:', 'example', 'CP-', 'IL-'],
];

const stats = () => {
  const report = new Map<string, unknown>();
  CANDIDATES.forEach((candidate, i) => {
    const [kind, address, port] = candidate;
    const [type, protocol] = kind.split(' ');
    const common = { candidateType: type, protocol, address, port, usernameFragment: UFRAG };
    report.set(`IL-${i}`, { id: `IL-${i}`, type: 'local-candidate', url: 'stun:x', ...common });
    report.set(`IR-${i}`, { id: `IR-${i}`, type: 'remote-candidate', ...common, ip: address });
    report.set(`CP-${i}`, {
      id: `CP-${i}`,
      type: 'candidate-pair',
      state: i === 1 ? 'succeeded' : 'in-progress',
      nominated: i === 1,
      localCandidateId: `IL-${i}`,
      remoteCandidateId: `IR-${i}`,
      requestsSent: 3,
      requestsReceived: 1,
      responsesReceived: 0,
    });
  });
  return report;
};

class FakePc extends EventTarget {
  iceConnectionState = 'new';
  iceGatheringState = 'new';
  connectionState = 'new';
  remoteDescription: unknown = null;
  added: unknown[] = [];
  report = (): Promise<Map<string, unknown>> => Promise.resolve(stats());
  getStats = () => this.report();
  addIceCandidate = (candidate?: unknown) => Promise.resolve(void this.added.push(candidate));
  emit(type: string, more: object = {}): void {
    this.dispatchEvent(Object.assign(new Event(type), more));
  }
}

function watched(side: 'dial' | 'answer' = 'dial') {
  const pc = new FakePc();
  const entries: Record<string, unknown>[] = [];
  const log = createLog();
  const watch = watchIce(pc as unknown as RTCPeerConnection, side, (kind, data) => {
    entries.push(data);
    log.note(kind, data);
  });
  return { pc, entries, log, watch };
}

/** The whole story of one attempt. */
async function attempt(pc: FakePc): Promise<void> {
  pc.remoteDescription = { sdp: `a=ice-ufrag:${UFRAG}` };
  pc.emit('signalingstatechange');
  for (const candidate of CANDIDATES) {
    pc.emit('icecandidate', { candidate: { candidate: line(candidate) } });
    await pc.addIceCandidate({ candidate: line(candidate) });
  }
  pc.emit('icecandidate', { candidate: null });
  pc.emit('icecandidateerror', {
    errorCode: 701,
    address: '192.168.86.23',
    port: 54321,
    url: 'stun:stun.example.com:3478',
    errorText: 'no reply from 84.213.17.201',
  });
  pc.iceConnectionState = 'checking';
  pc.emit('iceconnectionstatechange');
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('what a candidate is', () => {
  it('says its type, protocol and sort of address', () => {
    for (const candidate of CANDIDATES) expect(candidateKind(line(candidate))).toBe(candidate[0]);
    expect(candidateKind('')).toBeNull();
    expect(candidateKind(undefined)).toBeNull();
    expect(candidateKind('candidate:1 1 secret 5 1.2.3.4 5 typ secret')).toBe('other other ipv4');
  });

  it('sums up the pairs, and copes with what a browser leaves out', () => {
    expect(pairSummary(stats())).toEqual({
      pairs: 10,
      states: { 'in-progress': 9, succeeded: 1 },
      sent: 30,
      received: 10,
      responses: 0,
      won: 'host udp mdns > host udp mdns',
    });
    const bare = new Map<string, unknown>([
      ['a', { type: 'candidate-pair', selected: true }],
      ['b', undefined],
    ]);
    expect(pairSummary(bare)).toEqual({
      pairs: 1,
      states: { other: 1 },
      won: 'unknown > unknown',
    });
  });
});

describe('the log of an attempt', () => {
  it('has kinds and counts, and nothing of any address', async () => {
    const { pc, entries, log, watch } = watched();
    await attempt(pc);
    await vi.advanceTimersByTimeAsync(13_000);
    pc.iceConnectionState = 'failed';
    watch.ended();
    watch.ended();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(entries.map((e) => e.when)).toEqual(['waiting', 'waiting', 'failed']);
    expect(entries[2]).toMatchObject({
      side: 'dial',
      local: { 'host udp mdns': 1, 'srflx udp ipv6 global': 1 },
      remote: { 'prflx udp ipv4': 1, 'relay tcp ipv6 local': 1 },
      errors: { '701': 1 },
      pairs: { pairs: 10 },
    });
    expect(entries[2]!.states).toBe('0.0 answered, 0.0 ice checking, 13.0 ice failed');
    expect(pc.added).toHaveLength(CANDIDATES.length);
    // Before the log's own scrubbing, and after.
    for (const text of [JSON.stringify(entries), log.report()]) {
      for (const secret of SECRETS) expect(text).not.toContain(secret);
    }
    expect(log.report()).toContain('srflx udp ipv6 global');
  });

  it('stops looking once the link is open', async () => {
    const { pc, entries, watch } = watched('answer');
    const looks = vi.spyOn(pc, 'getStats');
    watch.opened();
    await vi.advanceTimersByTimeAsync(60_000);
    watch.ended();
    expect(looks).toHaveBeenCalledTimes(1);
    expect(entries).toMatchObject([
      { when: 'open', pairs: { won: 'host udp mdns > host udp mdns' } },
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps what it saw last when the connection is already closed', async () => {
    const { pc, entries, watch } = watched();
    await vi.advanceTimersByTimeAsync(2000);
    pc.report = () => Promise.reject(new Error('closed'));
    watch.ended();
    await vi.advanceTimersByTimeAsync(0);
    expect(entries).toMatchObject([{ when: 'gave up', pairs: { pairs: 10 } }]);
  });

  it('never breaks a connection', async () => {
    const bare = new EventTarget() as unknown as RTCPeerConnection;
    const watch = watchIce(bare, 'dial', () => {
      throw new Error('full');
    });
    await vi.advanceTimersByTimeAsync(8000);
    expect(() => watch.ended()).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
  });
});
