/**
 * One online match: the world, rollback, sound and the room's messages from the moment it starts,
 * and, while a page shows it, canvas, input and the frame loop. All outside React.
 */
import { count } from '../../log/counts.ts';
import type { Match, Room } from '../../net/room.ts';
import { createSound, type Sound } from '../audio/index.ts';
import { DT, DUEL_KILLS, TEAM_KILLS } from '../config.ts';
import type { TouchScheme } from '../input/index.ts';
import { findArena } from '../levels/arenas.ts';
import { compileLevel } from '../levels/index.ts';
import { startFrames, type Frames } from '../loop.ts';
import { createNetplay, type FrameResult, type Netplay } from '../netplay/index.ts';
import { createRenderer } from '../render/index.ts';
import { createControls, watchSize, type Controls } from '../shared.ts';
import { createWorld } from '../sim/index.ts';
import { NO_INPUT, type Level, type LevelSource, type ShipInput, type World } from '../types.ts';
import { createRematch, type Wished } from './rematch.ts';
import { createScreens, type Screen } from './screen.ts';
import { keepAwake } from './wake.ts';

/** Hidden for longer than this and the match is given up: the others would have dropped us. */
export const AWAY_MS = 10_000;
/** A round trip worse than this is worth saying. */
const SLOW_MS = 200;
/** Not said before this: starting up holds the first measurements back. */
const SLOW_FROM_TICKS = 180;
/** "YOU" stays for this many ticks after the start. */
const MARK_TICKS = 90;
/** An end screen runs on as play does for this long: the last sounds, and the bot's asking. */
const REST_MS = 2000;
/** From then on, between one run of the match and the next: for the links, and for the bot. */
const REST_FRAME_MS = 250;
/** How long into an end screen the phone is still kept from going dark. */
const AWAKE_MS = 60_000;

export interface MatchState {
  screen: Screen;
  /** The pause button's menu. The game goes on behind it. */
  menu: boolean;
  muted: boolean;
  mine: number;
  theirs: number;
  /** Round trip in ms, when it is poor. */
  slow: number | null;
  wished: Wished;
  /** Someone is still there to play again with. */
  together: boolean;
  /** Seconds the match took, once over. */
  time: number | null;
}

export interface View {
  enableTouch: (host: HTMLElement, scheme: TouchScheme) => void;
  detach: () => void;
}

/** As for solo's `onFrame`: `settled` while the world stands still. */
type FrameListener = (world: World, seconds: number, settled: boolean) => void;

export interface OnlineMatch {
  matchId: number;
  /** Your ship's number, its team and the points that win. */
  seat: number;
  team: number;
  goal: number;
  state: () => MatchState;
  subscribe: (listener: () => void) => () => void;
  onFrame: (listener: FrameListener) => () => void;
  attach: (canvas: HTMLCanvasElement) => View;
  setMenu: (open: boolean) => void;
  toggleMute: () => void;
  playAgain: () => void;
  toLobby: () => void;
  /** Whether the next match is on its way. */
  rematching: () => boolean;
  /** One frame without drawing: `attach` does this itself. `elapsed` is in seconds. */
  frame: (elapsed: number) => FrameResult;
  /**
   * Called with each frame's seconds, drawn or not, and what came of it: for who has no frames of
   * their own, or watches the game from outside.
   */
  onElapsed: (listener: (seconds: number, result: FrameResult) => void) => () => void;
  /** Fly the ship by program (a bot, or a test), and look inside. */
  drive: (pilot: ((world: World) => ShipInput) | null) => void;
  world: World;
  net: Netplay;
  dispose: () => void;
}

export interface MatchOptions {
  /** No sound, and the page is left alone: for a player that lives inside another's page. */
  headless?: boolean;
  /** Whether everybody else is in this page, so that nobody is kept waiting while it is hidden. */
  local?: () => boolean;
}

const SILENCE: Sound = {
  unlock() {},
  onStep() {},
  hush() {},
  setMuted() {},
  muted: true,
  setPaused() {},
  dispose() {},
};

/** The arena last compiled, not yet dug: a bot game asks for each one twice. */
let compiled: Level | null = null;

/** A level with ground of its own. The rest of it is only ever read. */
function freshLevel(source: LevelSource): Level {
  if (compiled?.id !== source.id) compiled = compileLevel(source);
  const { terrain } = compiled;
  return { ...compiled, terrain: { ...terrain, cells: terrain.cells.slice(), dirty: [] } };
}

/** Animation frames, until `resting`: then a slow timer, which does nothing on a hidden page. */
function restingFrames(resting: () => boolean): Frames {
  let cancel = () => {};
  return {
    request(next) {
      if (!resting()) {
        const frame = requestAnimationFrame(next);
        cancel = () => cancelAnimationFrame(frame);
        return frame;
      }
      const tick = () => {
        if (document.visibilityState !== 'hidden') return next(performance.now());
        timer = setTimeout(tick, REST_FRAME_MS);
      };
      let timer = setTimeout(tick, REST_FRAME_MS);
      cancel = () => clearTimeout(timer);
      return 0;
    },
    cancel: () => cancel(),
  };
}

export function createMatch(room: Room, match: Match, options: MatchOptions = {}): OnlineMatch {
  // The room has already turned away a level that isn't one of these.
  const source = findArena(match.levelId);
  if (!source) throw new Error(`No arena '${match.levelId}'`);
  const world = createWorld(freshLevel(source), match.seed, match.seats.length);
  /** A ship's number is its place among the seats of the match. */
  const seat = Math.max(0, match.seats.indexOf(room.state().seat ?? -1));
  const team = world.ships[seat]!.team;
  const now = () => performance.now();
  const net = createNetplay({
    world,
    you: seat,
    matchId: match.matchId,
    sendPacket: (to, packet) => room.send(to === 'all' ? to : match.seats[to]!, packet),
    sendMessage: (to, message) => room.sendApp(to === 'all' ? to : match.seats[to]!, message),
    now,
  });
  const sound = options.headless ? SILENCE : createSound();
  const rematch = createRematch(room, match.matchId);
  const screenOf = createScreens();

  const listeners = new Set<() => void>();
  const frameListeners = new Set<FrameListener>();
  const elapsedListeners = new Set<(seconds: number, result: FrameResult) => void>();
  let controls: Controls | null = null;
  let pilot: ((world: World) => ShipInput) | null = null;
  let menu = false;
  let alone = false;
  let cutOff = false;
  let away = false;
  let disposed = false;
  let screen: Screen = { kind: 'count', n: 0 };
  let state!: MatchState;
  let key = '';

  const othersGone = () =>
    room.state().seats.every((s) => s.you || s.link === 'gone' || !match.seats.includes(s.seat));

  function publish(): void {
    const { result, score } = net.status();
    const rtt = Math.max(0, ...room.state().seats.map((s) => (s.you ? 0 : (s.rtt ?? 0))));
    const next: MatchState = {
      screen,
      menu,
      muted: sound.muted,
      mine: score[team]!,
      theirs: score[1 - team]!,
      // A hidden page holds its own timers back: that is no slow connection.
      slow:
        rtt > SLOW_MS && world.tick > SLOW_FROM_TICKS && !options.local?.()
          ? Math.round(rtt / 50) * 50
          : null,
      wished: rematch.wished(),
      together: !alone,
      time: result?.time ?? null,
    };
    const nextKey = JSON.stringify(next);
    if (nextKey === key) return;
    key = nextKey;
    state = next;
    listeners.forEach((listener) => listener());
  }

  function update(): void {
    screen = screenOf({ status: net.status(), team, alone, cutOff, away }, now());
    if (screen.kind === 'end' || screen.kind === 'broken') menu = false;
    publish();
  }

  function listen() {
    const index = (from: number) => match.seats.indexOf(from);
    return [
      room.onPacket((from, packet) => net.packet(index(from), packet)),
      room.onApp((from, message) => {
        net.message(index(from), message);
        rematch.message(from, message);
        publish();
      }),
      room.onGone((from) => {
        net.gone(index(from));
        if (alone || !othersGone()) return;
        alone = true;
        cutOff = navigator?.onLine === false;
        update();
      }),
      room.subscribe(() => {
        rematch.step();
        publish();
      }),
    ];
  }
  const unlisten = listen();

  // Hidden too long: leave, so that the other is not kept waiting.
  let hiddenAt: number | null = null;
  let awayTimer: ReturnType<typeof setTimeout> | undefined;
  const giveUp = () => {
    if (disposed || away || net.status().result || alone) return;
    away = true;
    sound.hush();
    room.leave();
    update();
  };
  const onVisibility = () => {
    clearTimeout(awayTimer);
    if (document.visibilityState === 'hidden') {
      if (options.local?.()) return;
      hiddenAt = Date.now();
      awayTimer = setTimeout(giveUp, AWAY_MS);
    } else {
      // A frozen page runs no timers, so the clock is looked at too.
      if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) giveUp();
      hiddenAt = null;
    }
  };
  if (!options.headless) {
    globalThis.document?.addEventListener('visibilitychange', onVisibility);
  }
  // Closing or leaving the page closes the room. The browser may yet bring the page back.
  const onPageHide = () => {
    if (net.status().result) {
      // Nobody is there to play again with.
      alone = true;
      update();
    } else giveUp();
  };
  if (!options.headless) globalThis.window?.addEventListener('pagehide', onPageHide);

  const read = (): ShipInput => {
    // Read even when idle, so that no tap is left waiting.
    const input = pilot?.(world) ?? controls?.read(0) ?? NO_INPUT;
    return menu ? NO_INPUT : input;
  };

  const setMenu = (open: boolean) => {
    if (open && (screen.kind === 'end' || screen.kind === 'broken')) return;
    menu = open;
    publish();
  };

  /** All of a frame but the drawing and the sound. */
  function frame(elapsed: number) {
    const result = net.frame(elapsed * 1000, read);
    update();
    elapsedListeners.forEach((listener) => listener(elapsed, result));
    return result;
  }

  function attach(canvas: HTMLCanvasElement): View {
    const renderer = createRenderer(canvas, world, {
      seat,
      pose: (ship, alpha) => net.drawn(ship, alpha),
      marked: () => screen.kind === 'count' || world.tick < MARK_TICKS,
    });
    // The solo keys and touch controls, whichever seat is yours.
    const input = createControls('solo', () => setMenu(!menu));
    controls = input;
    const unwatch = watchSize(canvas, () => renderer.resize());
    const sleep = keepAwake();
    // Sound may only start from a gesture. iPhone counts lifting the finger, not putting it down.
    const unlock = () => sound.unlock();
    unlock();
    const gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
    gestures.forEach((type) => window.addEventListener(type, unlock, true));

    // An end screen is the last thing a match shows.
    let ended = false;
    let resting = false;
    let restTimer: ReturnType<typeof setTimeout> | undefined;
    let darkTimer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      ended = true;
      restTimer = setTimeout(() => {
        resting = true;
        sound.setPaused(true);
      }, REST_MS);
      darkTimer = setTimeout(sleep, AWAKE_MS);
    };

    const stop = startFrames(
      (elapsed) => {
        const { events, steps, alpha } = frame(elapsed);
        // Such a screen is opaque: nothing of the cave is seen behind it.
        const covered = screen.kind === 'end' || screen.kind === 'broken';
        if (covered && !ended) settle();
        const { phase, result } = net.status();
        const stalled = phase === 'waiting' || phase === 'out-of-step';
        if (stalled) sound.hush();
        else sound.onStep(world, seat);
        if (!covered) {
          if (steps > 0 || events.length > 0) renderer.onEvents(world);
          renderer.draw(world, alpha, elapsed);
          const seconds = result?.time ?? world.tick * DT;
          frameListeners.forEach((listener) => listener(world, seconds, stalled));
        }
        update();
      },
      restingFrames(() => resting),
    );

    return {
      enableTouch: input.enableTouch,
      detach() {
        stop();
        clearTimeout(restTimer);
        clearTimeout(darkTimer);
        unwatch();
        sleep();
        gestures.forEach((type) => window.removeEventListener(type, unlock, true));
        input.dispose();
        if (controls === input) controls = null;
        renderer.dispose();
        sound.hush();
      },
    };
  }

  const uncount = count('matches');
  publish();
  return {
    matchId: match.matchId,
    seat,
    team,
    goal: match.seats.length > 2 ? TEAM_KILLS : DUEL_KILLS,
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onFrame(listener) {
      frameListeners.add(listener);
      return () => void frameListeners.delete(listener);
    },
    onElapsed(listener) {
      elapsedListeners.add(listener);
      return () => void elapsedListeners.delete(listener);
    },
    attach,
    frame,
    setMenu,
    toggleMute() {
      sound.setMuted(!sound.muted);
      if (!sound.muted) sound.unlock();
      publish();
    },
    playAgain() {
      sound.unlock();
      rematch.want();
      publish();
    },
    toLobby: () => rematch.toLobby(),
    rematching: () => rematch.wished() === 'agreed',
    drive: (next) => {
      pilot = next;
    },
    world,
    net,
    dispose() {
      if (disposed) return;
      disposed = true;
      uncount();
      clearTimeout(awayTimer);
      globalThis.document?.removeEventListener('visibilitychange', onVisibility);
      globalThis.window?.removeEventListener('pagehide', onPageHide);
      unlisten.forEach((off) => off());
      listeners.clear();
      frameListeners.clear();
      elapsedListeners.clear();
      sound.dispose();
    },
  };
}
