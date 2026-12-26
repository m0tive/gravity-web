/**
 * The one room, kept outside React so that it outlives the change from lobby to match and back.
 * There are never two. Pages that need it call `hold()`; when the last lets go, the room is left.
 */
import { BUILD } from '../../build.ts';
import { findArena } from '../../game/levels/arenas.ts';
import { createMatch, type OnlineMatch } from '../../game/online/match.ts';
import { hostRoom, joinRoom, type Match, type Room, type RoomDeps } from '../../net/room.ts';
import { getOnlineMap, setOnlineMap } from '../../storage.ts';
import { devDeps, exposeMatch } from './devOnly.ts';

export type Intent = { kind: 'host'; capacity: 2 | 4 } | { kind: 'join'; code: string };

/** The map of a first game. */
export const FIRST_MAP = 'the-bowl-duel';

const knowsLevel = (id: string): boolean => findArena(id) !== undefined;
export const mapName = (id: string): string => findArena(id)?.name ?? id;

/** The map last chosen here, if it is still one there is. */
function lastMap(): string {
  const saved = getOnlineMap();
  return saved !== null && knowsLevel(saved) ? saved : FIRST_MAP;
}

/** The host picks the map of this game and the next ones. */
export function chooseMap(id: string): void {
  if (!knowsLevel(id)) return;
  setOnlineMap(id);
  current?.room.setLevel(id);
}

interface Current {
  room: Room;
  intent: Intent;
  match: Match | null;
  /** The match being played or just ended. It listens from the moment it starts. */
  game: OnlineMatch | null;
  off: () => void;
}

let current: Current | null = null;
let holders = 0;
const listeners = new Set<() => void>();

const emit = () => {
  for (const fn of [...listeners]) fn();
};

export const getRoom = (): Room | null => current?.room ?? null;
export const getIntent = (): Intent | null => current?.intent ?? null;
/** The match last started in this room: its level, seed and seats. */
export const getMatch = (): Match | null => current?.match ?? null;
export const getGame = (): OnlineMatch | null => current?.game ?? null;

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Leaves any room there is, then makes or joins another. */
export function createRoom(intent: Intent, deps: Partial<RoomDeps> = devDeps()): Room {
  drop();
  const build = BUILD.commit;
  const room =
    intent.kind === 'host'
      ? hostRoom({ capacity: intent.capacity, levelId: lastMap(), build, knowsLevel }, deps)
      : joinRoom({ code: intent.code, build, knowsLevel }, deps);
  const offState = room.subscribe(() => {
    // Back in the waiting room for good: the match is over with.
    if (current?.room === room && room.state().phase === 'lobby') {
      if (current.game && !current.game.rematching()) endGame(current);
    }
    emit();
  });
  const offStart = room.onStart((match) => {
    if (current?.room !== room) return;
    endGame(current);
    current.match = match;
    current.game = createMatch(room, match);
    exposeMatch(current.game);
    emit();
  });
  current = {
    room,
    intent,
    match: null,
    game: null,
    off: () => {
      offState();
      offStart();
    },
  };
  emit();
  return room;
}

function endGame(of: Current): void {
  of.game?.dispose();
  of.game = null;
}

function drop(): void {
  const old = current;
  if (!old) return;
  current = null;
  old.off();
  endGame(old);
  old.room.leave();
}

export function leaveRoom(): void {
  if (!current) return;
  drop();
  emit();
}

/**
 * Keep the room while a page is up. The leaving waits a moment, so that going from one holding page
 * to the next (or React mounting a page twice) does not end it.
 */
export function hold(later: (fn: () => void) => void = (fn) => void setTimeout(fn, 0)): () => void {
  holders++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holders--;
    later(() => {
      if (holders === 0) leaveRoom();
    });
  };
}

function sameIntent(a: Intent, b: Intent): boolean {
  if (a.kind === 'host') return b.kind === 'host' && a.capacity === b.capacity;
  return b.kind === 'join' && a.code === b.code;
}

/** Whether the current room is the one `intent` asks for, and still worth showing. */
export function roomIs(intent: Intent): boolean {
  if (!current || !sameIntent(current.intent, intent)) return false;
  const { phase, problem } = current.room.state();
  // Closed with nothing to say: it was left, say by the page being put away.
  return !(phase === 'closed' && problem === null);
}

export const lobbyPath = (intent: Intent): string =>
  intent.kind === 'host' ? `/online/host/${intent.capacity}` : `/join/${intent.code}`;
