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

/** False if it was not saved. */
function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // Not remembered; the game still works.
    return false;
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

export const setOnlineMap = (id: string): void => {
  write(ONLINE_MAP, id);
};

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

/** Somewhere the debug logs can be kept, one text for each run of the page. */
export interface LogStore {
  name: string;
  ids(): string[];
  get(id: string): string | null;
  /** False if it was not saved. */
  set(id: string, text: string): boolean;
  remove(id: string): void;
}

const LOG = 'gravity-web:log:';

function webStore(name: 'localStorage' | 'sessionStorage'): LogStore {
  // Looked up each time, inside a try: reaching for it may itself throw.
  const attempt = <T>(act: (storage: Storage) => T, otherwise: T): T => {
    try {
      return act(globalThis[name]);
    } catch {
      return otherwise;
    }
  };
  return {
    name,
    ids: () =>
      attempt((storage) => {
        const ids: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key?.startsWith(LOG)) ids.push(key.slice(LOG.length));
        }
        return ids;
      }, []),
    get: (id) => attempt((storage) => storage.getItem(LOG + id), null),
    set: (id, text) =>
      attempt((storage) => {
        storage.setItem(LOG + id, text);
        return true;
      }, false),
    remove: (id) => attempt((storage) => storage.removeItem(LOG + id), undefined),
  };
}

/** `window.name` outlasts a reload even where storage is refused. Left alone if something else's. */
function nameStore(): LogStore | null {
  let runs: Record<string, string> = {};
  try {
    const name = window.name;
    if (name !== '' && !name.startsWith(LOG)) return null;
    runs = JSON.parse(name.slice(LOG.length) || '{}') as Record<string, string>;
  } catch {
    // No window, or a damaged log: start afresh.
    if (typeof window === 'undefined') return null;
  }
  const put = () => {
    window.name = LOG + JSON.stringify(runs);
    return true;
  };
  return {
    name: 'window.name',
    ids: () => Object.keys(runs),
    get: (id) => runs[id] ?? null,
    set(id, text) {
      runs[id] = text;
      return put();
    },
    remove(id) {
      if (!(id in runs)) return;
      delete runs[id];
      put();
    },
  };
}

/** Where logs may be, best first. */
export function getLogStores(): LogStore[] {
  return [webStore('localStorage'), webStore('sessionStorage'), nameStore()].filter(
    (store) => store !== null,
  );
}
