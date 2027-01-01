/**
 * Writes down how one connection attempt goes, for the debug log. It only listens, stops looking
 * once the link is open, and nothing that goes wrong in it reaches the connection.
 */
import { candidateKind, pairSummary, tally, type PairSummary } from './iceReport.ts';

const SAMPLE_MS = 2000;
/** The samples that are logged while still waiting: after 6 and 12 s. */
const LOG_AT = [3, 6];
const MAX_SAMPLES = 20;
const MAX_STATES = 40;

export interface IceWatch {
  opened(): void;
  /** The link is being given up, or has failed. Call before the connection is closed. */
  ended(): void;
}

const quietly = (fn: () => void): void => {
  try {
    fn();
  } catch {
    // Only the log is the worse for it.
  }
};

export function watchIce(
  pc: RTCPeerConnection,
  side: 'dial' | 'answer',
  log: (kind: string, data: Record<string, unknown>) => void,
): IceWatch {
  const start = performance.now();
  const local: string[] = [];
  const remote: string[] = [];
  const errors: number[] = [];
  const states: string[] = [];
  let last: PairSummary | undefined;
  let samples = 0;
  let done = false;
  let answered = false;

  const since = () => ((performance.now() - start) / 1000).toFixed(1);
  const state = (name: string) => {
    if (!done && states.length < MAX_STATES) states.push(`${since()} ${name}`);
  };
  const on = (event: string, fn: (event: Event) => void) =>
    quietly(() => pc.addEventListener(event, (e) => quietly(() => fn(e))));

  const entry = (when: string, pairs?: PairSummary) =>
    quietly(() =>
      log('ice', {
        side,
        when,
        after: `${since()}s`,
        local: tally(local),
        remote: tally(remote),
        states: states.join(', '),
        ...(errors.length && { errors: tally(errors.map(String)) }),
        ...(pairs && { pairs }),
      }),
    );

  /** What the pairs are now; the last known where the browser can no longer say. */
  const look = async (): Promise<PairSummary | undefined> => {
    try {
      const now = pairSummary(await pc.getStats());
      if (now.pairs > 0 || !last) last = now;
    } catch {
      // As before.
    }
    return last;
  };

  const finish = (when: string) => {
    if (done) return;
    done = true;
    clearInterval(timer);
    void look().then((pairs) => entry(when, pairs));
  };

  on('icecandidate', (event) => {
    const found = candidateKind((event as RTCPeerConnectionIceEvent).candidate?.candidate);
    if (found) local.push(found);
  });
  on('icecandidateerror', (event) => {
    const { errorCode } = event as RTCPeerConnectionIceErrorEvent;
    if (typeof errorCode === 'number') errors.push(errorCode);
  });
  on('icegatheringstatechange', () => state(`gather ${pc.iceGatheringState}`));
  on('iceconnectionstatechange', () => state(`ice ${pc.iceConnectionState}`));
  on('connectionstatechange', () => state(`conn ${pc.connectionState}`));
  on('signalingstatechange', () => {
    if (side !== 'dial' || answered || !pc.remoteDescription) return;
    answered = true;
    state('answered');
  });
  // Candidates from the other phone come in through this call, and no event tells of them.
  quietly(() => {
    const add = pc.addIceCandidate.bind(pc) as (c?: RTCIceCandidateInit) => Promise<void>;
    pc.addIceCandidate = (candidate?: RTCIceCandidateInit | null) => {
      quietly(() => {
        const found = candidateKind(candidate?.candidate);
        if (found) remote.push(found);
      });
      return add(candidate ?? undefined);
    };
  });

  const timer = setInterval(() => {
    const n = ++samples;
    if (n >= MAX_SAMPLES) clearInterval(timer);
    void look().then((pairs) => {
      if (!done && LOG_AT.includes(n)) entry('waiting', pairs);
    });
  }, SAMPLE_MS);

  return {
    opened: () => finish('open'),
    ended: () => {
      const failed = pc.iceConnectionState === 'failed';
      // PeerJS closes a failed connection before our listener hears of it.
      if (failed && !states.at(-1)?.endsWith('ice failed')) state('ice failed');
      finish(failed ? 'failed' : 'gave up');
    },
  };
}
