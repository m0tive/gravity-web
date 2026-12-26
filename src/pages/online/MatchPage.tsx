import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Navigate } from 'react-router';
import type { OnlineMatch, View } from '../../game/online/match.ts';
import { note } from '../../log/index.ts';
import Hud from '../Hud.tsx';
import { useInGame, useTouchScheme } from '../useGameScreen.ts';
import { useTouchInUse } from '../useTouchInUse.ts';
import { getIntent, lobbyPath } from './currentRoom.ts';
import MatchScreens from './MatchScreens.tsx';
import Problem from './Problem.tsx';
import { useGame, useHold, useRoomState } from './useRoom.ts';
import './online.css';

export default function MatchPage() {
  const state = useRoomState();
  const game = useGame();
  useHold();
  const intent = getIntent();
  if (!state || !intent) {
    note('sent home', { why: 'the match page has no room: a reload, or the room is gone' });
    return <Navigate to="/" replace />;
  }
  // A new page for each match. It stays through the change to the next one.
  if (game) return <Playing key={game.matchId} game={game} />;
  if (state.phase === 'closed' && state.problem) {
    return <Problem problem={state.problem} role={state.role} code={state.code} />;
  }
  return <Navigate to={lobbyPath(intent)} replace />;
}

function Playing({ game }: { game: OnlineMatch }) {
  const state = useSyncExternalStore(game.subscribe, game.state);
  const touch = useTouchInUse();
  const [scheme, switchScheme] = useTouchScheme();
  const [view, setView] = useState<View | null>(null);
  const touchHost = useRef<HTMLDivElement>(null);
  useInGame('Match');

  const canvas = useCallback(
    (element: HTMLCanvasElement) => {
      const attached = game.attach(element);
      setView(attached);
      return () => {
        attached.detach();
        setView(null);
      };
    },
    [game],
  );

  useEffect(() => {
    if (view && touch && touchHost.current) view.enableTouch(touchHost.current, scheme);
  }, [view, touch, scheme]);

  return (
    <main className="game game--online">
      <div className="stage">
        <canvas ref={canvas} aria-label="Match, game view" />
      </div>
      <div className="touch-host" ref={touchHost} />
      <Hud session={game} mode="solo" own={{ seat: game.seat, goal: game.goal }} />
      <MatchScreens
        game={game}
        state={state}
        touch={touch}
        scheme={scheme}
        onSwitchScheme={switchScheme}
      />
    </main>
  );
}
