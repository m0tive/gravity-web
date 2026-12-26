/** What the page itself can tell: how it was loaded, where it went, and what went wrong. */
import type { RootOptions } from 'react-dom/client';
import { BUILD } from '../build.ts';
import { log, note } from './index.ts';
import { watchTouches } from './touch.ts';
import type { Data } from './core.ts';

interface Router {
  state: {
    location: { pathname: string };
    historyAction: string;
    errors: Record<string, unknown> | null;
  };
  subscribe(fn: (state: Router['state']) => void): unknown;
}

function framed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function pageInfo(): Data {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return {
    build: `${BUILD.commit} ${BUILD.builtAt}`,
    load: entry?.type ?? 'unknown',
    discarded: (document as { wasDiscarded?: boolean }).wasDiscarded ?? 'unknown',
    iframe: framed(),
    screen: `${window.screen.width}x${window.screen.height}`,
    window: `${window.innerWidth}x${window.innerHeight}`,
    dpr: window.devicePixelRatio,
    touch: navigator.maxTouchPoints,
    deviceMemoryGB: (navigator as { deviceMemory?: number }).deviceMemory ?? 'unknown',
    // As the browser says it: its version numbers would pass for addresses, so it is not scrubbed.
    browser: navigator.userAgent,
  };
}

const describe = (error: unknown): Data =>
  error instanceof Error
    ? { error: `${error.name}: ${error.message}`, stack: error.stack }
    : { error: String(error) };

export const noteError = (kind: string, error: unknown) => note(kind, describe(error));

function watchWindow(): void {
  const visibility = () => {
    note('visibility', { state: document.visibilityState });
  };
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', (event) => {
    note('pagehide', { persisted: event.persisted });
    log.end('pagehide');
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) log.end(null);
    note('pageshow', { persisted: event.persisted });
  });
  for (const type of ['freeze', 'resume']) document.addEventListener(type, () => note(type));
  for (const type of ['online', 'offline']) window.addEventListener(type, () => note(type));
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(type, () => note('fullscreen', { on: !!document.fullscreenElement }));
  }
  // These are fired at the canvas and do not bubble: caught on the way down.
  for (const type of ['contextlost', 'contextrestored', 'webglcontextlost']) {
    document.addEventListener(type, () => note(type), true);
  }
  window.addEventListener(
    'error',
    (event) => {
      const target = event.target as { src?: string; href?: string; tagName?: string } | null;
      // A file that did not load says so on itself, not on the window.
      if (target?.tagName) {
        note('load failed', { tag: target.tagName, from: target.src ?? target.href });
      } else if (event.error) noteError('error', event.error);
      else note('error', { error: event.message, at: `${event.lineno}:${event.colno}` });
    },
    true,
  );
  window.addEventListener('unhandledrejection', (event) =>
    noteError('unhandled rejection', event.reason),
  );
}

/** Start logging. Returns what the React root needs to report its errors here too. */
export function installLog(router: Router): RootOptions {
  log.start(pageInfo());
  watchWindow();
  watchTouches();
  // The notice of a reload is for a run that starts on the title screen, or is sent there at once.
  if (!['/', '/online/match'].includes(router.state.location.pathname)) log.forgetInterrupted();
  let path = '';
  let errors: unknown = null;
  const route = (state: Router['state']) => {
    if (state.errors && state.errors !== errors) {
      errors = state.errors;
      Object.values(state.errors).forEach((error) => noteError('route error', error));
    }
    if (state.location.pathname === path) return;
    path = state.location.pathname;
    // The action tells a Back (POP) from a line or a link taken.
    note('route', { path: path.replace(/^\/join\/.+/, '/join/*'), action: state.historyAction });
  };
  route(router.state);
  router.subscribe(route);
  const react = (kind: string) => (error: unknown) => {
    noteError(kind, error);
    console.error(error);
  };
  return { onCaughtError: react('render error'), onUncaughtError: react('uncaught render error') };
}
