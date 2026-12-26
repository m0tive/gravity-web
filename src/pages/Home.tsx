import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import BuildTag from '../BuildTag.tsx';
import { REPO } from '../build.ts';
import { createSound, type Sound } from '../game/audio/index.ts';
import { LEVELS } from '../game/levels/index.ts';
import { getBest, getTouchScheme, setTouchScheme } from '../storage.ts';
import Emblem from './Emblem.tsx';
import { clockText } from './format.ts';
import { current, itemProps, menuKey, setCursor } from './menu.ts';
import Title from './Title.tsx';
import { otherScheme, schemeLabel } from './touchScheme.ts';
import { useTouchInUse } from './useTouchInUse.ts';

/** The sound module owns the mute setting. Nothing is opened until `unlock`, which we never call. */
function withSound<T>(read: (sound: Sound) => T): T {
  const sound = createSound();
  const result = read(sound);
  sound.dispose();
  return result;
}

/** The menu's keys, wherever focus has got to. Its first line starts with the arrow. */
function useMenuKeys() {
  const menu = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = menu.current;
    if (!list) return;
    const first = current(list);
    if (first) {
      setCursor(list, first);
      first.focus({ preventScroll: true });
    }
    const press = (event: KeyboardEvent) => {
      if (menuKey(list, event) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!['Enter', 'NumpadEnter', 'Space'].includes(event.code)) return;
      const focused = document.activeElement;
      // Buttons take both keys, and links Enter, by themselves.
      if (focused instanceof HTMLButtonElement) return;
      if (focused instanceof HTMLAnchorElement && event.code !== 'Space') return;
      event.preventDefault();
      if (!event.repeat) current(list)?.click();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  return menu;
}

export default function Home() {
  const [muted, setMuted] = useState(() => withSound((sound) => sound.muted));
  const toggle = () => {
    withSound((sound) => sound.setMuted(!muted));
    setMuted(!muted);
  };
  const first = LEVELS.find((level) => level.mode === 'solo');
  const others = LEVELS.filter((level) => level !== first);
  const touch = useTouchInUse();
  const [scheme, setScheme] = useState(getTouchScheme);
  const switchScheme = () => {
    setTouchScheme(otherScheme(scheme));
    setScheme(otherScheme(scheme));
  };
  const menu = useMenuKeys();
  const best = (id: string) => {
    const seconds = getBest(id);
    return seconds === null ? '' : `Best ${clockText(seconds)}`;
  };

  return (
    <main className="screen home">
      <Emblem />
      <header>
        <Title />
        <p className="pitch">A small ship, too much gravity and not enough cave.</p>
      </header>

      <nav aria-label="Main menu">
        <ul className="menu" ref={menu} data-menu>
          {first && (
            <li className="tone-green">
              <Link {...itemProps} to={`/play/${first.id}`}>
                Play
              </Link>
              <span className="level-note">
                {[first.name, best(first.id)].filter(Boolean).join('. ')}
              </span>
            </li>
          )}
          {others.map((level, index) => {
            const note =
              level.mode === 'solo'
                ? best(level.id)
                : touch
                  ? 'Duel, needs a keyboard'
                  : 'Duel for two on one keyboard';
            return (
              <li key={level.id} className={index % 2 ? 'tone-cyan' : 'tone-blue'}>
                <Link {...itemProps} to={`/play/${level.id}`}>
                  {level.name}
                </Link>
                {note && <span className="level-note">{note}</span>}
              </li>
            );
          })}
          {touch && (
            <li className="tone-magenta">
              <button {...itemProps} type="button" onClick={switchScheme}>
                {schemeLabel(scheme)}
              </button>
            </li>
          )}
          <li className="tone-white">
            <button {...itemProps} type="button" aria-pressed={!muted} onClick={toggle}>
              {muted ? 'Sound off' : 'Sound on'}
            </button>
          </li>
          <li className="tone-red">
            <a {...itemProps} href={`https://github.com/${REPO}`} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </li>
        </ul>
      </nav>

      <footer>
        <BuildTag />
      </footer>
    </main>
  );
}
