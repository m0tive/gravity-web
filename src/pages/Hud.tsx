import { useEffect, useRef, type CSSProperties } from 'react';
import { DUEL_KILLS, SHIP } from '../game/config.ts';
import type { Session } from '../game/session.ts';
import type { Mode } from '../game/types.ts';
import { createHudWriter } from './hud.ts';

const BARS = [
  { name: 'shield', label: 'Shield', max: 100 },
  { name: 'fuel', label: 'Fuel', max: 100 },
  { name: 'bombs', label: 'Bombs', max: SHIP.bombs },
] as const;

/** The big yellow number: ships left, or kills in a duel. */
function Count({ name, label }: { name: string; label: string }) {
  return (
    <p className="count">
      <span className="count-label">{label}</span>
      <span className="count-value" data-hud={name} />
    </p>
  );
}

function Panel({ player, mode, goal }: { player: number; mode: Mode; goal?: number }) {
  const duel = mode === 'duel';
  const name = duel ? `Player ${player + 1}` : 'Ship';
  return (
    <div
      className={`panel panel--p${player + 1}`}
      data-player={player}
      role="group"
      aria-label={name}
    >
      {duel ? (
        <Count name="kills" label={`P${player + 1} of ${DUEL_KILLS}`} />
      ) : goal === undefined ? (
        <Count name="lives" label="Ships" />
      ) : (
        <p className="count">
          <span className="count-label">First to</span>
          <span className="count-value">{goal}</span>
        </p>
      )}
      <div className="bars">
        {BARS.map((bar) => (
          <div key={bar.name} className={`gauge gauge--${bar.name}`}>
            {/* A duel has its labels between the two sides. */}
            {!duel && (
              <span className="gauge-label" aria-hidden="true">
                {bar.label}
              </span>
            )}
            <span
              className="gauge-track"
              data-hud={bar.name}
              role="meter"
              aria-label={duel ? `${name} ${bar.label.toLowerCase()}` : bar.label}
              aria-valuemin={0}
              aria-valuemax={bar.max}
              style={bar.name === 'bombs' ? ({ '--pips': SHIP.bombs } as CSSProperties) : undefined}
            />
          </div>
        ))}
      </div>
      <div className="readouts">
        {!duel && <span className="clock" data-hud="clock" />}
        {!duel && goal === undefined && (
          <span className="pods">
            Pods <span data-hud="pods" /> <span className="cargo" data-hud="cargo" />
          </span>
        )}
        <span className="speed" data-hud="speed" />
      </div>
      <p className="warning" data-hud="warning" role="status" />
    </div>
  );
}

interface Props {
  session: Pick<Session, 'onFrame'> | null;
  mode: Mode;
  /** Online: your seat, and the points that win. Your ship alone, with no pods. */
  own?: { seat: number; goal: number };
}

/** The gauge panel along the bottom of the play field. */
export default function Hud({ session, mode, own }: Props) {
  const seat = own?.seat;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!session || !root.current) return;
    return session.onFrame(createHudWriter(root.current, seat));
  }, [session, seat]);

  return (
    <div className={`hud hud--${mode}`} ref={root}>
      <Panel player={seat ?? 0} mode={mode} goal={own?.goal} />
      {mode === 'duel' && (
        <>
          <div className="centre-labels" aria-hidden="true">
            {BARS.map((bar) => (
              <span key={bar.name}>{bar.label}</span>
            ))}
            <span className="centre-speed">Speed</span>
          </div>
          <Panel player={1} mode={mode} />
        </>
      )}
    </div>
  );
}
