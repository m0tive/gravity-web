/**
 * The one room, kept outside React so that it outlives the change from lobby to match and back.
 * There are never two. Pages that need it call `hold()`; when the last lets go, the room is left.
 */
import { BUILD } from '../../build.ts';
import { findArena } from '../../game/levels/arenas.ts';
import { note } from '../../log/index.ts';
import { watchMatch, watchRoom } from '../../log/online.ts';
import { createMatch, type OnlineMatch } from '../../game/online/match.ts';
import { cryptoBytes } from '../../net/code.ts';
import { localDoor, offlineTransport, type LocalDoor } from '../../net/local.ts';
import { peerTransport } from '../../net/peerTransport.ts';
import { hostRoom, joinRoom, type Match, type Room, type RoomDeps } from '../../net/room.ts';
import { realClock } from '../../net/transport.ts';
import type { Seat } from '../../net/types.ts';
import { getOnlineMap, setOnlineMap } from '../../storage.ts';
import { createBotPlayer, type BotPlayer } from './botPlayer.ts';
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
  unwatchGame: () => void;
  /** Host only: how a bot gets into this room. */
  door: LocalDoor | null;
  deps: Partial<RoomDeps>;
  /** Kept after it has left, until the host has seen it go. */
  bot: BotPlayer | null;
  botLeaving: boolean;
  /** No matchmaking: nobody outside this page can get in. */
  offline: boolean;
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

/** The seat the bot sits in, for the screens to call it by. */
export function getBotSeat(): Seat | null {
  if (!current?.bot) return null;
  // The host's room knows of the bot a moment before the bot knows its own seat.
  return current.bot.seat() ?? current.room.state().seats.find((s) => !s.you)?.seat ?? null;
}
export const isOffline = (): boolean => current?.offline ?? false;

/** A bot takes the free seat of a 1v1 we host. */
export function addBot(): void {
  const of = current;
  if (!of?.door || of.bot || of.intent.kind !== 'host' || of.intent.capacity !== 2) return;
  const { phase, seats, code } = of.room.state();
  if (phase !== 'lobby' || seats.length !== 1) return;
  const bot = createBotPlayer(
    { code, build: BUILD.commit, knowsLevel },
    { ...of.deps, transport: of.door.player },
    () => {
      // Turned away, or put out: the seat is free again once the host's room says so.
      if (of.bot !== bot) return;
      note('bot gone');
      of.botLeaving = true;
      forgetBot(of);
      emit();
    },
  );
  of.bot = bot;
  of.botLeaving = false;
  note('bot added');
  emit();
}

export function removeBot(): void {
  if (current?.bot) note('bot removed');
  current?.bot?.leave();
}

/** Whether there is a bot that can still be removed. */
export const hasBot = (): boolean => !!current?.bot && !current.botLeaving;

function forgetBot(of: Current): void {
  const seat = of.bot?.seat();
  const there = of.room.state().seats.some((s) => !s.you && s.seat === seat && s.link !== 'gone');
  if (of.botLeaving && !there) of.bot = null;
}

/** A room without matchmaking, to play the bot in when the service can't be reached. */
export function playBotOffline(): void {
  const room = createRoom({ kind: 'host', capacity: 2 }, devDeps(), true);
  const off = room.subscribe(() => {
    if (room.state().phase !== 'lobby') return;
    off();
    addBot();
  });
}

/** Leaves any room there is, then makes or joins another. */
export function createRoom(
  intent: Intent,
  deps: Partial<RoomDeps> = devDeps(),
  offline = false,
): Room {
  drop('making or joining another');
  const build = BUILD.commit;
  note('new room', { ...(intent.kind === 'host' ? intent : { kind: 'join' }), offline });
  let door: LocalDoor | null = null;
  let room: Room;
  if (intent.kind === 'host') {
    const clock = deps.clock ?? realClock;
    const random = deps.random ?? cryptoBytes;
    const chance = () => {
      const bytes = new Uint8Array(2);
      random(bytes);
      return (bytes[0]! * 256 + bytes[1]!) / 65536;
    };
    const real = offline ? offlineTransport(clock) : (deps.transport ?? peerTransport());
    door = localDoor(real, clock, chance);
    room = hostRoom(
      { capacity: intent.capacity, levelId: lastMap(), build, knowsLevel },
      { ...deps, transport: door.host },
    );
  } else room = joinRoom({ code: intent.code, build, knowsLevel }, deps);
  const offState = room.subscribe(() => {
    // Back in the waiting room for good: the match is over with.
    if (current?.room === room && room.state().phase === 'lobby') {
      if (current.game && !current.game.rematching()) endGame(current);
    }
    if (current?.room === room) forgetBot(current);
    emit();
  });
  const offStart = room.onStart((match) => {
    if (current?.room !== room) return;
    endGame(current);
    current.match = match;
    const of = current;
    of.game = createMatch(room, match, { local: () => of.bot !== null });
    of.unwatchGame = watchMatch(of.game, room, match, of.bot !== null);
    of.game.onElapsed((seconds) => of.bot?.frame(seconds));
    exposeMatch(of.game);
    emit();
  });
  const unwatchRoom = watchRoom(room);
  current = {
    room,
    intent,
    match: null,
    game: null,
    unwatchGame: () => {},
    door,
    deps,
    bot: null,
    botLeaving: false,
    offline,
    off: () => {
      unwatchRoom();
      offState();
      offStart();
    },
  };
  emit();
  return room;
}

function endGame(of: Current): void {
  if (of.game) of.unwatchGame();
  of.game?.dispose();
  of.game = null;
}

function drop(why: string): void {
  const old = current;
  if (!old) return;
  note('left room', { why, phase: old.room.state().phase });
  current = null;
  old.off();
  endGame(old);
  old.bot?.leave();
  old.room.leave();
}

/** `why` goes in the debug log. */
export function leaveRoom(why = 'Leave pressed'): void {
  if (!current) return;
  drop(why);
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
      if (holders === 0) leaveRoom('left the online pages');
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
