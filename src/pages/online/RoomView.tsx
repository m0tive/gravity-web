import { Navigate } from 'react-router';
import type { RoomState } from '../../net/room.ts';
import Joining from './Joining.tsx';
import Problem from './Problem.tsx';
import WaitingRoom from './WaitingRoom.tsx';

/** A room we are in, as the lobby shows it. */
export default function RoomView({ state }: { state: RoomState }) {
  const { phase, problem, role, code } = state;
  if (phase === 'playing') return <Navigate to="/online/match" replace />;
  if (phase === 'closed') {
    // Closed without a problem is handled by the page, which asks again.
    return problem && <Problem problem={problem} role={role} code={code} />;
  }
  if (phase === 'lobby') return <WaitingRoom state={state} />;
  return <Joining role={role} code={code} />;
}
