import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { findLevel } from '../game/levels/index.ts';
import { watchSession } from '../log/solo.ts';
import { createSession, type Session } from '../game/session.ts';
import type { LevelSource } from '../game/types.ts';
import { exposeSession } from './debug.ts';
import Emblem from './Emblem.tsx';
import { followSession } from './fullscreen.ts';
import Hud from './Hud.tsx';
import { itemProps } from './menu.ts';
import Screens from './Screens.tsx';
import { useInGame, useTouchScheme } from './useGameScreen.ts';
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
  const [scheme, switchScheme] = useTouchScheme();
  const touchHost = useRef<HTMLDivElement>(null);

  const canvas = useCallback(
    (element: HTMLCanvasElement) => {
      const created = createSession(element, source);
      const unexpose = exposeSession(created);
      const unwatch = watchSession(created, source);
      setSession(created);
      return () => {
        unwatch();
        unexpose();
        created.dispose();
        setSession(null);
      };
    },
    [source],
  );

  useInGame(source.name);

  useEffect(() => {
    if (session && touch && source.mode === 'solo' && touchHost.current) {
      session.enableTouch(touchHost.current, scheme);
    }
  }, [session, touch, source, scheme]);

  useEffect(() => (session ? followSession(session) : undefined), [session]);

  return (
    <main className={`game game--${source.mode}`}>
      {/* The canvas fills this, which stops above the gauges. */}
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
