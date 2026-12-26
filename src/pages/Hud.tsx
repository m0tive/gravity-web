import { useEffect, useRef } from 'react';
import type { Session } from '../game/session.ts';
import type { Mode } from '../game/types.ts';
import { createHudWriter } from './hud.ts';

function Gauge({ name, label }: { name: string; label: string }) {
  return (
    <div className={`gauge gauge--${name}`}>
      <span className="gauge-label" aria-hidden="true">
        {label}
      </span>
      <span
        className="gauge-track"
        data-hud={name}
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
      />
    </div>
  );
}

function Stat({ name, label }: { name: string; label: string }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd data-hud={name} />
    </div>
  );
}

function Panel({ player, mode }: { player: number; mode: Mode }) {
  return (
    <div className={`panel panel--p${player + 1}`} data-player={player}>
      <div className="panel-box">
        {mode === 'duel' && <p className="panel-name">Player {player + 1}</p>}
        <Gauge name="fuel" label="Fuel" />
        <Gauge name="shield" label="Shield" />
        <p className="speed" data-hud="speed" />
        <dl className="stats">
          {mode === 'duel' ? (
            <Stat name="kills" label="Kills" />
          ) : (
            <>
              <Stat name="lives" label="Ships" />
              <Stat name="pods" label="Pods" />
            </>
          )}
          <Stat name="bombs" label="Bombs" />
        </dl>
        {mode === 'solo' && (
          <p className="carry">
            <span data-hud="clock" className="clock" />
            <span data-hud="cargo" className="cargo" />
          </p>
        )}
      </div>
      <p className="warning" data-hud="warning" role="status" />
    </div>
  );
}

export default function Hud({ session, mode }: { session: Session | null; mode: Mode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!session || !root.current) return;
    return session.onFrame(createHudWriter(root.current));
  }, [session]);

  return (
    <div className={`hud hud--${mode}`} ref={root}>
      <Panel player={0} mode={mode} />
      {mode === 'duel' && <Panel player={1} mode={mode} />}
    </div>
  );
}
