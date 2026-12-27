/** The game's sound, all synthesised. A silent no-op until unlocked, and where there is no audio. */
import type { World } from '../types.ts';
import { createGate } from './gate.ts';
import { createEngine, createMaster, playVoice } from './synth.ts';
import type { Engine, Master, Playing } from './synth.ts';
import { panFor, voiceDuration, voicesFor } from './voices.ts';

export interface Sound {
  /** Call from a user gesture; safe to call repeatedly. */
  unlock(): void;
  /** After every sim step: plays `world.events` and keeps the engines in line with the ships. */
  onStep(world: World): void;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
  setPaused(paused: boolean): void;
  dispose(): void;
}

export const MUTE_KEY = 'gravity-web.muted';

/** Time for the engines to fade before the context stops. */
const SUSPEND_DELAY_MS = 120;

function readMuted(): boolean {
  try {
    return globalThis.localStorage?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    globalThis.localStorage?.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Private mode or storage turned off: the choice lasts for this page only.
  }
}

function contextClass(): typeof AudioContext | undefined {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let master: Master | null = null;
  const engines = new Map<number, Engine>();
  const playing = new Map<number, Playing>();
  const gate = createGate();
  let muted = readMuted();
  let paused = false;
  let disposed = false;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;

  const hidden = () => globalThis.document?.visibilityState === 'hidden';
  const quiet = () => {
    for (const engine of engines.values()) engine.set(false);
  };

  /** Run or suspend the context to match the page, the pause and the mute. */
  function sync(): void {
    if (!ctx) return;
    clearTimeout(suspendTimer);
    if (!paused && !muted && !hidden()) {
      // Asked even if it reads 'running': a suspend may still be on its way. Also wakes iOS
      // from 'interrupted'.
      ctx.resume().catch(() => {});
      return;
    }
    quiet();
    const current = ctx;
    const suspend = () => {
      current.suspend().catch(() => {});
    };
    // Timers are throttled on a hidden page, so stop at once there.
    if (hidden()) suspend();
    else suspendTimer = setTimeout(suspend, SUSPEND_DELAY_MS);
  }

  globalThis.document?.addEventListener('visibilitychange', sync);

  return {
    unlock() {
      if (disposed) return;
      if (!ctx || ctx.state === 'closed') {
        const Context = contextClass();
        if (!Context) return;
        try {
          ctx = new Context();
          master = createMaster(ctx, muted);
          engines.clear();
          playing.clear();
          gate.reset();
          // Older iOS only opens the output once something is started inside the gesture.
          const blip = ctx.createBufferSource();
          blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
          blip.connect(ctx.destination);
          blip.start();
        } catch {
          ctx?.close().catch(() => {});
          ctx = null;
          master = null;
          return;
        }
      }
      sync();
    },

    onStep(world) {
      // Nothing is scheduled on a stopped context, or it would all sound at once later.
      if (!ctx || !master || paused || muted || ctx.state !== 'running') return;
      const duel = world.level.mode === 'duel';

      for (const ship of world.ships) {
        const on = world.status === 'playing' && ship.alive && ship.thrusting;
        let engine = engines.get(ship.player);
        if (!engine) {
          if (!on) continue;
          engine = createEngine(ctx, master.input, ship.player);
          engines.set(ship.player, engine);
        }
        engine.set(on, panFor(ship.player, duel));
      }
      for (const [player, engine] of engines) {
        if (!world.ships.some((s) => s.player === player)) engine.set(false);
      }

      for (const event of world.events) {
        for (const voice of voicesFor(event, world)) {
          const admission = gate.admit(
            {
              key: `${voice.kind}:${voice.pan}`,
              minInterval: voice.minInterval,
              priority: voice.priority,
              duration: voiceDuration(voice),
            },
            ctx.currentTime,
          );
          if (!admission) continue;
          if (admission.evict !== null) {
            playing.get(admission.evict)?.stop();
            playing.delete(admission.evict);
          }
          playing.set(admission.id, playVoice(ctx, master.input, voice));
          // Ids only grow, so anything this far back has long finished.
          playing.delete(admission.id - 64);
        }
      }
    },

    setMuted(m) {
      muted = m;
      writeMuted(m);
      master?.setMuted(m);
      // Unmuting is a tap: resuming inside it is what iPhones ask for.
      sync();
    },

    get muted() {
      return muted;
    },

    setPaused(p) {
      if (disposed || p === paused) return;
      paused = p;
      sync();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(suspendTimer);
      globalThis.document?.removeEventListener('visibilitychange', sync);
      for (const engine of engines.values()) engine.stop();
      engines.clear();
      playing.clear();
      ctx?.close().catch(() => {});
      ctx = null;
      master = null;
    },
  };
}
