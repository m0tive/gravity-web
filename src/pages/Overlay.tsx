import { useEffect, useId, useRef, type ReactNode } from 'react';

export interface Action {
  label: string;
  run: () => void;
}

interface Props {
  title: string;
  /** The first is the main one: focused, and what Enter or Space presses. */
  actions: readonly Action[];
  /** Ignore presses for this long, so that a held fire key does not skip the screen. */
  delayMs?: number;
  /** What the R key does, where it does anything. */
  restart?: () => void;
  children?: ReactNode;
}

export default function Overlay({ title, actions, delayMs = 0, restart, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const armed = useRef(delayMs === 0);
  const heading = useId();

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    element.querySelector('button')?.focus({ preventScroll: true });
    armed.current = delayMs === 0;
    const timer = setTimeout(() => {
      armed.current = true;
      element.removeAttribute('data-waiting');
    }, delayMs);

    // Enter and Space are handled here, so that they work wherever focus has got to.
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'KeyR' && event.type === 'keydown') {
        if (!event.repeat && armed.current) restart?.();
        return;
      }
      if (!['Enter', 'NumpadEnter', 'Space'].includes(event.code)) return;
      event.preventDefault();
      if (event.type !== 'keydown' || event.repeat || !armed.current) return;
      const focused = document.activeElement;
      const target =
        focused instanceof HTMLButtonElement && element.contains(focused)
          ? focused
          : element.querySelector('button');
      target?.click();
    };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', press, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', press, true);
    };
  }, [delayMs, restart]);

  return (
    <div className="overlay">
      <div
        className="dialog"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        data-waiting={delayMs > 0 ? '' : undefined}
        onClickCapture={(event) => {
          if (armed.current) return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <h2 id={heading}>{title}</h2>
        {children}
        <div className="actions">
          {actions.map((action, index) => (
            <button
              // By place, so that a button keeps focus when its label changes.
              key={index}
              type="button"
              className={index === 0 ? 'button button--main' : 'button'}
              onClick={action.run}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
