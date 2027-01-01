/**
 * One run of the connection test: the two phones are introduced by the matchmaking service, which
 * also carries everything they tell each other, since they may not reach one another. To be removed
 * with `netlab/`.
 */
import type { Peer, PeerOptions } from 'peerjs';
import { note } from '../../log/index.ts';
import { cryptoBytes, makeCode, randomText } from '../code.ts';
import { attempts, measure, type Attempt } from './attempts.ts';
import {
  resultText,
  type Button,
  type Findings,
  type Outcome,
  type Side,
  type Step,
} from './decide.ts';
import { parseMessage, type Message } from './messages.ts';
import { LIMITS, scanTargets } from './targets.ts';

const PREFIX = 'gravity-web-lab-';
const NORMAL_MS = 5000;
const RETRY_EVERY_MS = 3000;
const RETRY_FOR_MS = 20_000;
const BUTTON_MS = 10_000;
const HELLO_MS = 2000;
const HELLOS = 8;

export interface View extends Findings {
  side: Side;
  /** Shown on the first phone for the second to type. */
  code: string;
  stage: 'starting' | 'waiting' | 'testing' | 'ready' | 'failed';
  doing: string;
  /** The button test that is running. */
  running: Button | null;
}

export interface Session {
  view: () => View;
  subscribe: (changed: () => void) => () => void;
  /** Only ever from a tap on this phone. */
  typed: (targets: string[]) => void;
  scan: () => void;
  mic: () => void;
  cancel: () => void;
  close: () => void;
}

/** `join` is the code typed on the second phone; without it this is the first. */
export function startSession(join: string | null, broker?: PeerOptions): Session {
  const side: Side = join === null ? 'a' : 'b';
  const code = join ?? makeCode();
  const mine =
    join === null ? PREFIX + code : `${PREFIX}g-${randomText(16, 'abcdefgh', cryptoBytes)}`;
  let other = join === null ? '' : PREFIX + code;
  let view: View = {
    side,
    code,
    stage: 'starting',
    doing: 'Reaching the matchmaking service...',
    running: null,
    facts: {},
    outcomes: {},
  };
  const listeners = new Set<() => void>();
  let peer: Peer | null = null;
  let closed = false;
  let paired = false;
  let going = false;
  let hello: ReturnType<typeof setInterval> | undefined;
  /** Attempts of the button test under way, and the number of that test. */
  let open: Attempt[] = [];
  let run = 0;

  const set = (patch: Partial<View>) => {
    if (closed) return;
    view = { ...view, ...patch };
    listeners.forEach((fn) => fn());
  };
  const send = (message: Message) => {
    if (closed || !other) return;
    // A kind of message the service passes on; PeerJS leaves ours alone.
    peer?.socket.send({
      type: 'CANDIDATE',
      dst: other,
      payload: { connectionId: 'netlab', netlab: message },
    });
  };
  const links = attempts(send);
  const fail = (doing: string) => {
    note('netlab', { failed: doing });
    clearInterval(hello);
    set({ stage: 'failed', doing });
  };

  /** A button test that succeeded stays so, whichever phone ran it. */
  const record = (step: Step, outcome: Outcome) => {
    if (view.outcomes[step]?.ok && !outcome.ok) return;
    set({ outcomes: { ...view.outcomes, [step]: outcome } });
    note('netlab', { step, ...outcome });
  };
  const report = (step: Step, outcome: Outcome) => {
    record(step, outcome);
    send({ t: 'outcome', step, outcome });
  };

  /** The usual attempt, and if that fails a new one every few seconds. */
  const automatic = async () => {
    set({ stage: 'testing', doing: 'This phone starts a connection...' });
    const first = links.dial(NORMAL_MS);
    const normal = await first.result;
    if (closed) return;
    report(`normal-${side}`, normal);
    if (!normal.ok) {
      set({ doing: 'Trying again every few seconds...' });
      const made: Attempt[] = [];
      const again = await new Promise<Outcome>((resolve) => {
        let tries = 0;
        let over = false;
        const done = (outcome: Outcome) => {
          if (over) return;
          over = true;
          clearInterval(timer);
          clearTimeout(end);
          resolve({ ...outcome, tries });
        };
        const next = () => {
          if (closed) return done({ ok: false, tries, won: '' });
          tries++;
          const attempt = links.dial(RETRY_FOR_MS);
          made.push(attempt);
          void attempt.result.then((outcome) => outcome.ok && done(outcome));
        };
        const timer = setInterval(next, RETRY_EVERY_MS);
        const end = setTimeout(() => done({ ok: false, tries, won: '' }), RETRY_FOR_MS);
        next();
      });
      made.forEach((attempt) => attempt.close());
      if (closed) return;
      report(`retry-${side}`, again);
    }
    if (side === 'a') {
      send({ t: 'go' });
      set({ doing: 'Now the other phone starts...' });
    } else set({ stage: 'ready', doing: '' });
  };

  const begin = async () => {
    set({ stage: 'testing', doing: 'Looking at what this phone offers...' });
    const facts = await measure();
    if (closed) return;
    set({ facts: { ...view.facts, [side]: facts } });
    note('netlab', { side, ...facts });
    send({ t: 'facts', facts });
    if (side === 'a') await automatic();
    else if (!going) set({ doing: 'The other phone starts...' });
  };

  const hear = (m: Message) => {
    if (m.t === 'hello' && side === 'a') {
      send({ t: 'welcome' });
      if (!paired) {
        paired = true;
        void begin();
      } else if (view.facts.a) send({ t: 'facts', facts: view.facts.a });
    } else if (m.t === 'welcome' && side === 'b' && !paired) {
      paired = true;
      clearInterval(hello);
      void begin();
    } else if (m.t === 'facts') {
      set({ facts: { ...view.facts, [side === 'a' ? 'b' : 'a']: m.facts } });
    } else if (m.t === 'outcome') {
      record(m.step, m.outcome);
      // The second phone's part ends with its last automatic test.
      const last = m.step === 'retry-b' || (m.step === 'normal-b' && m.outcome.ok);
      if (side === 'a' && last) set({ stage: 'ready', doing: '' });
    } else if (m.t === 'go' && side === 'b' && paired && !going) {
      going = true;
      void automatic();
    } else links.hear(m);
  };

  /** One button test: up to a connection for each list. */
  const press = (button: Button, lists: string[][], ms: number) => {
    if (view.stage !== 'ready' || view.running) return;
    const mineRun = ++run;
    set({ running: button });
    open = lists.map((targets) => links.dial(ms, targets));
    let waiting = open.length;
    let found = false;
    for (const attempt of open) {
      void attempt.result.then((outcome) => {
        waiting--;
        if (mineRun !== run || found || (!outcome.ok && waiting > 0)) return;
        found = true;
        report(button, outcome);
        stop();
      });
    }
  };
  const stop = () => {
    run++;
    const stopping = open;
    open = [];
    stopping.forEach((attempt) => attempt.close());
    set({ running: null });
  };

  void import('peerjs').then(
    ({ Peer: PeerClass }) => {
      if (closed) return;
      const made = new PeerClass(mine, { ...broker });
      peer = made;
      made.socket.on('message', (data: { src?: unknown; payload?: { netlab?: unknown } }) => {
        const m = parseMessage(data.payload?.netlab);
        if (!m || typeof data.src !== 'string' || !data.src.startsWith(PREFIX)) return;
        // The first phone takes the first that says hello, and nobody else after.
        if (!other && m.t === 'hello') other = data.src;
        if (data.src === other) hear(m);
      });
      made.on('disconnected', () => {
        setTimeout(() => !closed && !made.destroyed && made.disconnected && made.reconnect(), 2000);
      });
      made.on('open', () => {
        if (paired || view.stage !== 'starting') return;
        if (side === 'a') {
          set({ stage: 'waiting', doing: 'Type this code on the other phone' });
          return;
        }
        set({ stage: 'waiting', doing: 'Looking for the other phone...' });
        let sent = 0;
        const say = () => {
          if (++sent > HELLOS) {
            fail("The other phone didn't answer. Check the code, and that its test is open.");
          } else send({ t: 'hello' });
        };
        hello = setInterval(say, HELLO_MS);
        say();
      });
      made.on('error', (error) => {
        if (paired) return;
        if (error.type === 'peer-unavailable') {
          fail('No phone has that code. Check it, and that its test is open.');
        } else fail("Couldn't reach the matchmaking service, so the phones can't be introduced.");
      });
    },
    () => fail("Couldn't load the test. Check your connection."),
  );

  return {
    view: () => view,
    subscribe(changed) {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    typed: (targets) => press('typed', [targets], BUTTON_MS),
    scan: () => press('scan', scanTargets(), LIMITS.scanMs),
    mic() {
      // The track is stopped where it arrives; nothing is ever attached to it.
      if (view.stage !== 'ready' || view.running) return;
      const mineRun = ++run;
      set({ running: 'mic' });
      void navigator.mediaDevices.getUserMedia({ audio: true }).then(
        (stream) => {
          stream.getTracks().forEach((track) => track.stop());
          if (mineRun !== run || closed) return;
          set({ running: null });
          press('mic', [[]], BUTTON_MS);
        },
        () => {
          if (mineRun !== run) return;
          note('netlab', { mic: 'refused' });
          set({ running: null });
        },
      );
    },
    cancel: stop,
    close() {
      note('netlab', { result: resultText(view) });
      stop();
      closed = true;
      clearInterval(hello);
      links.close();
      peer?.destroy();
    },
  };
}
