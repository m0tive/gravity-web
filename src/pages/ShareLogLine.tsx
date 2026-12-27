import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { log, note } from '../log/index.ts';
import { browserShareEnv, shareText, type Shared } from '../log/share.ts';
import { itemProps } from './menu.ts';
import Overlay from './Overlay.tsx';
import './fullscreen.css';
import './shareLog.css';

const SAID: Partial<Record<Shared, string>> = {
  shared: 'Log shared',
  copied: 'Log copied',
  saved: 'Log saved',
};
const SAID_MS = 2500;

/** The log as text, for when the browser will neither share, copy nor save it. */
function LogBox({ text, onBack }: { text: string; onBack: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // As with the full screen note: the menu underneath must not act on these keys too.
    const press = (event: KeyboardEvent) => {
      if (!['Enter', 'NumpadEnter', 'Space', 'Escape'].includes(event.code)) return;
      event.stopPropagation();
      if (event.code === 'Escape') onBack();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [onBack]);
  const selectAll = () => {
    box.current?.focus({ preventScroll: true });
    // `select` alone does nothing in some phone browsers.
    box.current?.setSelectionRange(0, text.length);
  };
  return (
    <Overlay
      title="Debug log"
      actions={[
        { label: 'Back', run: onBack },
        { label: 'Select all', run: selectAll },
      ]}
      intro={<p>Select it all, copy it, and paste it into a message.</p>}
    >
      <textarea ref={box} className="log-text" aria-label="Debug log" readOnly value={text} />
    </Overlay>
  );
}

/** A menu line that hands over the debug log. Nothing leaves the phone without it. */
export default function ShareLogLine() {
  const [said, setSaid] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (said === null) return;
    const timer = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(timer);
  }, [said]);

  const share = async () => {
    // Pressed again on "Log copied": show it too, in case the copy did not take.
    if (said !== null) {
      setShown(log.report());
      return;
    }
    note('share log');
    const text = log.report();
    const how = await shareText(text, browserShareEnv());
    note('share log done', { how });
    if (how === 'show') setShown(text);
    else setSaid(SAID[how] ?? null);
  };

  return (
    <li className="tone-yellow">
      <button {...itemProps} ref={button} type="button" onClick={() => void share()}>
        <span aria-live="polite">{said ?? 'Share log'}</span>
      </button>
      {shown !== null &&
        createPortal(
          <div className="fullscreen-note">
            <LogBox
              text={shown}
              onBack={() => {
                setShown(null);
                button.current?.focus({ preventScroll: true });
              }}
            />
          </div>,
          document.body,
        )}
    </li>
  );
}
