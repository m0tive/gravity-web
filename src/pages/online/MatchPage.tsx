/** A placeholder until the match itself is built. */
import { Navigate, useNavigate } from 'react-router';
import type { Match, RoomState } from '../../net/room.ts';
import { useMenuKeys } from '../useMenuKeys.ts';
import { getIntent, getRoom, leaveRoom, lobbyPath } from './currentRoom.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';
import Problem from './Problem.tsx';
import { linkText, PROBLEM_TEXT } from './text.ts';
import { useHold, useMatch, useRoomState } from './useRoom.ts';

export default function MatchPage() {
  const state = useRoomState();
  const match = useMatch();
  useHold();
  const intent = getIntent();
  if (!state || !intent) return <Navigate to="/online" replace />;
  if (state.phase === 'closed' && state.problem) {
    return <Problem problem={state.problem} role={state.role} code={state.code} />;
  }
  if (state.phase !== 'playing') return <Navigate to={lobbyPath(intent)} replace />;
  return <Playing state={state} match={match} />;
}

function Playing({ state, match }: { state: RoomState; match: Match | null }) {
  const navigate = useNavigate();
  const menu = useMenuKeys();
  return (
    <Page title="Match on">
      <div role="status">
        {state.problem && <p>{PROBLEM_TEXT[state.problem]}</p>}
        <p>
          You are player {(state.seat ?? 0) + 1}. Seed {match?.seed}.
        </p>
      </div>
      <ul className="online-list">
        {state.seats.map((s) => (
          <li key={s.seat}>
            Player {s.seat + 1}: {s.you ? 'you' : linkText(s)}
          </li>
        ))}
      </ul>
      <ul className="menu" ref={menu} data-menu>
        {state.role === 'host' && (
          <Line tone="green" onClick={() => getRoom()?.backToLobby()}>
            Back to the waiting room
          </Line>
        )}
        <Line
          tone="red"
          onClick={() => {
            leaveRoom();
            void navigate('/online', { replace: true });
          }}
        >
          Leave
        </Line>
      </ul>
    </Page>
  );
}
