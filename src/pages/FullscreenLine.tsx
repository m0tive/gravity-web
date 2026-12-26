import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { itemProps } from './menu.ts';
import { useFullscreen } from './useFullscreen.tsx';

/** The title screen's line. */
export default function FullscreenLine() {
  const { action, note } = useFullscreen();
  const button = useRef<HTMLButtonElement>(null);
  const open = note !== null;
  const wasOpen = useRef(false);
  // Back from the note, the arrow returns to this line.
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  if (!action) return null;
  return (
    <li className="tone-cyan">
      <button {...itemProps} ref={button} type="button" onClick={action.run}>
        {action.label}
      </button>
      {open && createPortal(<div className="fullscreen-note">{note}</div>, document.body)}
    </li>
  );
}
