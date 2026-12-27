/** What a match costs once its end screen is up, and while a bot game starts. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FakeNet } from '../../net/fake.testing.ts';
import { hostRoom, joinRoom, type Match, type Room } from '../../net/room.ts';
import { DUEL_KILLS } from '../config.ts';
import { findArena } from '../levels/arenas.ts';
import { compileLevel } from '../levels/index.ts';
import { fighter } from '../netplay/rig.testing.ts';
import { digCircle } from '../sim/terrain.ts';
import { createMatch, type OnlineMatch } from './match.ts';

const seen = vi.hoisted(() => ({
  compiled: 0,
  draws: [] as number[],
  paused: [] as boolean[],
  awake: 0,
}));

vi.mock('../levels/index.ts', async (original) => {
  const real = await original<typeof import('../levels/index.ts')>();
  return {
    ...real,
    compileLevel: (...args: Parameters<typeof real.compileLevel>) => {
      seen.compiled++;
      return real.compileLevel(...args);
    },
  };
});
vi.mock('../render/index.ts', () => ({
  createRenderer: () => {
    const phone = seen.draws.push(0) - 1;
    return {
      draw: () => seen.draws[phone]!++,
      onEvents() {},
      resize() {},
      dispose() {},
    };
  },
}));
vi.mock('../shared.ts', () => ({
  createControls: () => ({ read: () => undefined, enableTouch() {}, dispose() {} }),
  watchSize: () => () => {},
}));
vi.mock('./wake.ts', () => ({
  keepAwake: () => {
    let held = true;
    seen.awake++;
    return () => {
      if (held) seen.awake--;
      held = false;
    };
  },
}));
vi.mock('../audio/index.ts', () => ({
  createSound: () => {
    const phone = seen.paused.push(false) - 1;
    return {
      unlock() {},
      onStep() {},
      hush() {},
      setMuted() {},
      muted: false,
      setPaused: (p: boolean) => (seen.paused[phone] = p),
      dispose() {},
    };
  },
}));

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
let net: FakeNet;
let rooms: Room[];
let matches: OnlineMatch[];
let detach: (() => void)[];
/** Animation frames asked for, and times each match ran. */
let animated = 0;
let ran: number[];

beforeEach(() => {
  vi.useFakeTimers();
  net = new FakeNet();
  Object.assign(seen, { compiled: 0, draws: [], paused: [], awake: 0 });
  page.visibilityState = 'visible';
  animated = 0;
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', page);
  vi.stubGlobal('requestAnimationFrame', (next: (time: number) => void) => {
    animated++;
    return setTimeout(() => next(performance.now()), 16);
  });
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.spyOn(performance, 'now').mockImplementation(() => net.clock.now());
});

afterEach(() => {
  detach.forEach((off) => off());
  matches.forEach((m) => m.dispose());
  rooms.forEach((r) => r.leave());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function run(ms: number, done: () => boolean = () => false): void {
  for (let t = 0; t < ms && !done(); t += 4) {
    net.clock.advance(4);
    vi.advanceTimersByTime(4);
  }
}

const ended = (m: OnlineMatch) => m.state().screen.kind === 'end';

/** Two phones with a page each, in a match. */
function playing() {
  const host = hostRoom({ capacity: 2, levelId: 'the-bowl-duel', build: 'x' }, net.deps());
  run(1000);
  const guest = joinRoom({ code: host.state().code, build: 'x' }, net.deps());
  rooms = [host, guest];
  run(2000);
  guest.setReady(true);
  run(500);
  const started: Match[] = [];
  host.onStart((m) => started.push(m));
  host.start();
  run(500);
  matches = rooms.map((room) => createMatch(room, started[0]!));
  ran = [0, 0];
  matches.forEach((m, i) => m.onElapsed(() => ran[i]!++));
  detach = matches.map((m) => m.attach({} as HTMLCanvasElement).detach);
  const [a, b] = matches as [OnlineMatch, OnlineMatch];
  return { a, b, guest, host, started };
}

/** To the moment both show their end screens. */
function finished() {
  const made = playing();
  for (const m of matches) {
    m.world.scores.fill(DUEL_KILLS - 1);
    const thumbs = fighter(3 + m.seat);
    m.drive((world) => thumbs(world, m.seat));
  }
  run(120_000, () => ended(made.a) && ended(made.b));
  expect([ended(made.a), ended(made.b)]).toEqual([true, true]);
  return made;
}

test('behind an end screen nothing is drawn, and soon little is run', () => {
  finished();
  run(100);
  const drawn = [...seen.draws];
  // As in play at first: the last sounds are still to come.
  expect(seen.paused).toEqual([false, false]);
  run(2000);
  expect(seen.paused).toEqual([true, true]);
  const [frames, before] = [animated, [...ran]];
  run(4000);
  expect(animated).toBe(frames);
  for (const i of [0, 1]) {
    expect(ran[i]! - before[i]!).toBeGreaterThanOrEqual(12);
    expect(ran[i]! - before[i]!).toBeLessThanOrEqual(16);
  }
  expect(seen.draws).toEqual(drawn);
  page.visibilityState = 'hidden';
  const hidden = [...ran];
  run(2000);
  expect(ran).toEqual(hidden);
});

test('the screen may go dark a minute into an end screen, and not in play', () => {
  const { a, b } = playing();
  run(70_000, () => ended(a) || ended(b));
  expect(seen.awake).toBe(2);
  detach.forEach((off) => off());
  matches.forEach((m) => m.dispose());
  const end = finished();
  expect(seen.awake).toBe(2);
  run(58_000);
  expect(seen.awake).toBe(2);
  run(3000);
  expect(seen.awake).toBe(0);
  expect(end.a.state().screen.kind).toBe('end');
});

test('from a rested end screen another game starts at once', () => {
  const { a, b, started } = finished();
  run(10_000);
  a.playAgain();
  run(100);
  expect(b.state().wished).toBe('theirs');
  b.playAgain();
  run(500);
  expect(started.map((m) => m.matchId)).toEqual([1, 2]);
});

test('the other leaving a rested end screen is told at once', () => {
  const { a, guest } = finished();
  run(10_000);
  detach.pop()!();
  matches.pop()!.dispose();
  guest.leave();
  run(100);
  expect(a.state().together).toBe(false);
});

test('a page that is taken away runs nothing more', () => {
  finished();
  run(3000);
  detach.forEach((off) => off());
  const before = [...ran];
  run(5000);
  expect(ran).toEqual(before);
});

test('two matches on one map are compiled once, and dig their own ground', () => {
  const { a, b } = playing();
  expect(seen.compiled).toBeLessThanOrEqual(1);
  const whole = compileLevel(findArena('the-bowl-duel')!).terrain.cells;
  expect(a.world.level.terrain.cells).toEqual(whole);
  const { terrain } = a.world.level;
  for (let y = 0; y < terrain.height; y += 8) {
    for (let x = 0; x < terrain.width; x += 8) digCircle(terrain, x, y, 6);
  }
  expect(a.world.level.terrain.cells).not.toEqual(whole);
  expect(b.world.level.terrain.cells).toEqual(whole);
  detach.forEach((off) => off());
  matches.forEach((m) => m.dispose());
  expect(playing().a.world.level.terrain.cells).toEqual(whole);
});
