import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import { LEVELS } from '../game/levels/index.ts';
import type { Session, SessionState } from '../game/session.ts';
import type { TouchScheme } from '../game/input/index.ts';
import type { LevelSource } from '../game/types.ts';
import Controls from './Controls.tsx';
import { clockText } from './format.ts';
import { PauseIcon, SoundIcon } from './icons.tsx';
import Overlay, { type Action } from './Overlay.tsx';
import { schemeLabel } from './touchScheme.ts';
import { useFullscreen } from './useFullscreen.tsx';

/** How long the end screens ignore presses. */
const END_GUARD_MS = 600;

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
  return (
    <>
      {state.phase === 'playing' && (
        <div
          // On the side away from the stick, where no thumb rests.
          className={`corner${touch && scheme === 'stick-right' ? ' corner--left' : ''}`}
        >
          <button
            type="button"
            className="icon-button"
            aria-label="Pause"
            // A second finger never makes a click, and pausing mid-flight takes one.
            onPointerUp={(event) => {
              if (event.pointerType !== 'mouse') session.pause();
            }}
            onClick={(event) => {
              event.currentTarget.blur();
              session.pause();
            }}
          >
            <PauseIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Mute"
            aria-pressed={state.muted}
            onClick={(event) => {
              // Keep Space for firing.
              event.currentTarget.blur();
              session.toggleMute();
            }}
          >
            <SoundIcon muted={state.muted} />
          </button>
        </div>
      )}
      <Dialog {...props} state={state} />
    </>
  );
}

function Dialog(props: Props & { state: SessionState }) {
  const { session, source, touch, scheme, onSwitchScheme, state } = props;
  const navigate = useNavigate();
  const maps: Action = { label: 'Maps', run: () => void navigate('/maps') };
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
          { ...maps, label: 'Quit' },
        ]}
      >
        <Controls mode={source.mode} touch={touch} scheme={scheme} />
      </Overlay>
    );
  }
  if (!result) return null;

  if (source.mode === 'duel') {
    const [one, two] = session.world().ships;
    return (
      <Overlay
        key="end"
        title={result.winner === null ? 'Draw' : `Player ${result.winner + 1} wins`}
        actions={[{ label: 'Rematch', run: session.restart }, maps]}
        delayMs={END_GUARD_MS}
        restart={session.restart}
        intro={
          <p className="score">
            <span className="p1">{one?.kills ?? 0}</span> to{' '}
            <span className="p2">{two?.kills ?? 0}</span>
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
        delayMs={END_GUARD_MS}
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
    actions.unshift({ label: 'Next mission', run: () => void navigate(`/play/${next.id}`) });
  }
  return (
    <Overlay
      key="end"
      title="Mission complete"
      actions={actions}
      delayMs={END_GUARD_MS}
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
