/**
 * Full screen, so that the browser's bars are hidden while playing. It is always the whole
 * document, so that it survives moving between pages. No React here.
 */
import { getFullscreen, setFullscreen } from '../storage.ts';

/** The parts of the document used here. Old Safari has them only with a webkit prefix. */
interface FullscreenDocument {
  fullscreenEnabled?: boolean;
  fullscreenElement?: unknown;
  exitFullscreen?: () => Promise<void>;
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: unknown;
  webkitExitFullscreen?: () => void;
  documentElement: {
    requestFullscreen?: (options?: { navigationUI: 'hide' }) => Promise<void>;
    webkitRequestFullscreen?: () => void;
  };
  addEventListener: (type: string, listener: () => void) => void;
}

/** How long after the browser takes us out an Escape press is taken to be the one that did it. */
const ESCAPE_MS = 500;

const listeners = new Set<() => void>();
const leftListeners = new Set<() => void>();
let watching = false;
let wasOn = false;
/** Set while we are the ones leaving. */
let leaving = false;
let leftAt = -Infinity;
let installedAtLoad: boolean | null = null;

const page = () => document as unknown as FullscreenDocument;
const notify = () => listeners.forEach((listener) => listener());

export function supported(): boolean {
  const doc = page();
  const root = doc.documentElement;
  if (root.requestFullscreen) return doc.fullscreenEnabled === true;
  return !!root.webkitRequestFullscreen && doc.webkitFullscreenEnabled === true;
}

export function isOn(): boolean {
  const doc = page();
  return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

function changed(): void {
  const on = isOn();
  // Safari may send both the plain event and the prefixed one.
  if (on === wasOn) return;
  wasOn = on;
  const byBrowser = !on && !leaving;
  leaving = false;
  if (byBrowser) {
    leftAt = Date.now();
    leftListeners.forEach((listener) => listener());
  }
  notify();
}

/**
 * The Escape that leaves full screen may reach the page as well, after we have already paused. It
 * must not then resume the game, or go back a menu.
 */
function swallowEscape(event: KeyboardEvent): void {
  if (event.code !== 'Escape' || Date.now() - leftAt > ESCAPE_MS) return;
  event.preventDefault();
  event.stopPropagation();
}

function watch(): void {
  if (watching) return;
  watching = true;
  wasOn = isOn();
  page().addEventListener('fullscreenchange', changed);
  page().addEventListener('webkitfullscreenchange', changed);
  // Capture, to come before the game's and the menus' own key listeners.
  window.addEventListener('keydown', swallowEscape, true);
}

/** Refusals are normal (no tap, a sandboxed frame) and leave the page as it was. */
function quietly(request: () => unknown, refused?: () => void): void {
  try {
    Promise.resolve(request()).catch(() => refused?.());
  } catch {
    refused?.();
  }
}

/** Only works from a tap, click or key press. */
export function enter(): void {
  if (!supported() || isOn()) return;
  watch();
  const root = page().documentElement;
  quietly(() =>
    root.requestFullscreen
      ? // Also hide Android's navigation bar.
        root.requestFullscreen({ navigationUI: 'hide' })
      : root.webkitRequestFullscreen?.(),
  );
}

export function leave(): void {
  if (!isOn()) return;
  watch();
  leaving = true;
  const doc = page();
  quietly(
    () => (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.()),
    () => (leaving = false),
  );
}

/** Told when full screen or the choice changes. */
export function subscribe(listener: () => void): () => void {
  watch();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Opened from the home screen, so there are no browser bars to hide. */
function installed(): boolean {
  // Looked up once: in some browsers our own full screen matches `display-mode` too.
  installedAtLoad ??=
    (navigator as { standalone?: boolean }).standalone === true ||
    (!isOn() &&
      window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches);
  return installedAtLoad;
}

/** What the menus offer: the switch, the note about the home screen, or nothing. */
export function offer(): 'switch' | 'home-screen' | null {
  if (installed()) return null;
  if (supported()) return 'switch';
  // iPhone allows full screen for videos only (WebKit bug 206854). Rather than read the user agent,
  // look for `navigator.standalone`, which WebKit has and others do not, on a touch device. iPad
  // and Mac have it too, but support full screen and so never get here.
  const touch = navigator.maxTouchPoints > 0;
  return touch && 'standalone' in navigator ? 'home-screen' : null;
}

/** The menu's switch. */
export function choose(on: boolean): void {
  setFullscreen(on);
  if (on) enter();
  else leave();
  notify();
}

/** Call from a tap that starts playing: goes into full screen if that was chosen. */
export function enterIfChosen(): void {
  if (getFullscreen() && !installed()) enter();
}

interface Playable {
  state: () => { phase: string };
  subscribe: (listener: () => void) => () => void;
  pause: () => void;
}

/**
 * Full screen for a game: entered when play starts or goes on, and the game pauses if the browser
 * takes it away (back gesture, Escape, iPad's close button). Returns the undo.
 */
export function followSession(session: Playable): () => void {
  watch();
  let phase = session.state().phase;
  // Told at once, inside the tap that started play, which is what the browser asks for.
  const unsubscribe = session.subscribe(() => {
    const next = session.state().phase;
    if (next === 'playing' && phase !== 'playing') enterIfChosen();
    phase = next;
  });
  const left = () => session.pause();
  leftListeners.add(left);
  return () => {
    unsubscribe();
    leftListeners.delete(left);
  };
}
