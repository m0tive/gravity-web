import { useNavigate } from 'react-router';
import { leaveTo } from '../history.ts';
import type { RoomState } from '../../net/room.ts';
import { useMenuKeys } from '../useMenuKeys.ts';
import { addBot, getRoom, isOffline, leaveRoom, mapName, removeBot } from './currentRoom.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';
import Qr from './Qr.tsx';
import Seats from './Seats.tsx';
import { ADDRESS_NOTE, JOIN_FAILED, PROBLEM_TEXT, roomStatus } from './text.ts';
import { useInvite } from './useInvite.ts';
import { useBotSeat, useHasBot } from './useRoom.ts';

export default function WaitingRoom({ state }: { state: RoomState }) {
  const navigate = useNavigate();
  const menu = useMenuKeys<HTMLDivElement>();
  const invite = useInvite(state.code);
  const host = state.role === 'host';
  const botSeat = useBotSeat();
  const bot = useHasBot();
  // A full room has no use for the code, and one without matchmaking has none that works.
  const inviting = host && state.seats.length < state.capacity && !isOffline();
  const alone = host && state.capacity === 2 && state.seats.length === 1;
  const ready = state.seats.find((s) => s.you)?.ready ?? false;
  const status = roomStatus(state, botSeat !== null);

  return (
    <Page title="Waiting room" wide>
      <div className={`room${inviting ? ' room--inviting' : ''}`} ref={menu} data-menu>
        {inviting ? (
          <div className="invite">
            <Qr link={invite.link} />
            <p className="online-code">
              <span className="visually-hidden">Code </span>
              {state.code}
            </p>
          </div>
        ) : (
          !isOffline() && (
            <p className="room-code">
              Code <strong className="online-inline-code">{state.code}</strong>
            </p>
          )
        )}
        <Seats state={state} botSeat={botSeat} onMove={(seat) => getRoom()?.moveTo(seat)} />
        <div className="room-side">
          <div role="status" className="room-status">
            {state.problem && <p>{PROBLEM_TEXT[state.problem]}</p>}
            <p className={status === JOIN_FAILED ? 'online-fine' : undefined}>{status}</p>
            {!host && <p className="room-map">Map: {mapName(state.levelId)}</p>}
            {invite.copied && <p>Copied the link.</p>}
          </div>
          {invite.refused && inviting && (
            <input
              className="online-field online-link"
              aria-label="Link to join, copy it by hand"
              readOnly
              value={invite.link}
              ref={(field) => field?.select()}
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
          <ul className="menu">
            {inviting && (
              <>
                <Line tone="cyan" data-cursor onClick={invite.share}>
                  Share link
                </Line>
                <Line tone="magenta" onClick={invite.copy}>
                  {invite.copied ? 'Copied' : 'Copy link'}
                </Line>
              </>
            )}
            {host && (
              <Line
                tone="yellow"
                onClick={() => void navigate(`/online/host/${state.capacity}/map`)}
              >
                Map: {mapName(state.levelId)}
              </Line>
            )}
            {alone && !bot ? (
              // Start can't work alone, so this takes its place.
              <Line tone="green" data-cursor={inviting ? undefined : true} onClick={addBot}>
                Play against a bot
              </Line>
            ) : host ? (
              <Line
                tone="green"
                data-cursor={inviting ? undefined : true}
                aria-disabled={!state.canStart}
                onClick={() => getRoom()?.start()}
              >
                Start
              </Line>
            ) : (
              <Line
                tone="green"
                data-cursor
                aria-pressed={ready}
                onClick={() => getRoom()?.setReady(!ready)}
              >
                {ready ? 'Not ready' : 'Ready'}
              </Line>
            )}
            {host && bot && (
              <Line tone="white" onClick={removeBot}>
                Remove the bot
              </Line>
            )}
            <Line
              tone="red"
              onClick={() => {
                void leaveTo('/').then(() => leaveRoom());
              }}
            >
              Leave
            </Line>
          </ul>
          {inviting && <p className="online-fine">{ADDRESS_NOTE}</p>}
        </div>
      </div>
    </Page>
  );
}
