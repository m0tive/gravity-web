import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BUILD } from '../../build.ts';
import { NO_INPUT } from '../../game/types.ts';
import { FakeNet } from '../../net/fake.testing.ts';
import { joinRoom } from '../../net/room.ts';
import {
  addBot,
  chooseMap,
  createRoom,
  getBotSeat,
  getGame,
  hasBot,
  leaveRoom,
  removeBot,
} from './currentRoom.ts';
import { createBotPlayer } from './botPlayer.ts';

let net: FakeNet;

beforeEach(() => {
  vi.useFakeTimers();
  net = new FakeNet();
});

afterEach(() => {
  leaveRoom();
  vi.useRealTimers();
});

/** Frame by frame until `done`. The host's engine is always on, so it soon loses its ships. */
function run(ms: number, done: () => boolean = () => false): void {
  for (let t = 0; t < ms && !done(); t += 1000 / 60) {
    net.clock.advance(1000 / 60);
    vi.advanceTimersByTime(1000 / 60);
    getGame()?.drive(() => ({ ...NO_INPUT, thrust: true }));
    getGame()?.frame(1 / 60);
  }
}

const screen = () => getGame()?.state().screen.kind;

function hosting() {
  const room = createRoom({ kind: 'host', capacity: 2 }, net.deps());
  run(500);
  return room;
}

test('a bot joins, wins, plays again and on another map, and makes way for a person', () => {
  const room = hosting();
  addBot();
  addBot();
  run(1000);
  expect(room.state().seats).toHaveLength(2);
  expect(getBotSeat()).toBe(1);
  expect(room.state().canStart).toBe(true);

  room.start();
  const first = getGame()!;
  run(150_000, () => screen() === 'end');
  expect(first.state()).toMatchObject({ mine: 0, theirs: 5 });
  expect(first.net.stats()).toMatchObject({ desyncs: 0, repairs: 0 });

  // The bot has asked too, by itself.
  run(2000);
  expect(first.state().wished).toBe('theirs');
  first.playAgain();
  run(8000, () => getGame() !== first && screen() === 'play');
  expect(getGame()!.matchId).toBe(2);
  expect(screen()).toBe('play');

  getGame()!.toLobby();
  run(1000);
  expect(getGame()).toBeNull();
  chooseMap('dust-up');
  run(1000);
  expect(room.state().canStart).toBe(true);
  room.start();
  run(60_000, () => (getGame()?.state().theirs ?? 0) > 0);
  expect(getGame()!.world.level.id).toBe('dust-up');
  expect(getGame()!.state().theirs).toBe(1);

  getGame()!.toLobby();
  run(1000);
  removeBot();
  expect(hasBot()).toBe(false);
  run(1000);
  expect(room.state().seats).toHaveLength(1);
  expect(getBotSeat()).toBeNull();

  const person = joinRoom({ code: room.state().code, build: BUILD.commit }, net.deps());
  run(1000);
  expect(person.state().phase).toBe('lobby');
  // No room for a bot now.
  addBot();
  expect(hasBot()).toBe(false);
  person.leave();
  run(1000);
  addBot();
  run(1000);
  expect(room.state().canStart).toBe(true);
});

test('leaving takes the bot along, and it needs no matchmaking', () => {
  net.brokerDown = true;
  const room = createRoom({ kind: 'host', capacity: 2 }, net.deps(), true);
  run(500);
  expect(room.state()).toMatchObject({ phase: 'lobby', problem: 'broker' });
  addBot();
  run(1000);
  expect(room.state().canStart).toBe(true);
  room.start();
  run(5000, () => screen() === 'play');
  expect(screen()).toBe('play');
  leaveRoom();
  expect(hasBot()).toBe(false);
  run(2000);
});

test("the bot's match, which nobody draws, keeps no list of repaints", () => {
  const room = hosting();
  const bot = createBotPlayer(
    { code: room.state().code, build: BUILD.commit },
    net.deps(),
    () => {},
  );
  run(1000);
  room.start();
  run(1000);
  const { dirty } = bot.game()!.world.level.terrain;
  dirty.push({ x: 0, y: 0, w: 1, h: 1 });
  bot.frame(1 / 60);
  expect(dirty).toHaveLength(0);
  bot.leave();
});
