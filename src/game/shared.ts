/** What the solo session and the online match both need around the sim. */
import {
  combine,
  createKeyboard,
  createTouch,
  type InputSource,
  type TouchScheme,
} from './input/index.ts';
import type { Mode } from './types.ts';

export interface Controls extends InputSource {
  /** Put on-screen controls in `host`, replacing any of another scheme. Safe to call again. */
  enableTouch: (host: HTMLElement, scheme: TouchScheme) => void;
}

/** The keyboard, and the touch controls once asked for. */
export function createControls(mode: Mode, onPause: () => void): Controls {
  const keyboard = createKeyboard(mode, onPause);
  let touch: InputSource | null = null;
  let scheme: TouchScheme | null = null;
  let input: InputSource = keyboard;
  let disposed = false;
  return {
    read: (player) => input.read(player),
    enableTouch(host, next) {
      if (disposed || scheme === next) return;
      touch?.dispose();
      scheme = next;
      touch = createTouch(host, next);
      input = combine(keyboard, touch);
    },
    dispose() {
      disposed = true;
      keyboard.dispose();
      touch?.dispose();
    },
  };
}

/** The renderer sizes the canvas itself, so watch the space around it. Returns the undo. */
export function watchSize(canvas: HTMLCanvasElement, resize: () => void): () => void {
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement ?? canvas);
  resize();
  return () => observer.disconnect();
}
