import { TOUCH_SCHEMES, type TouchScheme } from './game/input/index.ts';

/** What the game remembers between visits. Storage may be blocked or full, so never throw. */

const BEST = 'gravity-web:best:';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered; the game still works.
  }
}

/** Best time for a mission in seconds, or null. */
export function getBest(levelId: string): number | null {
  const value = Number(read(BEST + levelId));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Record a finished time. True if it beats (or is) the first best. */
export function saveBest(levelId: string, seconds: number): boolean {
  const best = getBest(levelId);
  if (best !== null && seconds >= best) return false;
  write(BEST + levelId, String(seconds));
  return true;
}

const ONLINE_MAP = 'gravity-web:online-map';

/** The map last hosted online, as saved: the caller checks it against the maps there are. */
export const getOnlineMap = (): string | null => read(ONLINE_MAP);

export const setOnlineMap = (id: string): void => write(ONLINE_MAP, id);

const TOUCH = 'gravity-web:touch';

export function getTouchScheme(): TouchScheme {
  const saved = read(TOUCH);
  // Saved before there was a choice of side.
  if (saved === 'stick') return 'stick-left';
  return TOUCH_SCHEMES.find((scheme) => scheme === saved) ?? 'buttons';
}

export function setTouchScheme(scheme: TouchScheme): void {
  write(TOUCH, scheme);
}

const FULLSCREEN = 'gravity-web:fullscreen';

/** Whether to play in full screen. Off unless chosen. */
export function getFullscreen(): boolean {
  return read(FULLSCREEN) === 'on';
}

export function setFullscreen(on: boolean): void {
  write(FULLSCREEN, on ? 'on' : 'off');
}
