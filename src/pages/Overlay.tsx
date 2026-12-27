import { useEffect, useId, useRef, type ReactNode } from 'react';
import Emblem from './Emblem.tsx';
import { current, itemProps, menuKey, setCursor } from './menu.ts';
import { whenQuiet } from './quiet.ts';

export interface Action {
  label: string;
  run: () => void;
}

interface Props {
  title: string;
  /** The first is the main one: focused, and what Enter or Space presses. */
  actions: readonly Action[];
  /** Take nothing until thumbs and keys have rested, so that playing on does not skip the screen. */
  guarded?: boolean;
  /** What the R key does, where it does anything. */
  restart?: () => void;
  /** Above the menu: what has happened, or what to do. */
  intro?: ReactNode;
  /** A small box over the game, which stays in sight behind it. */
  light?: boolean;
  /** Below it: reference. */
  children?: ReactNode;
}

/** One bright colour a line, in this order. */
const TONES = ['green', 'yellow', 'cyan', 'magenta', 'red'];

export default function Overlay(props: Props) {
  const { title, actions, guarded = false, restart, intro, light, children } = props;
  const box = useRef<HTMLDivElement>(null);
  const armed = useRef(!guarded);
  const heading = useId();

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const first = element.querySelector<HTMLElement>('[data-item]');
    if (first) {
      setCursor(element, first);
      first.focus({ preventScroll: true });
    }
    armed.current = !guarded;
    const stop = guarded
      ? whenQuiet(() => {
          armed.current = true;
          element.removeAttribute('data-waiting');
        })
      : undefined;

    // Enter and Space are handled here, so that they work wherever focus has got to.
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'KeyR' && event.type === 'keydown') {
        if (!event.repeat && armed.current) restart?.();
        return;
      }
      if (event.type === 'keydown' && menuKey(element, event)) {
        // The ship's keyboard must not hear these, or a tap would still be waiting on resume.
        event.stopPropagation();
        return;
      }
      if (!['Enter', 'NumpadEnter', 'Space'].includes(event.code)) return;
      event.preventDefault();
      if (event.type !== 'keydown' || event.repeat || !armed.current) return;
      current(element)?.click();
    };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', press, true);
    return () => {
      stop?.();
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', press, true);
    };
  }, [guarded, restart]);

  return (
    <div className={`overlay${light ? ' overlay--light' : ''}`}>
      {!light && <Emblem />}
      <div
        className="dialog"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        data-menu
        data-waiting={guarded ? '' : undefined}
        onClickCapture={(event) => {
          if (armed.current) return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <h2 id={heading}>{title}</h2>
        {intro && <div className="intro">{intro}</div>}
        <ul className="menu actions">
          {actions.map((action, index) => (
            // By place, so that a button keeps focus when its label changes.
            <li key={index} className={`tone-${TONES[index % TONES.length]}`}>
              <button {...itemProps} type="button" onClick={action.run}>
                {action.label}
              </button>
            </li>
          ))}
        </ul>
        {children && <div className="extra">{children}</div>}
      </div>
    </div>
  );
}
