import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { findLevel } from '../game/levels/index.ts';
import { createSession, type Session } from '../game/session.ts';
import type { LevelSource } from '../game/types.ts';
import { getTouchScheme, setTouchScheme } from '../storage.ts';
import { exposeSession } from './debug.ts';
import Emblem from './Emblem.tsx';
import Hud from './Hud.tsx';
import { itemProps } from './menu.ts';
import Screens from './Screens.tsx';
import { nextScheme } from './touchScheme.ts';
import { useTouchInUse } from './useTouchInUse.ts';

export default function GamePage() {
  const { levelId } = useParams();
  const source = levelId ? findLevel(levelId) : undefined;
  if (!source) {
    return (
      <main className="screen missing" data-menu>
        <Emblem />
        <h1>No such cave</h1>
        <p>There is no mission at this address. It may have been renamed.</p>
        <ul className="menu">
          <li className="tone-green">
            <Link {...itemProps} data-cursor to="/maps">
              Choose a map
            </Link>
          </li>
        </ul>
      </main>
    );
  }
  // A new game for each level.
  return <Game key={source.id} source={source} />;
}

function Game({ source }: { source: LevelSource }) {
  const [session, setSession] = useState<Session | null>(null);
  const touch = useTouchInUse();
  const [scheme, setScheme] = useState(getTouchScheme);
  const touchHost = useRef<HTMLDivElement>(null);

  const canvas = useCallback(
    (element: HTMLCanvasElement) => {
      const created = createSession(element, source);
      const unexpose = exposeSession(created);
      setSession(created);
      return () => {
        unexpose();
        created.dispose();
        setSession(null);
      };
    },
    [source],
  );

  useEffect(() => {
    document.title = `${source.name} · Gravity Web`;
    // Stop the page scrolling or pulling to refresh under the game.
    document.documentElement.classList.add('in-game');
    return () => {
      document.title = 'Gravity Web';
      document.documentElement.classList.remove('in-game');
    };
  }, [source]);

  useEffect(() => {
    if (session && touch && source.mode === 'solo' && touchHost.current) {
      session.enableTouch(touchHost.current, scheme);
    }
  }, [session, touch, source, scheme]);

  const switchScheme = () => {
    setTouchScheme(nextScheme(scheme));
    setScheme(nextScheme(scheme));
  };
  const controls = touch && source.mode === 'solo';

  return (
    <main
      className={`game game--${source.mode}${controls ? ` game--touch${scheme === 'buttons' ? '' : ' game--stick'}` : ''}`}
    >
      {/* The canvas fills this, which stops above the controls on a portrait touch screen. */}
      <div className="stage">
        <canvas ref={canvas} aria-label={`${source.name}, game view`} />
      </div>
      <div className="touch-host" ref={touchHost} />
      <Hud session={session} mode={source.mode} />
      {session && (
        <Screens
          session={session}
          source={source}
          touch={touch}
          scheme={scheme}
          onSwitchScheme={switchScheme}
        />
      )}
    </main>
  );
}
