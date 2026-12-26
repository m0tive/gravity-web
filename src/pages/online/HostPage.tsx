import { Navigate, useParams } from 'react-router';
import { createRoom, roomIs, type Intent } from './currentRoom.ts';
import Gate from './Gate.tsx';
import { offerTeams } from './offer.ts';
import RoomView from './RoomView.tsx';
import { useHold, useRoomState } from './useRoom.ts';

export default function HostPage() {
  const { players } = useParams();
  const state = useRoomState();
  useHold();
  if (players !== '2' && !(players === '4' && offerTeams())) {
    return <Navigate to="/online" replace />;
  }
  const intent: Intent = { kind: 'host', capacity: players === '4' ? 4 : 2 };
  // No room: the page was reloaded or opened by its address.
  if (!state || !roomIs(intent)) {
    return <Gate title="Start a game" go="Start" run={() => createRoom(intent)} />;
  }
  return <RoomView state={state} />;
}
