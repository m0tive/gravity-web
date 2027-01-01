/**
 * The test's own connections: made here, introduced over `send`, and closed here. It never touches
 * the game's. To be removed with `netlab/`.
 */
import { ICE_SERVERS } from '../ice.ts';
import { candidateKind, pairSummary } from '../iceReport.ts';
import type { Facts, Outcome } from './decide.ts';
import { candidateLine, checkWon, parseCandidate, type Message } from './messages.ts';

/** The most connections answered in one session, and candidates taken for each. */
const MAX_ANSWERS = 80;
const MAX_CANDIDATES = 12;
/** Different addresses the other phone may name in a session: a phone has only a few. */
const MAX_ADDRESSES = 12;
const ANSWER_MS = 40_000;
const GATHER_MS = 5000;
const HAIRPIN_MS = 4000;

export interface Attempt {
  /** Resolves on connecting, on failing, after `ms` or when closed. */
  result: Promise<Outcome>;
  close(): void;
}

const config = (): RTCConfiguration => ({ iceServers: ICE_SERVERS });
const lost: Outcome = { ok: false, tries: 1, won: '' };

interface End {
  pc: RTCPeerConnection;
  taken: number;
  /** Candidates that came before the description. */
  early: RTCIceCandidateInit[];
  onPort?: (port: number) => void;
}

export function attempts(send: (message: Message) => void) {
  const dialled = new Map<number, End>();
  const answered = new Map<number, End>();
  let count = 0;
  let answers = 0;
  const named = new Set<string>();

  const add = (end: End, c: RTCIceCandidateInit) => {
    if (!end.pc.remoteDescription) end.early.push(c);
    else void end.pc.addIceCandidate(c).catch(() => {});
  };

  const trickle = (pc: RTCPeerConnection, d: boolean, n: number) => {
    pc.addEventListener('icecandidate', (event) => {
      const c = parseCandidate(event.candidate?.candidate);
      if (c) send({ t: 'cand', d, n, c });
    });
  };

  /** `targets`: more addresses to try, on the port the other phone turns out to be using. */
  function dial(ms: number, targets: string[] = []): Attempt {
    const n = ++count;
    const pc = new RTCPeerConnection(config());
    const end: End = { pc, taken: 0, early: [] };
    dialled.set(n, end);
    let finish: (outcome: Outcome) => void = () => {};
    let over = false;
    const result = new Promise<Outcome>((resolve) => {
      finish = (outcome) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        dialled.delete(n);
        pc.close();
        send({ t: 'done', n });
        resolve(outcome);
      };
    });
    const timer = setTimeout(() => finish(lost), ms);
    const channel = pc.createDataChannel('lab');
    channel.onopen = () => {
      void pc
        .getStats()
        .then((stats) => checkWon(pairSummary(stats).won))
        .catch(() => '')
        .then((won) => finish({ ok: true, tries: 1, won }));
    };
    // With addresses still to be tried, a connection that has none yet has not failed.
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed' && targets.length === 0) finish(lost);
    });
    end.onPort = (port) => {
      end.onPort = undefined;
      targets.forEach((address, i) => {
        const priority = 2_000_000_000 - i;
        add(end, {
          candidate: candidateLine({ type: 'host', address, port, priority }),
          sdpMid: '0',
          sdpMLineIndex: 0,
        });
      });
    };
    trickle(pc, true, n);
    void pc
      .createOffer()
      .then(async (offer) => {
        await pc.setLocalDescription(offer);
        send({ t: 'sdp', d: true, n, sdp: offer.sdp ?? '' });
      })
      .catch(() => finish(lost));
    return { result, close: () => finish(lost) };
  }

  function answer(n: number, sdp: string): void {
    if (answered.has(n) || ++answers > MAX_ANSWERS) return;
    const pc = new RTCPeerConnection(config());
    const end: End = { pc, taken: 0, early: [] };
    answered.set(n, end);
    setTimeout(() => drop(n), ANSWER_MS);
    trickle(pc, false, n);
    void pc
      .setRemoteDescription({ type: 'offer', sdp })
      .then(async () => {
        for (const c of end.early.splice(0)) add(end, c);
        const reply = await pc.createAnswer();
        await pc.setLocalDescription(reply);
        send({ t: 'sdp', d: false, n, sdp: reply.sdp ?? '' });
      })
      .catch(() => drop(n));
  }

  function drop(n: number): void {
    answered.get(n)?.pc.close();
    answered.delete(n);
  }

  return {
    dial,

    /** A checked message about one of the connections. */
    hear(m: Message): void {
      if (m.t === 'done') drop(m.n);
      else if (m.t === 'sdp' && m.d) answer(m.n, m.sdp);
      else if (m.t === 'sdp') {
        const end = dialled.get(m.n);
        if (!end || end.pc.signalingState !== 'have-local-offer') return;
        void end.pc
          .setRemoteDescription({ type: 'answer', sdp: m.sdp })
          .then(() => {
            for (const c of end.early.splice(0)) add(end, c);
          })
          .catch(() => {});
      } else if (m.t === 'cand') {
        const end = (m.d ? answered : dialled).get(m.n);
        if (!end || ++end.taken > MAX_CANDIDATES) return;
        if (!m.c.address.endsWith('.local')) {
          // So that it can't have this phone send packets all over the network.
          if (!named.has(m.c.address) && named.size >= MAX_ADDRESSES) return;
          named.add(m.c.address);
        }
        add(end, { candidate: candidateLine(m.c), sdpMid: '0', sdpMLineIndex: 0 });
        if (m.c.type === 'host' && !m.c.address.includes(':')) end.onPort?.(m.c.port);
      }
    },

    close(): void {
      for (const end of [...dialled.values(), ...answered.values()]) end.pc.close();
      dialled.clear();
      answered.clear();
    },
  };
}

/** What this phone offers by itself. */
function offered(): Promise<Omit<Facts, 'hairpin'>> {
  const pc = new RTCPeerConnection(config());
  const kinds: string[] = [];
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      pc.close();
      const has = (re: RegExp) => kinds.some((kind) => re.test(kind));
      resolve({
        mdns: has(/^host .* mdns$/),
        ipv4: has(/^host .* ipv4$/),
        ipv6: has(/ipv6 global$/),
        stun: has(/^srflx/),
      });
    };
    const timer = setTimeout(finish, GATHER_MS);
    pc.addEventListener('icecandidate', (event) => {
      const kind = candidateKind(event.candidate?.candidate);
      if (kind) kinds.push(kind);
      else if (!event.candidate) finish();
    });
    pc.createDataChannel('lab');
    void pc
      .createOffer()
      .then((offer) => pc.setLocalDescription(offer))
      .catch(finish);
  });
}

/**
 * Two connections in this page that are told only each other's public address, so that they can meet
 * only if the router sends the traffic back.
 */
function hairpin(): Promise<boolean> {
  const one = new RTCPeerConnection(config());
  const two = new RTCPeerConnection(config());
  return new Promise((resolve) => {
    const finish = (open: boolean) => {
      clearTimeout(timer);
      one.close();
      two.close();
      resolve(open);
    };
    const timer = setTimeout(() => finish(false), HAIRPIN_MS);
    const waiting = new Map<RTCPeerConnection, RTCIceCandidateInit[]>([
      [one, []],
      [two, []],
    ]);
    const give = (to: RTCPeerConnection, c: RTCIceCandidateInit) => {
      if (to.remoteDescription) void to.addIceCandidate(c).catch(() => {});
      else waiting.get(to)!.push(c);
    };
    const pass = (from: RTCPeerConnection, to: RTCPeerConnection) => {
      from.addEventListener('icecandidate', (event) => {
        const c = parseCandidate(event.candidate?.candidate);
        if (c?.type !== 'srflx' || c.address.includes(':')) return;
        give(to, { candidate: candidateLine(c), sdpMid: '0', sdpMLineIndex: 0 });
      });
    };
    pass(one, two);
    pass(two, one);
    const without = (d: RTCSessionDescriptionInit): RTCSessionDescriptionInit => ({
      type: d.type,
      sdp: d.sdp?.replace(/^a=(candidate|end-of-candidates).*\r\n/gm, ''),
    });
    const describe = async (pc: RTCPeerConnection, d: RTCSessionDescriptionInit) => {
      await pc.setRemoteDescription(without(d));
      for (const c of waiting.get(pc)!.splice(0)) give(pc, c);
    };
    one.createDataChannel('lab').onopen = () => finish(true);
    void (async () => {
      const offer = await one.createOffer();
      await one.setLocalDescription(offer);
      await describe(two, offer);
      const reply = await two.createAnswer();
      await two.setLocalDescription(reply);
      await describe(one, reply);
    })().catch(() => finish(false));
  });
}

export async function measure(): Promise<Facts> {
  const facts = await offered();
  if (!facts.stun) return { ...facts, hairpin: 'unknown' };
  return { ...facts, hairpin: (await hairpin()) ? 'yes' : 'no' };
}
