import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FakeNet } from '../../net/fake.testing.ts';
import { hostRoom, joinRoom, type Match, type Room, type RoomDeps } from '../../net/room.ts';
import { DUEL_KILLS } from '../config.ts';
import { fighter } from '../netplay/rig.testing.ts';
import { AWAY_MS, createMatch, type OnlineMatch } from './match.ts';

/** A window or a document: only its events, which are counted. */
class Page extends EventTarget {
  visibilityState = 'visible';
  listening = 0;
  override addEventListener(...args: Parameters<EventTarget['addEventListener']>): void {
    this.listening++;
    super.addEventListener(...args);
  }
  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>): void {
    this.listening--;
    super.removeEventListener(...args);
  }
}

let page: Page;
let doc: Page;
let net: FakeNet;
let rooms: Room[];
let matches: OnlineMatch[];
/** Listeners each match still has on its room. */
let onRoom: number[];

beforeEach(() => {
  vi.useFakeTimers();
  page = new Page();
  doc = new Page();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', doc);
  net = new FakeNet();
  rooms = [];
  matches = [];
  onRoom = [];
});

afterEach(() => {
  matches.forEach((m) => m.dispose());
  rooms.forEach((r) => r.leave());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Counts what is subscribed to on the room, in place: its methods are its own. */
function counted(room: Room, i: number): Room {
  for (const name of ['subscribe', 'onPacket', 'onApp', 'onGone'] as const) {
    const on = (room[name] as (fn: unknown) => () => void).bind(room);
    Object.assign(room, {
      [name]: (fn: unknown) => {
        onRoom[i] = (onRoom[i] ?? 0) + 1;
        const off = on(fn);
        return () => {
          onRoom[i]!--;
          off();
        };
      },
    });
  }
  return room;
}

/** Two phones in a match. The host's page is the one whose events reach `page`. */
function playing(delay = 20) {
  net.delay = delay;
  const quiet: RoomDeps = net.deps();
  // The real listener, so that hiding the page closes the room as it does in a browser.
  const real: RoomDeps = { ...quiet, onPageHide: undefined };
  const host = hostRoom({ capacity: 2, levelId: 'the-bowl-duel', build: 'x' }, real);
  net.clock.advance(1000);
  const guest = joinRoom({ code: host.state().code, build: 'x' }, quiet);
  rooms.push(host, guest);
  net.clock.advance(2000);
  guest.setReady(true);
  net.clock.advance(500);
  const started: Match[] = [];
  host.onStart((m) => started.push(m));
  host.start();
  net.clock.advance(500);
  matches = [host, guest].map((room, i) => createMatch(counted(room, i), started[0]!));
  const [a, b] = matches as [OnlineMatch, OnlineMatch];
  return { host, guest, a, b, started };
}

/** Both phones, frame by frame, until `done`. */
function run(ms: number, done: () => boolean = () => false): void {
  for (let t = 0; t < ms && !done(); t += 1000 / 60) {
    net.clock.advance(1000 / 60);
    vi.advanceTimersByTime(1000 / 60);
    matches.forEach((m) => m.frame(1 / 60));
  }
}

function fight(...phones: OnlineMatch[]): void {
  for (const m of phones) {
    const thumbs = fighter(3 + m.seat);
    m.drive((world) => thumbs(world, m.seat));
  }
}

const ended = (m: OnlineMatch) => m.state().screen.kind === 'end';
const ending = (m: OnlineMatch) => {
  const { screen } = m.state();
  return screen.kind === 'end' ? screen.ending : screen.kind;
};

/** What is shown is the certain score: never ahead of the world, and in the end the result. */
function scoresHold(a: OnlineMatch, b: OnlineMatch): void {
  for (const m of [a, b]) {
    const { mine, theirs } = m.state();
    expect([mine, theirs]).toEqual([
      m.net.status().score[m.team],
      m.net.status().score[1 - m.team],
    ]);
    expect(mine).toBeLessThanOrEqual(m.world.scores[m.team]!);
    expect(theirs).toBeLessThanOrEqual(m.world.scores[1 - m.team]!);
  }
}

test.each([false, true])('the score through a whole match, with a repair: %s', (repair) => {
  const { a, b } = playing(100);
  fight(a, b);
  let spoilt = !repair;
  for (let i = 0; i < 1200 && !(ended(a) && ended(b)); i++) {
    run(100);
    scoresHold(a, b);
    const ship = b.world.ships.find((s) => s.alive && !s.landed);
    if (!spoilt && i > 40 && ship) {
      ship.vx += 25;
      spoilt = true;
    }
  }
  expect(b.net.stats().repairs).toBe(repair ? 1 : 0);
  const result = a.net.status().result!;
  expect(result).not.toBeNull();
  expect([a.state().mine, a.state().theirs]).toEqual(result.scores);
  expect([b.state().theirs, b.state().mine]).toEqual(result.scores);
});

test.each(['timer fired', 'page frozen and woken later'])('away: %s', (how) => {
  const { a, host } = playing();
  run(5000);
  const show = (state: string) => {
    doc.visibilityState = state;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  // A short look elsewhere is nothing.
  show('hidden');
  vi.advanceTimersByTime(AWAY_MS - 1000);
  show('visible');
  vi.advanceTimersByTime(AWAY_MS);
  expect(host.state().phase).toBe('playing');
  show('hidden');
  if (how === 'timer fired') vi.advanceTimersByTime(AWAY_MS);
  else {
    vi.setSystemTime(Date.now() + AWAY_MS);
    show('visible');
  }
  expect(ending(a)).toBe('away');
  expect(host.state().phase).toBe('closed');
});

test('the room closed by our own page hiding shows that we were away', () => {
  const { a, host } = playing();
  // The other phone has a page of its own, which stays.
  matches.pop()!.dispose();
  run(5000);
  page.dispatchEvent(new Event('pagehide'));
  expect(host.state().phase).toBe('closed');
  expect(ending(a)).toBe('away');
  run(3000);
  expect(ending(a)).toBe('away');
});

test.each(['before the start', 'in the middle'])('the other leaves %s', (when) => {
  const { a, guest } = playing();
  if (when === 'in the middle') run(5000);
  guest.leave();
  matches.pop()!.dispose();
  run(1000);
  expect(ending(a)).toBe('left');
  expect(a.state().together).toBe(false);
});

function finished() {
  const made = playing();
  // One point from the end, on both alike, to be quick about it.
  for (const m of matches) m.world.scores.fill(DUEL_KILLS - 1);
  fight(made.a, made.b);
  run(120_000, () => ended(made.a) && ended(made.b));
  expect(['win', 'lose', 'draw']).toContain(ending(made.a));
  return made;
}

test('the other leaving, or our page hiding, after the end keeps the result', () => {
  for (const how of ['leaves', 'pagehide']) {
    const { a, guest } = finished();
    const was = ending(a);
    if (how === 'leaves') guest.leave();
    else page.dispatchEvent(new Event('pagehide'));
    run(1000);
    expect(ending(a)).toBe(was);
    expect(a.state().together).toBe(false);
    matches.splice(0).forEach((m) => m.dispose());
  }
});

test('both wanting another game get one', () => {
  const { a, b, host, started } = finished();
  a.playAgain();
  run(500);
  expect(b.state().wished).toBe('theirs');
  b.playAgain();
  run(2000);
  expect([a.rematching(), b.rematching()]).toEqual([true, true]);
  expect(started.map((m) => m.matchId)).toEqual([1, 2]);
  expect(host.state().phase).toBe('playing');
});

test('dispose lets go of everything', () => {
  const { a, b, host } = playing();
  run(1000);
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  let told = 0;
  a.subscribe(() => told++);
  a.dispose();
  b.dispose();
  expect(onRoom).toEqual([0, 0]);
  expect(doc.listening).toBe(0);
  // What is left on the window is the room's own.
  expect(page.listening).toBe(1);
  vi.advanceTimersByTime(AWAY_MS * 2);
  expect(host.state().phase).toBe('playing');
  expect(told).toBe(0);
});
