import type { Session } from '../game/session.ts';
import type { ShipInput, World } from '../game/types.ts';

/** `?debug` anywhere in the address, before or after the hash, read once on load. */
export const DEBUG =
  typeof location !== 'undefined' && /[?&]debug(?![\w-])/.test(location.search + location.hash);

export interface GravityDebug {
  world(): World;
  step(count: number, inputs?: readonly ShipInput[]): void;
  session: Session;
}

declare global {
  interface Window {
    __gravity?: GravityDebug;
  }
}

/** Expose a session to automated tests. Returns the undo. */
export function exposeSession(session: Session): () => void {
  if (!DEBUG) return () => {};
  const debug: GravityDebug = {
    world: () => session.world(),
    step: (count, inputs) => session.step(count, inputs),
    session,
  };
  window.__gravity = debug;
  return () => {
    if (window.__gravity === debug) delete window.__gravity;
  };
}
