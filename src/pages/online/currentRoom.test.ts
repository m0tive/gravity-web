import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNet } from '../../net/fake.testing.ts';
import { BUILD } from '../../build.ts';
import { joinRoom } from '../../net/room.ts';
import {
  chooseMap,
  createRoom,
  getMatch,
  getRoom,
  hold,
  leaveRoom,
  lobbyPath,
  roomIs,
  subscribe,
} from './currentRoom.ts';

const HOST = { kind: 'host', capacity: 2 } as const;

/** Releasing waits a moment: here, until `run` is called. */
function moment() {
  const due: (() => void)[] = [];
  return {
    later: (fn: () => void) => void due.push(fn),
    run: () => due.splice(0).forEach((fn) => fn()),
  };
}

function createGuest(net: FakeNet, code: string) {
  const guest = joinRoom({ code, build: BUILD.commit }, net.deps());
  net.clock.advance(600);
  return guest;
}

afterEach(leaveRoom);

describe('the current room', () => {
  it('makes one, tells subscribers, and leaves it', () => {
    const net = new FakeNet();
    const changed = vi.fn();
    const off = subscribe(changed);
    const room = createRoom(HOST, net.deps());
    net.clock.advance(200);
    expect(getRoom()).toBe(room);
    expect(room.state().phase).toBe('lobby');
    expect(changed).toHaveBeenCalled();
    expect(roomIs(HOST)).toBe(true);
    expect(roomIs({ kind: 'host', capacity: 4 })).toBe(false);
    expect(lobbyPath(HOST)).toBe('/online/host/2');
    leaveRoom();
    expect(getRoom()).toBeNull();
    expect(room.state().phase).toBe('closed');
    expect(roomIs(HOST)).toBe(false);
    off();
  });

  it('never has two at once', () => {
    const net = new FakeNet();
    const first = createRoom(HOST, net.deps());
    const second = createRoom({ kind: 'join', code: 'K7TQM' }, net.deps());
    expect(first.state().phase).toBe('closed');
    expect(getRoom()).toBe(second);
    expect(roomIs({ kind: 'join', code: 'K7TQM' })).toBe(true);
    // The first one's place at the broker is given up once its goodbyes have left.
    net.clock.advance(1000);
    expect(net.ids().filter((id) => !id.includes('-g-'))).toEqual([]);
  });

  it('records the match and keeps it through the change of page', () => {
    const net = new FakeNet();
    const room = createRoom(HOST, net.deps());
    net.clock.advance(200);
    const code = room.state().code;
    const guest = createGuest(net, code);
    guest.setReady(true);
    net.clock.advance(200);
    room.start();
    expect(getMatch()).toMatchObject({ levelId: 'the-bowl-duel', seats: [0, 1] });
    guest.leave();
  });

  it('stays while a page holds it, and is left when none does', () => {
    const net = new FakeNet();
    const { later, run } = moment();
    const room = createRoom(HOST, net.deps());
    // Mounted twice, as StrictMode does; then the lobby hands over to the match.
    hold(later)();
    const lobby = hold(later);
    run();
    const match = hold(later);
    lobby();
    run();
    expect(getRoom()).toBe(room);
    match();
    match();
    run();
    expect(getRoom()).toBeNull();
    net.clock.advance(1000);
    expect(net.ids()).toEqual([]);
  });
});

describe('the map', () => {
  afterEach(() => void vi.unstubAllGlobals());

  function storage(saved: Record<string, string> = {}) {
    const items = new Map(Object.entries(saved));
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    });
  }

  const opened = () => createRoom(HOST, new FakeNet().deps()).state().levelId;

  it('is remembered for the next room', () => {
    storage();
    expect(opened()).toBe('the-bowl-duel');
    chooseMap('dust-up');
    leaveRoom();
    expect(opened()).toBe('dust-up');
  });

  it('is checked against the maps there are', () => {
    storage({ 'gravity-web:online-map': 'gone-map' });
    expect(opened()).toBe('the-bowl-duel');
    chooseMap('the-bowl');
    leaveRoom();
    expect(opened()).toBe('the-bowl-duel');
  });
});
