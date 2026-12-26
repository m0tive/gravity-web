import { useLayoutEffect, useState } from 'react';
import { Navigate, useNavigationType, useParams } from 'react-router';
import { offerTeams } from '../offer.ts';
import { createRoom, roomIs, type Intent } from './currentRoom.ts';
import Gate from './Gate.tsx';
import RoomView from './RoomView.tsx';
import { useHold, useRoomState } from './useRoom.ts';

export default function HostPage() {
  const { players } = useParams();
  const state = useRoomState();
  useHold();
  const capacity = players === '2' ? 2 : players === '4' && offerTeams() ? 4 : null;
  // A press on a link opens the room. A reload, an address and the back button only ask.
  const arrived: string = useNavigationType();
  const [open] = useState(() => arrived === 'PUSH');
  useLayoutEffect(() => {
    if (!open || capacity === null) return;
    const intent: Intent = { kind: 'host', capacity };
    if (!roomIs(intent)) createRoom(intent);
  }, [open, capacity]);

  if (capacity === null) return <Navigate to="/" replace />;
  const intent: Intent = { kind: 'host', capacity };
  if (!state || !roomIs(intent)) {
    // About to open, or just left: nothing to ask.
    if (open && !state) return <main className="screen" />;
    return <Gate title="Host game" go="Host game" run={() => createRoom(intent)} />;
  }
  return <RoomView state={state} />;
}
