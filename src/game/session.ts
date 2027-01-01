import { count } from '../log/counts.ts';
import { getBest, saveBest } from '../storage.ts';
import { createSound } from './audio/index.ts';
import { DT } from './config.ts';
import type { TouchScheme } from './input/index.ts';
import { compileLevel, restoreTerrain } from './levels/index.ts';
import { startLoop } from './loop.ts';
import { createRenderer } from './render/index.ts';
import { createControls, watchSize } from './shared.ts';
import { createWorld, stepWorld } from './sim/index.ts';
import {
  NO_INPUT,
  type LevelSource,
  type LossCause,
  type ShipInput,
  type ShotKind,
  type World,
} from './types.ts';

export type Phase = 'briefing' | 'playing' | 'paused' | 'won' | 'lost';

/** How long after the last ship or pod the end screen waits, so that it can be seen. */
const END_DELAY_STEPS = Math.round(1.2 / DT);
/** Then the sounds still ringing get this long before the audio stops. */
const END_SOUND_MS = 1500;

export interface Result {
  /** Seconds flown. */
  time: number;
  /** Solo wins only. */
  best: number | null;
  isBest: boolean;
  /** The team that won a duel: in this split screen one, the player index. */
  winner: number | null;
  /** Solo: what finished off the last ship. */
  reason: string | null;
}

export interface SessionState {
  phase: Phase;
  muted: boolean;
  result: Result | null;
}

type FrameListener = (world: World, seconds: number, settled: boolean) => void;

export interface Session {
  world: () => World;
  /** Changes only when the phase or mute does; safe for useSyncExternalStore. */
  state: () => SessionState;
  subscribe: (listener: () => void) => () => void;
  /**
   * Called after every drawn frame, with the time the clock should show. `settled` means that no
   * frame may follow for a while, so every value must be shown now.
   */
  onFrame: (listener: FrameListener) => () => void;
  /** Called after each step that moved the world, while `world.events` are its events. */
  onStep: (listener: (world: World) => void) => () => void;
  /** Leave the briefing. Call from a click or key press so that sound may start. */
  start: () => void;
  pause: () => void;
  resume: () => void;
  togglePause: () => void;
  restart: () => void;
  toggleMute: () => void;
  /** Put on-screen controls in `host`, replacing any of another scheme. Safe to call again. */
  enableTouch: (host: HTMLElement, scheme: TouchScheme) => void;
  /** Advance by hand, for automated testing. Inputs default to none. */
  step: (count: number, inputs?: readonly ShipInput[]) => void;
  dispose: () => void;
}

const SHOT_LOSS: Record<ShotKind, (own: boolean) => string> = {
  bullet: () => 'Shot down by the other ship.',
  bomb: (own) =>
    own ? 'Caught in your own bomb blast.' : "Caught in the other ship's bomb blast.",
  turret: () => 'Shot down by a turret.',
};

/** The end screen's words for what destroyed a player's ship. */
export function lossReason(cause: LossCause, player: number): string {
  switch (cause.by) {
    case 'shot':
      return SHOT_LOSS[cause.kind](cause.owner === player);
    case 'scrape':
      return 'Left lying on its side too long.';
    case 'crash':
      return cause.dry ? 'Ran out of fuel and fell.' : 'The impact was too hard.';
    case 'stranded':
      return 'Stranded without fuel.';
  }
}

export function createSession(canvas: HTMLCanvasElement, source: LevelSource): Session {
  const uncount = count('sessions');
  const level = compileLevel(source);
  /** The terrain before anything was dug, for restarting. */
  const pristine = level.terrain.cells.slice();
  let world = createWorld(level);
  const renderer = createRenderer(canvas, world);
  const sound = createSound();

  let state: SessionState = { phase: 'briefing', muted: sound.muted, result: null };
  const listeners = new Set<() => void>();
  const frameListeners = new Set<FrameListener>();
  const stepListeners = new Set<(world: World) => void>();
  /** Steps since the game ended, and the tick on which it did. */
  let endSteps = 0;
  let endTick: number | null = null;
  let reason: string | null = null;
  let disposed = false;
  let soundTimer: ReturnType<typeof setTimeout> | undefined;

  const set = (patch: Partial<SessionState>) => {
    state = { ...state, ...patch };
    loop.wake();
    listeners.forEach((listener) => listener());
  };

  const pause = () => {
    if (state.phase !== 'playing') return;
    sound.setPaused(true);
    set({ phase: 'paused' });
  };
  const resume = () => {
    if (state.phase !== 'paused') return;
    sound.unlock();
    sound.setPaused(false);
    set({ phase: 'playing' });
  };
  const togglePause = () => (state.phase === 'paused' ? resume() : pause());

  const input = createControls(level.mode, togglePause);

  const finish = () => {
    const time = (endTick ?? world.tick) * DT;
    const won = world.status === 'won';
    const solo = level.mode === 'solo';
    const isBest = solo && won && saveBest(level.id, time);
    set({
      // A finished duel is a win for someone.
      phase: solo && !won ? 'lost' : 'won',
      result: { time, best: solo ? getBest(level.id) : null, isBest, winner: world.winner, reason },
    });
    soundTimer = setTimeout(() => sound.setPaused(true), END_SOUND_MS);
  };

  const advance = (inputs: readonly ShipInput[]) => {
    const tick = world.tick;
    stepWorld(world, inputs);
    // Events are only new if the world moved on.
    if (world.tick !== tick) {
      renderer.onEvents(world);
      sound.onStep(world);
      stepListeners.forEach((listener) => listener(world));
      for (const event of world.events) {
        if (event.type === 'shipLost') reason = lossReason(event.cause, event.player);
      }
    }
    if (world.status === 'playing') return;
    endTick ??= world.tick;
    if (++endSteps === END_DELAY_STEPS) finish();
  };

  const readInputs = () => world.ships.map((_, player) => input.read(player));

  const draw = (alpha: number, frameDt: number, settled = state.phase !== 'playing') => {
    renderer.draw(world, alpha, frameDt);
    const seconds = (endTick ?? world.tick) * DT;
    frameListeners.forEach((listener) => listener(world, seconds, settled));
  };

  // Stands still, and draws nothing new, behind the briefing, pause and end screens.
  const loop = startLoop({
    running: () => state.phase === 'playing',
    step: () => advance(readInputs()),
    draw,
  });

  const unwatch = watchSize(canvas, () => {
    renderer.resize();
    loop.wake();
  });
  // A browser may throw away the picture of a canvas and hand it back blank.
  canvas.addEventListener('contextrestored', loop.wake);

  const onVisibility = () => {
    if (document.hidden) pause();
    else loop.wake();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    world: () => world,
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onFrame(listener) {
      frameListeners.add(listener);
      // It has not seen the frame on screen.
      loop.wake();
      return () => void frameListeners.delete(listener);
    },
    onStep(listener) {
      stepListeners.add(listener);
      return () => void stepListeners.delete(listener);
    },
    start() {
      if (state.phase !== 'briefing') return;
      sound.unlock();
      set({ phase: 'playing' });
    },
    pause,
    resume,
    togglePause,
    restart() {
      clearTimeout(soundTimer);
      restoreTerrain(level.terrain, pristine);
      world = createWorld(level);
      renderer.restart(world);
      endSteps = 0;
      endTick = null;
      reason = null;
      sound.unlock();
      sound.setPaused(false);
      set({ phase: 'playing', result: null });
    },
    toggleMute() {
      const muted = !state.muted;
      sound.setMuted(muted);
      // Some browsers only let sound start from a gesture; this is one.
      if (!muted) sound.unlock();
      set({ muted });
    },
    enableTouch(host, scheme) {
      input.enableTouch(host, scheme);
      loop.wake();
    },
    step(count, inputs) {
      const given = inputs ?? world.ships.map(() => NO_INPUT);
      for (let i = 0; i < count; i++) advance(given);
      draw(1, count * DT, true);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      uncount();
      loop();
      clearTimeout(soundTimer);
      unwatch();
      canvas.removeEventListener('contextrestored', loop.wake);
      document.removeEventListener('visibilitychange', onVisibility);
      input.dispose();
      renderer.dispose();
      sound.dispose();
      listeners.clear();
      frameListeners.clear();
      stepListeners.clear();
    },
  };
}
