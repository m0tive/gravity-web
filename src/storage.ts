import type { TouchScheme } from './game/input/index.ts';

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

const TOUCH = 'gravity-web:touch';

export function getTouchScheme(): TouchScheme {
  return read(TOUCH) === 'stick' ? 'stick' : 'buttons';
}

export function setTouchScheme(scheme: TouchScheme): void {
  write(TOUCH, scheme);
}
