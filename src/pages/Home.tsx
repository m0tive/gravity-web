import { useState } from 'react';
import { Link } from 'react-router';
import BuildTag from '../BuildTag.tsx';
import { REPO } from '../build.ts';
import { createSound, type Sound } from '../game/audio/index.ts';
import { LEVELS } from '../game/levels/index.ts';
import { getBest, getTouchScheme, setTouchScheme } from '../storage.ts';
import { clockText } from './format.ts';
import { SoundIcon } from './icons.tsx';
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

/** React's `autoFocus` does nothing for links. A callback ref does, once. */
const focus = (link: HTMLAnchorElement | null) => link?.focus({ preventScroll: true });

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
  const best = (id: string) => {
    const seconds = getBest(id);
    return seconds === null ? '' : `, best ${clockText(seconds)}`;
  };

  return (
    <main className="home">
      <Title />
      <p className="pitch">A small ship, too much gravity and not enough cave.</p>

      {first && (
        <div className="play">
          {/* The one thing to do here, so Enter starts it. */}
          <Link className="button button--main play-button" to={`/play/${first.id}`} ref={focus}>
            Play
          </Link>
          <p className="level-note">
            {first.name}
            {best(first.id)}
          </p>
        </div>
      )}

      {others.length > 0 && (
        <nav aria-label="Other levels">
          <h2>More</h2>
          <ul className="levels">
            {others.map((level) => (
              <li key={level.id}>
                <Link to={`/play/${level.id}`}>{level.name}</Link>
                <span className="level-note">
                  {level.mode === 'solo'
                    ? best(level.id)
                    : touch
                      ? ', duel, needs a keyboard'
                      : ', duel for two on one keyboard'}
                </span>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {touch && (
        <p className="setting">
          <button type="button" className="button" onClick={switchScheme}>
            {schemeLabel(scheme)}
          </button>
        </p>
      )}

      <footer>
        <button type="button" className="button" aria-pressed={!muted} onClick={toggle}>
          <SoundIcon muted={muted} />
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        <a href={`https://github.com/${REPO}`} target="_blank" rel="noreferrer">
          GitHub
        </a>
        <BuildTag />
      </footer>
    </main>
  );
}
