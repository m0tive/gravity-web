import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLog, KEPT_RUNS, MAX_CHARS, MAX_ENTRIES } from './core.ts';

let saved: Map<string, string>;
let refuse: 'nothing' | 'writes' | 'everything';
let writes: number;

const storage = {
  get length() {
    return saved.size;
  },
  key: (i: number) => [...saved.keys()][i] ?? null,
  getItem: (key: string) => saved.get(key) ?? null,
  setItem(key: string, value: string) {
    writes++;
    if (refuse !== 'nothing') throw new Error('QuotaExceededError');
    saved.set(key, value);
  },
  removeItem: (key: string) => void saved.delete(key),
};

let time: number;
const waiting: (() => void)[] = [];
/** A run of the page. Making one and never ending it is the page being killed. */
function run(info = { build: 'abc1234' }) {
  time += 60_000;
  const log = createLog({ now: () => time, later: (fn) => void waiting.push(fn) });
  log.start(info);
  return log;
}

beforeEach(() => {
  saved = new Map();
  refuse = 'nothing';
  writes = 0;
  time = 1_000_000;
  waiting.length = 0;
  vi.stubGlobal('localStorage', storage);
  // Newer versions of Node have one of their own.
  vi.stubGlobal('sessionStorage', undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('the ring', () => {
  it('keeps the newest entries within its bounds, and says what it dropped', () => {
    const log = run();
    for (let i = 0; i < MAX_ENTRIES + 50; i++) log.note('n', { i });
    const report = log.report();
    expect(report).toContain(`i=${MAX_ENTRIES + 49}`);
    expect(report).not.toContain(' i=10\n');
    expect(report).toContain('(51 older entries dropped)');
  });

  it('is bounded in size too', () => {
    const log = run();
    for (let i = 0; i < 200; i++) log.note('big', { i, text: 'word '.repeat(150) });
    const [text = ''] = saved.values();
    expect(text.length).toBeLessThan(MAX_CHARS + 1000);
    expect(log.report()).toContain('i=199');
  });

  it('takes an entry with nothing but its name', () => {
    const log = run();
    log.note('freeze');
    expect(log.report()).toMatch(/freeze$/m);
    expect(run().report()).toContain('last entry: +0.0s');
  });

  it('counts a thing repeated instead of filling up with it', () => {
    const log = run();
    log.note('error', { error: 'same' });
    const before = writes;
    for (let i = 0; i < 500; i++) log.note('error', { error: 'same' });
    expect(writes).toBe(before);
    expect(log.report()).toContain('error=same  (x501)');
  });

  it('saves frequent entries in one go, a little later', () => {
    const log = run();
    const before = writes;
    log.noteLater('a', { i: 1 });
    log.noteLater('a', { i: 2 });
    expect(writes).toBe(before);
    expect(waiting).toHaveLength(1);
    waiting[0]!();
    expect(writes).toBe(before + 1);
    expect([...saved.values()][0]).toContain('"i":2');
  });
});

describe('across reloads', () => {
  it('keeps this run and the two before it', () => {
    for (let i = 1; i <= 5; i++) run().note('mark', { run: i });
    expect(saved.size).toBe(KEPT_RUNS);
    const report = run().report();
    expect(report).toContain('run=4');
    expect(report).toContain('run=5');
    expect(report).not.toContain('run=2');
    expect(report.indexOf('run=4')).toBeLessThan(report.indexOf('run=5'));
  });

  it('says that a run that was killed ended without warning, and what it was doing', () => {
    const killed = run();
    killed.note('beat', { tick: 300 });
    killed.note('route', { path: '/online/match' });
    const report = run().report();
    expect(report).toContain('ended: ended without warning; last sign of life');
    expect(report).toContain('last entry: ');
    expect(report).toContain('route  path=/online/match');
    expect(report).toContain('last heartbeat: ');
    expect(report).toMatch(/previous run {2}ended=ended without warning/);
  });

  it('says that a run ended cleanly after pagehide, unless the page came back', () => {
    run().end('pagehide');
    expect(run().report()).toContain('ended: closed cleanly (pagehide)');
    saved.clear();
    const back = run();
    back.end('pagehide');
    back.end(null);
    expect(run().report()).toContain('ended without warning');
  });

  it('is not put off by a damaged log', () => {
    saved.set('gravity-web:log:5-1', 'not json\n{');
    expect(run().report()).toContain('=== Run 1 of 1');
  });
});

describe('storage', () => {
  it.each(['writes', 'everything'] as const)('goes on in memory when %s are refused', (what) => {
    refuse = what;
    if (what === 'everything') vi.stubGlobal('localStorage', undefined);
    const log = run();
    expect(() => log.note('mark', { n: 7 })).not.toThrow();
    expect(log.report()).toContain('n=7');
    expect(log.report()).toContain('Saved NOWHERE');
    expect(log.report()).toContain('Earlier runs found: NONE');
  });

  it('gives up the old runs to save this one when there is no room', () => {
    run().note('mark', { n: 1 });
    const set = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (saved.size > 0 && !saved.has(key)) throw new Error('QuotaExceededError');
      set(key, value);
    });
    const log = run();
    expect(saved.size).toBe(1);
    expect(log.report()).toContain('n=1');
    vi.restoreAllMocks();
  });
});

describe('where it is kept', () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return {
      get length() {
        return kept.size;
      },
      key: (i: number) => [...kept.keys()][i] ?? null,
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    };
  };

  it('uses sessionStorage when localStorage is refused', () => {
    refuse = 'writes';
    vi.stubGlobal('sessionStorage', memory());
    run().note('mark', { n: 1 });
    const report = run().report();
    expect(report).toContain('Saved in: sessionStorage.');
    expect(report).toContain('Earlier runs found: 1 (in sessionStorage)');
    expect(report).toContain('n=1');
  });

  it('uses window.name when both are refused', () => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('window', { name: '' });
    run().note('mark', { n: 2 });
    const report = run().report();
    expect(report).toContain('Saved in: window.name.');
    expect(report).toContain('n=2');
  });

  it("leaves alone a window.name that is not the log's", () => {
    const page = { name: 'viewer-frame' };
    vi.stubGlobal('window', page);
    run().note('mark');
    expect(page.name).toBe('viewer-frame');
  });

  it('says when the build changed between runs, as an update reloads the page', () => {
    run({ build: 'aaa1111' });
    expect(run({ build: 'bbb2222' }).report()).toContain('buildChanged=aaa1111 -> bbb2222');
    expect(run({ build: 'bbb2222' }).report().split('this one')[1]).not.toContain('buildChanged');
  });
});

describe('privacy', () => {
  it('strips codes, addresses and ids from what is noted', () => {
    const log = run();
    log.note('error', {
      error:
        'Could not connect to peer gravity-web-K7TQM from 192.168.1.20 and fe80::1ff:fe23:4567',
      stack:
        'at go (https://x.example/a/b/index-Cx1.js?v=2:12:5)\n at https://x.example/#/join/K7TQM',
      ice: 'candidate:1 1 udp 2122 10.0.0.1 5000 typ host',
      id: 'gravity-web-g-abcd1234abcd1234',
      said: 'room K7TQM is full, see /join/k7tqm and #/join/k7tqm, host ab12-cd.local',
    });
    const report = log.report();
    for (const secret of [/k7tqm/i, /192\.168/, /10\.0\.0/, /fe80/, /abcd1234abcd/, /x\.example/]) {
      expect(report).not.toMatch(secret);
    }
    expect(report).not.toContain('ab12-cd');
    expect(report).toContain('index-Cx1.js:12:5');
  });
});

describe('a run cut short in a game', () => {
  /** A run which did these, then another `later` ms after it. */
  function after(did: (log: ReturnType<typeof run>) => void, later = 0, build = 'abc1234') {
    did(run());
    time += later - 60_000;
    return run({ build }).interrupted();
  }
  const play = (log: ReturnType<typeof run>) => log.note('solo', { phase: 'playing' });

  it('is told of, and whether the build changed with it', () => {
    expect(after(play)).toEqual({ newBuild: false });
    expect(after(play, 0, 'def5678')).toEqual({ newBuild: true });
    expect(after((log) => log.note('match start', { match: 1 }))).not.toBeNull();
    expect(after((log) => log.note('match screen', { screen: 'play' }))).not.toBeNull();
  });

  it('is not undone by what the page does on its way out', () => {
    expect(
      after((log) => {
        play(log);
        log.note('pagehide');
        log.end('pagehide');
        log.note('solo', { phase: 'paused' });
        log.note('solo closed');
      }),
    ).not.toBeNull();
  });

  it('is nothing once the player left, the game was over, or it was long ago', () => {
    for (const last of ['left game', 'left room', 'solo closed', 'match closed']) {
      expect(
        after((log) => {
          play(log);
          log.note(last);
        }),
      ).toBeNull();
    }
    expect(after((log) => log.note('match screen', { screen: 'end' }))).toBeNull();
    expect(after((log) => log.note('solo', { phase: 'won' }))).toBeNull();
    expect(after(play, 120_000)).toBeNull();
  });

  it('is forgotten when a game is started', () => {
    play(run());
    const log = run();
    log.note('solo', { phase: 'briefing' });
    expect(log.interrupted()).not.toBeNull();
    play(log);
    expect(log.interrupted()).toBeNull();
  });
});
