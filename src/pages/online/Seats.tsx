import type { RoomState, Seat, SeatState } from '../../net/room.ts';
import { itemProps } from '../menu.ts';
import ShipIcon from './ShipIcon.tsx';
import { linkText, teamOf } from './text.ts';

const SIDES = ['Left', 'Right'] as const;

function Taken({ player, bot }: { player: SeatState; bot: boolean }) {
  return (
    <div className={`seat${player.you ? ' seat--you' : ''}`}>
      <ShipIcon seat={player.seat} />
      <div>
        <p className="seat-name">
          {player.you ? 'You' : bot ? 'Bot' : `Player ${player.seat + 1}`}
        </p>
        <p className={player.ready ? 'seat-ready' : 'seat-waiting'}>
          {player.host ? 'Host' : player.ready ? 'Ready' : 'Not ready'}
        </p>
        {/* How far off the bot is means nothing. */}
        <p className="seat-link">{bot ? '' : linkText(player)}</p>
      </div>
    </div>
  );
}

/** Both sides side by side. A free seat is a button that moves you there. */
export default function Seats(props: {
  state: RoomState;
  botSeat: Seat | null;
  onMove: (seat: Seat) => void;
}) {
  const { state, botSeat, onMove } = props;
  const all = Array.from({ length: state.capacity }, (_, i) => i);
  const teams = state.capacity === 4;
  return (
    <div className="teams">
      {SIDES.map((side, team) => (
        <section key={side} className={`team team--${team}`} aria-label={`${side} side`}>
          {teams && <h2>{side} team</h2>}
          {all
            .filter((seat) => teamOf(seat) === team)
            .map((seat) => {
              const player = state.seats.find((s) => s.seat === seat);
              return player ? (
                <Taken key={seat} player={player} bot={seat === botSeat} />
              ) : (
                <button
                  key={seat}
                  {...itemProps}
                  type="button"
                  className="seat seat--free"
                  aria-label={`Move to the free seat on the ${side.toLowerCase()}`}
                  onClick={() => onMove(seat)}
                >
                  Free
                  <span>tap to sit here</span>
                </button>
              );
            })}
        </section>
      ))}
    </div>
  );
}
