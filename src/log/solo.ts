/** Watches a solo game from outside: phases, ships lost and the heartbeat. */
import type { Session } from '../game/session.ts';
import type { LevelSource } from '../game/types.ts';
import { createBeat } from './beat.ts';
import { usage } from './counts.ts';
import { note, noteLater } from './index.ts';

/** Returns the undo, to be called before the session is disposed of. */
export function watchSession(session: Session, source: LevelSource): () => void {
  const map = source.id;
  let phase = session.state().phase;
  let last: number | null = null;
  const beat = createBeat((frames) =>
    note('beat', { tick: session.world().tick, ...frames, ships: shipsLeft(), ...usage() }),
  );
  const shipsLeft = () => session.world().ships.map((ship) => ship.lives);
  note('solo opened', { map, ...usage() });

  const offState = session.subscribe(() => {
    const state = session.state();
    if (state.phase === phase) return;
    phase = state.phase;
    if (phase !== 'playing') {
      beat.reset();
      last = null;
    }
    note('solo', {
      phase,
      map,
      tick: session.world().tick,
      ...(state.result && {
        time: Math.round(state.result.time),
        lost: state.result.reason,
        ...usage(),
      }),
    });
  });
  const offStep = session.onStep((world) => {
    for (const event of world.events) {
      if (event.type !== 'shipLost') continue;
      noteLater('ship lost', { ship: event.player, ...event.cause, tick: world.tick });
    }
  });
  const offFrame = session.onFrame(() => {
    if (phase !== 'playing') return;
    const now = performance.now();
    if (last !== null) beat.frame((now - last) / 1000);
    last = now;
  });
  return () => {
    offState();
    offStep();
    offFrame();
    note('solo closed', { map, phase });
  };
}
