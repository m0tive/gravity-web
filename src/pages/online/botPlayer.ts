/**
 * The bot, as a player of its own: a guest in the host's room with a match that nobody sees. It
 * readies itself, plays, and agrees to a rematch. The host's frames are its frames.
 */
import { createBot } from '../../game/bot.ts';
import { count } from '../../log/counts.ts';
import { createMatch, type OnlineMatch } from '../../game/online/match.ts';
import { joinRoom, type GuestOptions, type RoomDeps } from '../../net/room.ts';
import type { Seat } from '../../net/types.ts';

/** Seconds at the end screen before it asks to play again. */
const AGAIN_AFTER = 1.2;

export interface BotPlayer {
  /** The seat it has, or had. Null until it is in. */
  seat(): Seat | null;
  /** Its match, while there is one. */
  game(): OnlineMatch | null;
  /** One frame, of `seconds`. */
  frame(seconds: number): void;
  leave(): void;
}

export function createBotPlayer(
  options: GuestOptions,
  deps: Partial<RoomDeps>,
  onClosed: () => void,
): BotPlayer {
  // The host's page listens for its closing; the bot must not do it too.
  const room = joinRoom(options, { ...deps, onPageHide: () => () => {} });
  let game: OnlineMatch | null = null;
  let seat: Seat | null = null;
  let ended = 0;
  const uncount = count('bots');

  function end(): void {
    game?.dispose();
    game = null;
  }

  const offStart = room.onStart((match) => {
    end();
    game = createMatch(room, match, { headless: true });
    game.drive(createBot(game.seat));
    ended = 0;
  });
  const offState = room.subscribe(() => {
    const state = room.state();
    seat = state.seat ?? seat;
    if (state.phase === 'closed') {
      end();
      offStart();
      offState();
      uncount();
      onClosed();
    } else if (state.phase === 'lobby') {
      if (game && !game.rematching()) end();
      if (state.seats.some((s) => s.you && !s.ready)) room.setReady(true);
    }
  });

  return {
    seat: () => seat,
    game: () => game,
    frame(seconds) {
      if (!game) return;
      game.frame(seconds);
      // Nobody draws this world, so nobody else empties the list of what to repaint.
      game.world.level.terrain.dirty.length = 0;
      if (game.state().screen.kind !== 'end') return;
      ended += seconds;
      if (ended >= AGAIN_AFTER) game.playAgain();
    },
    leave: () => room.leave(),
  };
}
