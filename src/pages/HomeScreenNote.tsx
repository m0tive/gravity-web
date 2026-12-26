import { useEffect } from 'react';
import Overlay from './Overlay.tsx';
import './fullscreen.css';

/** For iPhone, where the home screen is the only way to lose the browser's bars. */
export default function HomeScreenNote({ onBack }: { onBack: () => void }) {
  useEffect(() => {
    // The overlay takes Enter and Space; the menu or game underneath must not act on them too.
    const press = (event: KeyboardEvent) => {
      if (!['Enter', 'NumpadEnter', 'Space', 'Escape'].includes(event.code)) return;
      event.stopPropagation();
      if (event.code === 'Escape') onBack();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [onBack]);
  return (
    <Overlay
      title="Full screen"
      actions={[{ label: 'Back', run: onBack }]}
      intro={
        <>
          <p>
            Tap the Share button, then{' '}
            <span className="fullscreen-phrase">“Add to Home Screen”</span>, and open the game from
            there.
          </p>
          <p className="note">Best times start afresh there.</p>
        </>
      }
    />
  );
}
