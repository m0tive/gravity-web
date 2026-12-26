import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

type Fullscreen = typeof import('./fullscreen.ts');

interface Options {
  prefixed?: boolean;
  enabled?: boolean;
  rejects?: boolean;
  standalone?: boolean;
  displayMode?: boolean;
  touch?: boolean;
}

/** A document that goes in and out of full screen as a browser would, and tells of it. */
function fakeBrowser(options: Options = {}) {
  const { prefixed = false, enabled = true, rejects = false } = options;
  const doc = new EventTarget() as EventTarget & Record<string, unknown>;
  const elementKey = prefixed ? 'webkitFullscreenElement' : 'fullscreenElement';
  const eventName = prefixed ? 'webkitfullscreenchange' : 'fullscreenchange';
  const set = (value: unknown) => {
    doc[elementKey] = value;
    doc.dispatchEvent(new Event(eventName));
  };
  const root: Record<string, unknown> = {};
  const move = (value: () => unknown) => () => {
    if (rejects) return Promise.reject(new TypeError('Permissions check failed'));
    set(value());
    // The prefixed calls return nothing.
    return prefixed ? undefined : Promise.resolve();
  };
  const request = vi.fn(move(() => root));
  const exit = vi.fn(move(() => null));
  root[prefixed ? 'webkitRequestFullscreen' : 'requestFullscreen'] = request;
  doc[prefixed ? 'webkitExitFullscreen' : 'exitFullscreen'] = exit;
  doc[prefixed ? 'webkitFullscreenEnabled' : 'fullscreenEnabled'] = enabled;
  doc[elementKey] = null;
  doc.documentElement = root;

  const stored = new Map<string, string>();
  const window = new EventTarget() as EventTarget & Record<string, unknown>;
  window.matchMedia = () => ({ matches: options.displayMode ?? false });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', window);
  vi.stubGlobal('navigator', {
    maxTouchPoints: options.touch ? 5 : 0,
    ...(options.standalone === undefined ? {} : { standalone: options.standalone }),
  });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });

  /** Whether an Escape press gets on to the listeners after ours. */
  const escape = () => {
    const stop = vi.fn();
    const event = new Event('keydown');
    Object.assign(event, { code: 'Escape', stopPropagation: stop });
    window.dispatchEvent(event);
    return stop.mock.calls.length === 0;
  };
  return { request, exit, stored, escape, browserLeaves: () => set(null) };
}

function fakeSession() {
  let phase = 'briefing';
  const listeners = new Set<() => void>();
  const go = (next: string) => {
    phase = next;
    listeners.forEach((listener) => listener());
  };
  return {
    state: () => ({ phase }),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    pause: vi.fn(() => go('paused')),
    go,
  };
}

/** A fresh copy each time: the module remembers what it has seen. */
async function load(options?: Options) {
  const browser = fakeBrowser(options);
  vi.resetModules();
  const fullscreen: Fullscreen = await import('./fullscreen.ts');
  return { ...browser, fullscreen };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([false, true])('full screen (webkit prefix: %s)', (prefixed) => {
  test('enters the whole document, hiding the navigation bar, and leaves', async () => {
    const { fullscreen, request, exit } = await load({ prefixed });
    const told = vi.fn();
    fullscreen.subscribe(told);
    expect(fullscreen.supported()).toBe(true);
    fullscreen.enter();
    expect(fullscreen.isOn()).toBe(true);
    if (!prefixed) expect(request).toHaveBeenCalledWith({ navigationUI: 'hide' });
    fullscreen.enter();
    expect(request).toHaveBeenCalledTimes(1);
    fullscreen.leave();
    expect(fullscreen.isOn()).toBe(false);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledTimes(2);
  });

  test('leaving by the browser pauses the game and keeps the choice', async () => {
    const { fullscreen, browserLeaves, request } = await load({ prefixed });
    const session = fakeSession();
    fullscreen.choose(true);
    fullscreen.leave();
    fullscreen.followSession(session);
    session.go('playing');
    expect(fullscreen.isOn()).toBe(true);
    browserLeaves();
    expect(session.pause).toHaveBeenCalledTimes(1);
    expect(fullscreen.isOn()).toBe(false);
    // Resume goes back in.
    const before = request.mock.calls.length;
    session.go('playing');
    expect(request.mock.calls.length).toBe(before + 1);
    expect(fullscreen.isOn()).toBe(true);
  });
});

test('is unsupported without the API or without permission, and then does nothing', async () => {
  const { fullscreen, request } = await load({ enabled: false });
  expect(fullscreen.supported()).toBe(false);
  expect(fullscreen.offer()).toBe(null);
  fullscreen.enter();
  expect(request).not.toHaveBeenCalled();
});

test('a refused request is quiet', async () => {
  const { fullscreen, request } = await load({ rejects: true });
  fullscreen.enter();
  await vi.runAllTimersAsync();
  expect(request).toHaveBeenCalled();
  expect(fullscreen.isOn()).toBe(false);
});

test('the choice is off at first, is remembered, and is acted on at the next start', async () => {
  const { fullscreen, request, stored } = await load();
  const session = fakeSession();
  fullscreen.followSession(session);
  session.go('playing');
  expect(request).not.toHaveBeenCalled();
  stored.set('gravity-web:fullscreen', 'on');
  session.go('paused');
  session.go('playing');
  expect(fullscreen.isOn()).toBe(true);
  fullscreen.choose(false);
  expect(fullscreen.isOn()).toBe(false);
  expect(stored.get('gravity-web:fullscreen')).toBe('off');
});

test('our own entering and leaving never pause', async () => {
  const { fullscreen } = await load();
  const session = fakeSession();
  fullscreen.followSession(session);
  session.go('playing');
  fullscreen.choose(true);
  fullscreen.choose(false);
  fullscreen.choose(true);
  expect(session.pause).not.toHaveBeenCalled();
});

test('a game that has been left is no longer paused', async () => {
  const { fullscreen, browserLeaves } = await load();
  const session = fakeSession();
  const stop = fullscreen.followSession(session);
  stop();
  fullscreen.enter();
  browserLeaves();
  expect(session.pause).not.toHaveBeenCalled();
});

test('an Escape that comes just after the browser left is swallowed', async () => {
  const { fullscreen, browserLeaves, escape } = await load();
  fullscreen.enter();
  expect(escape()).toBe(true);
  browserLeaves();
  expect(escape()).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(escape()).toBe(true);
});

describe('what the menus offer', () => {
  test('a switch where full screen works', async () => {
    const { fullscreen } = await load({ touch: true, standalone: false });
    expect(fullscreen.offer()).toBe('switch');
  });

  test('the home screen note on an iPhone', async () => {
    const { fullscreen } = await load({ enabled: false, touch: true, standalone: false });
    expect(fullscreen.offer()).toBe('home-screen');
  });

  test('nothing without a touch screen', async () => {
    const { fullscreen } = await load({ enabled: false, standalone: false });
    expect(fullscreen.offer()).toBe(null);
  });

  test.each([
    { standalone: true, touch: true, enabled: false },
    { displayMode: true },
    { displayMode: true, enabled: false, touch: true, standalone: false },
  ])('nothing when opened from the home screen: %o', async (options) => {
    const { fullscreen, request, stored } = await load(options);
    stored.set('gravity-web:fullscreen', 'on');
    expect(fullscreen.offer()).toBe(null);
    fullscreen.enterIfChosen();
    expect(request).not.toHaveBeenCalled();
  });
});
