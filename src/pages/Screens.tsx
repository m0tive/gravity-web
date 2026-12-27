import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import { LEVELS } from '../game/levels/index.ts';
import type { Session, SessionState } from '../game/session.ts';
import type { TouchScheme } from '../game/input/index.ts';
import type { LevelSource } from '../game/types.ts';
import { note } from '../log/index.ts';
import Controls from './Controls.tsx';
import Corner from './Corner.tsx';
import { clockText } from './format.ts';
import { leaveTo } from './history.ts';
import Overlay, { type Action } from './Overlay.tsx';
import { schemeLabel } from './touchScheme.ts';
import { useBackGuard } from './useBackGuard.ts';
import { useFullscreen } from './useFullscreen.tsx';

function nextMission(id: string): LevelSource | undefined {
  const missions = LEVELS.filter((level) => level.mode === 'solo');
  const index = missions.findIndex((level) => level.id === id);
  return index < 0 ? undefined : missions[index + 1];
}

interface Props {
  session: Session;
  source: LevelSource;
  touch: boolean;
  scheme: TouchScheme;
  onSwitchScheme: () => void;
}

/** Everything over the canvas that changes with the phase: buttons and dialogs. */
export default function Screens(props: Props) {
  const { session, touch, scheme } = props;
  const state = useSyncExternalStore(session.subscribe, session.state);
  useBackGuard(
    () => ['playing', 'paused'].includes(session.state().phase),
    () => session.togglePause(),
  );
  return (
    <>
      {state.phase === 'playing' && (
        <Corner
          left={touch && scheme === 'stick-right'}
          muted={state.muted}
          onMenu={session.pause}
          onMute={session.toggleMute}
        />
      )}
      <Dialog {...props} state={state} />
    </>
  );
}

function Dialog(props: Props & { state: SessionState }) {
  const { session, source, touch, scheme, onSwitchScheme, state } = props;
  const navigate = useNavigate();
  const maps: Action = { label: 'Maps', run: () => void leaveTo('/maps') };
  const { phase, result } = state;
  const fullscreen = useFullscreen();

  if (phase === 'briefing') {
    return (
      <Overlay
        key="briefing"
        title={source.name}
        actions={[{ label: 'Start', run: session.start }, maps]}
        intro={<p>{source.brief}</p>}
      >
        <Controls mode={source.mode} touch={touch} scheme={scheme} starting />
      </Overlay>
    );
  }
  if (phase === 'paused') {
    if (fullscreen.note) return fullscreen.note;
    return (
      <Overlay
        key="paused"
        light
        title="Paused"
        restart={session.restart}
        actions={[
          { label: 'Resume', run: session.resume },
          { label: 'Restart', run: session.restart },
          { label: state.muted ? 'Sound off' : 'Sound on', run: session.toggleMute },
          ...(touch && source.mode === 'solo'
            ? [{ label: schemeLabel(scheme), run: onSwitchScheme }]
            : []),
          ...(fullscreen.action ? [fullscreen.action] : []),
          {
            label: 'Quit',
            run: () => {
              note('left game', { why: 'Quit' });
              maps.run();
            },
          },
        ]}
      >
        {/* Touch controls say what they are; keys don't. */}
        {!touch && <Controls mode={source.mode} touch={false} scheme={scheme} />}
      </Overlay>
    );
  }
  if (!result) return null;

  if (source.mode === 'duel') {
    const [one = 0, two = 0] = session.world().scores;
    return (
      <Overlay
        key="end"
        title={result.winner === null ? 'Draw' : `Player ${result.winner + 1} wins`}
        actions={[{ label: 'Rematch', run: session.restart }, maps]}
        guarded
        restart={session.restart}
        intro={
          <p className="score">
            <span className="p1">{one}</span> to <span className="p2">{two}</span>
          </p>
        }
      />
    );
  }
  if (phase === 'lost') {
    return (
      <Overlay
        key="end"
        title="Mission failed"
        actions={[{ label: 'Try again', run: session.restart }, maps]}
        guarded
        restart={session.restart}
        intro={
          <>
            <p>{result.reason}</p>
            <p className="note">No ships left.{!touch && ' Press R to try again.'}</p>
          </>
        }
      />
    );
  }
  const next = nextMission(source.id);
  const actions: Action[] = [{ label: 'Again', run: session.restart }, maps];
  if (next) {
    // In this one's place, so that Back and Quit still lead to the maps.
    const run = () => void navigate(`/play/${next.id}`, { replace: true });
    actions.unshift({ label: 'Next mission', run });
  }
  return (
    <Overlay
      key="end"
      title="Mission complete"
      actions={actions}
      guarded
      restart={session.restart}
      intro={
        <>
          <p className="score">{clockText(result.time)}</p>
          {result.isBest ? (
            <p>New best time.</p>
          ) : (
            result.best !== null && <p>Best time {clockText(result.best)}.</p>
          )}
        </>
      }
    />
  );
}
