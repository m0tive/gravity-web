/** Everything over the cave in a match: score, buttons, countdown, menu and the end. */
import { useNavigate } from 'react-router';
import type { TouchScheme } from '../../game/input/index.ts';
import type { MatchState, OnlineMatch } from '../../game/online/match.ts';
import type { Ending } from '../../game/online/screen.ts';
import { playerColour } from '../../game/render/palette.ts';
import Corner from '../Corner.tsx';
import { clockText } from '../format.ts';
import { enterIfChosen } from '../fullscreen.ts';
import { leaveTo } from '../history.ts';
import Overlay, { type Action } from '../Overlay.tsx';
import { schemeLabel } from '../touchScheme.ts';
import { named } from './text.ts';
import { useBackGuard } from '../useBackGuard.ts';
import { useFullscreen } from '../useFullscreen.tsx';
import { createRoom, leaveRoom, lobbyPath, type Intent } from './currentRoom.ts';
import {
  canPlayAgain,
  END_REASON,
  END_TITLE,
  GONE_TEXT,
  goalText,
  scoreText,
  WISH_TEXT,
} from './matchText.ts';
import { useBotSeat, useRoomState } from './useRoom.ts';

interface Props {
  game: OnlineMatch;
  state: MatchState;
  touch: boolean;
  scheme: TouchScheme;
  onSwitchScheme: () => void;
}

/** "You 3 - 2 Them", each side in its ship's colour. */
function Score({ game, state }: Pick<Props, 'game' | 'state'>) {
  const colour = (seat: number) => ({ color: playerColour(seat).main });
  return (
    <p className="match-score" aria-label={scoreText(state.mine, state.theirs)}>
      <span style={colour(game.team)}>You {state.mine}</span> -{' '}
      <span style={colour(1 - game.team)}>{state.theirs} Them</span>
    </p>
  );
}

function useLeave() {
  const navigate = useNavigate();
  return {
    // Out of the page first: it must not see its room go from under it.
    leave: () => void leaveTo('/').then(() => leaveRoom()),
    startAgain: () => {
      const intent: Intent = { kind: 'host', capacity: 2 };
      createRoom(intent);
      void navigate(lobbyPath(intent), { replace: true });
    },
  };
}

export default function MatchScreens(props: Props) {
  const { game, state, touch, scheme, onSwitchScheme } = props;
  const { screen, menu } = state;
  const { leave } = useLeave();
  const bot = useBotSeat() !== null;
  const fullscreen = useFullscreen();
  useBackGuard(
    () => !['end', 'broken'].includes(game.state().screen.kind),
    () => game.setMenu(!game.state().menu),
  );

  if (screen.kind === 'end') return <End {...props} ending={screen.ending} />;
  if (screen.kind === 'broken') {
    return (
      <Overlay
        key="broken"
        title="Match stopped"
        guarded
        intro={<p>{screen.why}</p>}
        actions={[
          { label: 'Back to the waiting room', run: game.toLobby },
          { label: 'Leave', run: leave },
        ]}
      />
    );
  }
  return (
    <>
      <Score game={game} state={state} />
      {state.slow !== null && <p className="match-hint">Slow connection: {state.slow} ms</p>}
      {menu && fullscreen.note}
      {menu && !fullscreen.note && (
        <Overlay
          key="menu"
          light
          title="The game goes on"
          actions={[
            {
              label: 'Back to the game',
              run: () => {
                enterIfChosen();
                game.setMenu(false);
              },
            },
            ...(touch ? [{ label: schemeLabel(scheme), run: onSwitchScheme }] : []),
            { label: state.muted ? 'Sound off' : 'Sound on', run: game.toggleMute },
            ...(fullscreen.action ? [fullscreen.action] : []),
            { label: 'Leave', run: leave },
          ]}
        />
      )}
      {!menu && (
        <Corner
          left={touch && scheme === 'stick-right'}
          muted={state.muted}
          onMenu={() => game.setMenu(true)}
          onMute={game.toggleMute}
        />
      )}
      {!menu && screen.kind === 'count' && (
        <div className="match-count" role="status">
          <p className="match-count-number">{screen.n || 'Get ready'}</p>
          <p>{goalText(game.goal)}</p>
        </div>
      )}
      {!menu && screen.kind === 'waiting' && (
        <div className="match-note" role="status">
          <p>{named('Waiting for the other player...', bot)}</p>
          <button type="button" className="match-button" onClick={leave}>
            Leave
          </button>
        </div>
      )}
      {!menu && screen.kind === 'repair' && (
        <div className="match-note" role="status">
          <p>Putting the game right...</p>
        </div>
      )}
    </>
  );
}

function End({ game, state, ending }: Props & { ending: Ending }) {
  const { leave, startAgain } = useLeave();
  const again = canPlayAgain(ending, state.together);
  const host = useRoomState()?.role === 'host';
  const bot = useBotSeat() !== null;
  const actions: Action[] = again
    ? [
        { label: 'Play again', run: game.playAgain },
        // Back to the waiting room, both of us, where the map is chosen.
        ...(host ? [{ label: 'Change map', run: game.toLobby }] : []),
        { label: 'Leave', run: leave },
      ]
    : [
        { label: 'Host game', run: startAgain },
        { label: 'Back', run: leave },
      ];
  const reason = END_REASON[ending] ?? (state.together ? null : GONE_TEXT);
  const wished = again ? WISH_TEXT[state.wished] : null;
  const wish = wished && named(wished, bot);
  const played = state.time !== null && ending !== 'away';

  return (
    <Overlay
      // A new one when the buttons change their meaning, so that a press meant for one waits.
      key={again ? 'again' : 'gone'}
      title={END_TITLE[ending]}
      actions={actions}
      guarded
      intro={
        <>
          {reason && <p>{reason}</p>}
          <p className="score match-final">
            <span style={{ color: playerColour(game.team).main }}>You {state.mine}</span> -{' '}
            <span style={{ color: playerColour(1 - game.team).main }}>{state.theirs} Them</span>
          </p>
          {played && <p>Time {clockText(state.time!)}</p>}
          <p role="status">{wish}</p>
        </>
      }
    />
  );
}
