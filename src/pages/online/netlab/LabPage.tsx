/**
 * A test to run once on two phones that won't connect: see `net/netlab/`. Not part of the game, and
 * to be removed with that folder, its route and the link on "Check this phone".
 */
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { parseCode } from '../../../net/code.ts';
import {
  autoDone,
  factsText,
  outcomeText,
  resultText,
  STEPS,
  verdict,
} from '../../../net/netlab/decide.ts';
import { startSession, type Session } from '../../../net/netlab/session.ts';
import { typedTargets } from '../../../net/netlab/targets.ts';
import { itemProps } from '../../menu.ts';
import ShareLogLine from '../../ShareLogLine.tsx';
import { useMenuKeys } from '../../useMenuKeys.ts';
import Line from '../Line.tsx';
import Page from '../Page.tsx';
import Qr from '../Qr.tsx';
import { ADDRESS_NOTE } from '../text.ts';
import './lab.css';

/** A field and the line that sends it. */
function Entry(props: {
  label: string;
  action: string;
  initial?: string;
  numbers?: boolean;
  disabled?: boolean;
  /** Returns what is wrong with it, if anything. */
  onEntry: (text: string) => string | null;
}) {
  const [text, setText] = useState(props.initial ?? '');
  const [wrong, setWrong] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setWrong(props.onEntry(text));
  };
  return (
    <form onSubmit={submit} noValidate>
      <input
        className={`online-field${props.numbers ? '' : ' online-entry'}`}
        aria-label={props.label}
        placeholder={props.label}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setWrong(null);
        }}
        inputMode={props.numbers ? 'decimal' : undefined}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
      />
      {wrong && (
        <p className="online-error" role="alert">
          {wrong}
        </p>
      )}
      <ul className="menu">
        <li className="tone-green">
          <button type="submit" {...itemProps} disabled={props.disabled}>
            {props.action}
          </button>
        </li>
      </ul>
    </form>
  );
}

function CopyLine({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'shown'>('idle');
  const copy = () => {
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => setState('copied'),
        () => setState('shown'),
      );
  };
  return (
    <>
      <Line tone="cyan" onClick={copy}>
        {state === 'copied' ? 'Copied' : 'Copy result'}
      </Line>
      {state === 'shown' && (
        <li>
          <textarea className="lab-result" aria-label="Result" readOnly value={text} rows={8} />
        </li>
      )}
    </>
  );
}

function Running({ session }: { session: Session }) {
  const view = useSyncExternalStore(session.subscribe, session.view);
  const { side, outcomes, facts, stage, running } = view;
  const ready = stage === 'ready';
  const busy = running !== null;
  const link = `${location.origin}${location.pathname}#/netlab/${view.code}`;

  return (
    <div className="lab">
      <div className="lab-column">
        <p role="status">{view.doing}</p>
        {stage === 'waiting' && side === 'a' && (
          <>
            <p className="online-code">{view.code}</p>
            <Qr link={link} />
          </>
        )}
        {(['a', 'b'] as const).map(
          (of) =>
            facts[of] && (
              <p className="online-fine" key={of}>
                {of === side ? 'This phone' : 'Other phone'}: {factsText(facts[of])}
              </p>
            ),
        )}
        <ul className="online-list lab-outcomes">
          {STEPS.map(
            (step) =>
              outcomes[step] && (
                <li key={step} className={outcomes[step].ok ? 'lab-ok' : 'lab-no'}>
                  {outcomeText(step, outcomes[step])}
                </li>
              ),
          )}
        </ul>
        {autoDone(outcomes) && <p className="lab-verdict">{verdict(view)}</p>}
        <p className="online-fine">
          The first phone is the one that pressed Start. Keep both screens on.
        </p>
      </div>
      {ready && (
        <div className="lab-column">
          <p className="online-fine">
            The other phone's Wi-Fi settings, under this network, show its IP address. Type its last
            number.
          </p>
          <Entry
            label="Last number"
            action="Try that address"
            numbers
            disabled={busy}
            onEntry={(text) => {
              const targets = typedTargets(text);
              if (!targets)
                return 'A number from 1 to 254, or a home address such as 192.168.1.23.';
              session.typed(targets);
              return null;
            }}
          />
          <p className="online-fine">Sends test packets to other devices on your Wi-Fi.</p>
          <ul className="menu">
            <Line tone="magenta" onClick={session.scan} disabled={busy}>
              Scan my network
            </Line>
          </ul>
          <p className="online-fine">Asks for the microphone, records nothing and stops at once.</p>
          <ul className="menu">
            <Line tone="magenta" onClick={session.mic} disabled={busy}>
              Use the microphone
            </Line>
          </ul>
          <ul className="menu">
            {busy && (
              <Line tone="red" onClick={session.cancel}>
                Cancel ({running === 'scan' ? 'scanning, up to 30 s' : 'trying'})
              </Line>
            )}
          </ul>
        </div>
      )}
      <ul className="menu lab-column">
        {(ready || stage === 'failed') && <CopyLine text={resultText(view)} />}
        <ShareLogLine />
      </ul>
    </div>
  );
}

export default function LabPage() {
  const { code: linked = '' } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const back = useCallback(() => {
    if (session) setSession(null);
    else void navigate('/check');
  }, [session, navigate]);
  const menu = useMenuKeys<HTMLDivElement>(back);

  // Leaving, or going back, ends everything; so does putting the page away during a test.
  useEffect(() => {
    if (!session) return;
    const hidden = () => document.hidden && session.cancel();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      session.close();
    };
  }, [session]);

  return (
    <Page title="Connection test" wide>
      <div ref={menu} data-menu>
        {session ? (
          <Running session={session} />
        ) : (
          <>
            <p>For two phones on the same Wi-Fi.</p>
            <ul className="menu">
              <Line tone="green" onClick={() => setSession(startSession(null))}>
                Start
              </Line>
            </ul>
            <p>Or type the other phone's code</p>
            <Entry
              label="Code"
              action="Join"
              initial={parseCode(linked) ?? ''}
              onEntry={(text) => {
                const code = parseCode(text);
                if (!code) return 'Check the code and try again.';
                setSession(startSession(code));
                return null;
              }}
            />
            <p className="online-fine">{ADDRESS_NOTE}</p>
          </>
        )}
        <ul className="menu">
          <Line tone="yellow" onClick={back}>
            Back
          </Line>
        </ul>
      </div>
    </Page>
  );
}
