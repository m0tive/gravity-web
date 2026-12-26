import { useState } from 'react';
import { Link } from 'react-router';
import BuildTag from '../BuildTag.tsx';
import { REPO } from '../build.ts';
import { createSound, type Sound } from '../game/audio/index.ts';
import { log } from '../log/index.ts';
import { getTouchScheme, setTouchScheme } from '../storage.ts';
import Emblem from './Emblem.tsx';
import { enterIfChosen } from './fullscreen.ts';
import FullscreenLine from './FullscreenLine.tsx';
import { itemProps } from './menu.ts';
import { offerTeams } from './offer.ts';
import ShareLogLine from './ShareLogLine.tsx';
import Title from './Title.tsx';
import { nextScheme, schemeLabel } from './touchScheme.ts';
import { useMenuKeys } from './useMenuKeys.ts';
import { useTouchInUse } from './useTouchInUse.ts';

/** The sound module owns the mute setting. Nothing is opened until `unlock`, which we never call. */
function withSound<T>(read: (sound: Sound) => T): T {
  const sound = createSound();
  const result = read(sound);
  sound.dispose();
  return result;
}

export default function Home() {
  const [muted, setMuted] = useState(() => withSound((sound) => sound.muted));
  const toggle = () => {
    withSound((sound) => sound.setMuted(!muted));
    setMuted(!muted);
  };
  const touch = useTouchInUse();
  const [scheme, setScheme] = useState(getTouchScheme);
  const switchScheme = () => {
    setTouchScheme(nextScheme(scheme));
    setScheme(nextScheme(scheme));
  };
  const menu = useMenuKeys();
  const cut = log.interrupted();

  return (
    <main className="screen home">
      <Emblem />
      <header>
        <Title />
      </header>

      <nav aria-label="Main menu">
        <ul className="menu" ref={menu} data-menu>
          <li className="tone-green">
            <Link {...itemProps} to="/maps" onClick={enterIfChosen}>
              Single player
            </Link>
          </li>
          <li className="tone-cyan">
            <Link {...itemProps} to="/online/host/2" onClick={enterIfChosen}>
              Host game
            </Link>
          </li>
          {offerTeams() && (
            <li className="tone-blue">
              <Link {...itemProps} to="/online/host/4" onClick={enterIfChosen}>
                Host 2 against 2
              </Link>
            </li>
          )}
          <li className="tone-orange">
            <Link {...itemProps} to="/join" onClick={enterIfChosen}>
              Join game
            </Link>
          </li>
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
          <FullscreenLine />
          <li className="tone-red">
            <a {...itemProps} href={`https://github.com/${REPO}`} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </li>
          <ShareLogLine />
        </ul>
      </nav>

      <footer>
        {cut && (
          <p className="build-tag" role="status">
            The page was reloaded during your game.{cut.newBuild && ' There is a new version.'}
          </p>
        )}
        <BuildTag />
      </footer>
    </main>
  );
}
