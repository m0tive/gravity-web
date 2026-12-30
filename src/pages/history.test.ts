import { afterEach, describe, expect, it, vi } from 'vitest';
import { leaveTo, trackHistory, type Router } from './history.ts';

/** A router over a list of entries, numbered as the real one numbers them. */
function fake(first: string) {
  const entries = [first];
  let at = 0;
  let listener: (state: Router['state']) => void = () => {};
  let key = 0;
  const router = {
    state: { location: { pathname: first, key: '0' }, historyAction: 'POP' },
    subscribe(fn: typeof listener) {
      listener = fn;
    },
    navigate(to: number | string) {
      if (typeof to === 'number') at += to;
      else entries[at] = to;
      show(typeof to === 'number' ? 'POP' : 'REPLACE');
      return Promise.resolve();
    },
  };
  const show = (historyAction: string) => {
    router.state = { location: { pathname: entries[at]!, key: `${++key}` }, historyAction };
    listener(router.state);
  };
  vi.stubGlobal('window', {
    history: {
      get state() {
        return { idx: at };
      },
    },
  });
  trackHistory(router);
  return {
    push(path: string) {
      entries.length = ++at;
      entries.push(path);
      show('PUSH');
    },
    now: () => ({ at, path: entries[at] }),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('leaving a game', () => {
  it('walks back to where it leads', async () => {
    const page = fake('/');
    page.push('/maps');
    page.push('/play/a');
    await leaveTo('/maps');
    expect(page.now()).toEqual({ at: 1, path: '/maps' });
  });

  it('makes the oldest entry that page where it was never shown', async () => {
    const page = fake('/join/AAAAAA');
    page.push('/online/match');
    const twice = leaveTo('/');
    await Promise.all([twice, leaveTo('/')]);
    expect(page.now()).toEqual({ at: 0, path: '/' });
  });
});
