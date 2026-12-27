/**
 * 'Play again': everybody says so once, over the room's reliable messages, and the next match then
 * starts by itself. Also how a guest asks to go back to the waiting room. The messages carry the
 * match they are about, under a name netplay's don't use.
 */
import type { Room, Seat } from '../../net/room.ts';

export type Wish = 'again' | 'lobby';
export type Wished = 'none' | 'mine' | 'theirs' | 'agreed';

export const wishMessage = (wish: Wish, matchId: number) => ({ wish, ofMatch: matchId });

/** Null for anything else, and for another match. */
export function readWish(data: unknown, matchId: number): Wish | null {
  if (typeof data !== 'object' || data === null) return null;
  const { wish, ofMatch } = data as { wish?: unknown; ofMatch?: unknown };
  if (ofMatch !== matchId) return null;
  return wish === 'again' || wish === 'lobby' ? wish : null;
}

export interface Rematch {
  /** You pressed 'Play again'. */
  want(): void;
  /** Ask to be back in the waiting room. */
  toLobby(): void;
  message(from: Seat, data: unknown): void;
  /** Call when the room changes: takes the next step towards the new match, if there is one. */
  step(): void;
  wished(): Wished;
}

export function createRematch(
  room: Room,
  matchId: number,
  later: (fn: () => void) => void = (fn) => void setTimeout(fn, 0),
): Rematch {
  let mine = false;
  let agreed = false;
  /** Been through the waiting room; and on to the next match, so there is nothing left to do. */
  let lobbied = false;
  let done = false;
  const theirs = new Set<Seat>();

  const others = () => room.state().seats.filter((s) => !s.you && s.link !== 'gone');

  function step(): void {
    const state = room.state();
    if (!agreed) {
      const all = others();
      if (!mine || all.length === 0 || !all.every((s) => theirs.has(s.seat))) return;
      // Set first: the calls below tell the room's listeners at once.
      agreed = true;
    }
    if (done) return;
    if (state.phase === 'lobby') {
      lobbied = true;
      if (state.role === 'host') {
        if (state.canStart) later(() => room.start());
      } else if (!state.seats.find((s) => s.you)?.ready) room.setReady(true);
    } else if (lobbied) done = true;
    else if (state.role === 'host' && state.phase === 'playing') {
      // Set first here too.
      lobbied = true;
      room.backToLobby();
    }
  }

  return {
    want() {
      if (mine) return;
      mine = true;
      room.sendApp('all', wishMessage('again', matchId));
      step();
    },
    toLobby() {
      if (room.state().role === 'host') return room.backToLobby();
      const host = room.state().seats.find((s) => s.host);
      if (host) room.sendApp(host.seat, wishMessage('lobby', matchId));
    },
    message(from, data) {
      const wish = readWish(data, matchId);
      if (wish === 'again') {
        theirs.add(from);
        step();
      } else if (wish === 'lobby' && room.state().role === 'host') room.backToLobby();
    },
    step,
    wished() {
      if (agreed) return 'agreed';
      return mine ? 'mine' : theirs.size > 0 ? 'theirs' : 'none';
    },
  };
}
