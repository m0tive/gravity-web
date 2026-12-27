import { useCallback } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { ARENAS } from '../../game/levels/arenas.ts';
import type { RoomState } from '../../net/room.ts';
import Emblem from '../Emblem.tsx';
import { useMenuKeys } from '../useMenuKeys.ts';
import { chooseMap } from './currentRoom.ts';
import Line from './Line.tsx';
import { useBotSeat, useHold, useRoomState } from './useRoom.ts';
import './online.css';

const TONES = ['green', 'cyan', 'magenta', 'white'] as const;

/** The host chooses the map, while the room stays open behind. */
export default function MapPage() {
  const { players = '2' } = useParams();
  const state = useRoomState();
  useHold();
  if (state?.role !== 'host' || state.phase !== 'lobby') {
    return <Navigate to={`/online/host/${players}`} replace />;
  }
  return <MapList state={state} />;
}

function MapList({ state }: { state: RoomState }) {
  const navigate = useNavigate();
  const back = useCallback(() => void navigate(-1), [navigate]);
  const menu = useMenuKeys(back);
  const botSeat = useBotSeat();
  const joined = state.seats.some((s) => !s.you && s.seat !== botSeat);
  return (
    <main className="screen maps">
      <Emblem />
      <h1>Choose a map</h1>
      <p className="room-code">
        Code <strong className="online-inline-code">{state.code}</strong>
      </p>
      <p className="map-joined" role="status">
        {joined && 'Someone has joined.'}
      </p>
      <nav aria-label="Maps">
        <ul className="menu" ref={menu} data-menu>
          {ARENAS.map((arena, i) => (
            <Line
              key={arena.id}
              tone={TONES[i % TONES.length]!}
              data-cursor={arena.id === state.levelId || undefined}
              aria-current={arena.id === state.levelId || undefined}
              onClick={() => {
                chooseMap(arena.id);
                back();
              }}
            >
              {arena.name}
            </Line>
          ))}
          <Line tone="yellow" onClick={back}>
            Back
          </Line>
        </ul>
      </nav>
    </main>
  );
}
