import { describe, expect, it } from 'vitest';
import { FakeNet } from './fake.testing.ts';
import {
  guest,
  host,
  links,
  listen,
  party,
  startMatch,
  type Player,
} from './room.helpers.testing.ts';
import { hostRoom, joinRoom } from './room.ts';

/** For a bare dialer on the fake network. */
const NOBODY = {
  ready() {},
  incoming() {},
  idTaken() {},
  noPeer() {},
  failed() {},
  broker() {},
};

/** Everybody sends a packet and a message to everybody, and one of each to the next seat. */
function exchange(net: FakeNet, players: Player[]): void {
  for (const p of players) p.packets.length = p.apps.length = 0;
  for (const p of players) {
    const seat = p.room.state().seat!;
    p.room.send('all', Uint8Array.of(seat));
    p.room.sendApp('all', { from: seat });
  }
  net.clock.advance(300);
}

function expectAllHeard(players: Player[]): void {
  const seats = players.map((p) => p.room.state().seat!);
  for (const p of players) {
    const others = seats.filter((s) => s !== p.room.state().seat).sort();
    expect(p.packets.map(([from, byte]) => (from === byte ? from : -1)).sort()).toEqual(others);
    expect(p.apps.map(([from]) => from).sort()).toEqual(others);
    for (const [from, message] of p.apps) expect(message).toEqual({ from });
  }
}

describe.each([2, 4] as const)('a room for %i', (capacity) => {
  it('fills, links everybody, starts, plays and takes a rematch', () => {
    const { net, players } = party(capacity);
    const [first] = players;
    for (const [seat, p] of players.entries()) {
      expect(p.room.state()).toMatchObject({ phase: 'lobby', seat, capacity, levelId: 'bowl' });
      expect(links(p).filter((l) => l === 'direct')).toHaveLength(capacity - 1);
    }
    expect(first!.room.state().canStart).toBe(false);
    startMatch(net, players);
    const match = first!.matches[0]!;
    expect(match.seats).toEqual([0, 1, 2, 3].slice(0, capacity));
    for (const p of players) expect(p.matches).toEqual([match]);
    exchange(net, players);
    expectAllHeard(players);
    net.clock.advance(1000);
    for (const p of players) {
      for (const s of p.room.state().seats) if (!s.you) expect(s.rtt).toBeGreaterThanOrEqual(40);
    }

    first!.room.backToLobby();
    net.clock.advance(300);
    for (const p of players) {
      expect(p.room.state().phase).toBe('lobby');
      expect(p.room.state().seats.some((s) => s.ready)).toBe(false);
    }
    startMatch(net, players);
    expect(players.at(-1)!.matches[1]!.matchId).toBe(match.matchId + 1);
  });

  it('gets packets through loss, jitter and reordering', () => {
    const net = new FakeNet();
    net.jitter = 60;
    net.loss = 0.2;
    const { players } = party(capacity, net);
    startMatch(net, players);
    for (let i = 0; i < 100; i++) {
      players[0]!.room.send(1, Uint8Array.of(i));
      net.clock.advance(16);
    }
    net.clock.advance(200);
    const got = players[1]!.packets.map(([, n]) => n);
    expect(got.length).toBeGreaterThan(60);
    expect(got.length).toBeLessThan(95);
    expect(got).not.toEqual([...got].sort((a, b) => a - b));
  });
});

describe('getting in', () => {
  it('turns away a full room, a started match and another build', () => {
    const { net, players } = party(2);
    const code = players[0]!.room.state().code;
    expect(guest(net, code).room.state()).toMatchObject({ phase: 'closed', problem: 'full' });
    startMatch(net, players);
    expect(guest(net, code).room.state()).toMatchObject({ phase: 'closed', problem: 'started' });
    const other = host(net, 2);
    const old = guest(net, other.room.state().code, 'fffffff');
    expect(old.room.state()).toMatchObject({ phase: 'closed', problem: 'version' });
    expect(other.room.state().seats).toHaveLength(1);
  });

  it('seats guests who arrive at once, and refuses the one too many', () => {
    const net = new FakeNet();
    const first = host(net, 4);
    const code = first.room.state().code;
    const guests = [1, 2, 3, 4].map(() => joinRoom({ code, build: 'abc1234' }, net.deps()));
    net.clock.advance(2000);
    const states = guests.map((g) => g.state());
    expect(states.map((s) => s.seat).sort()).toEqual([1, 2, 3, null]);
    expect(states.filter((s) => s.problem === 'full')).toHaveLength(1);
    for (const s of states.filter((s) => s.problem === null)) {
      expect(s.seats.map((seat) => seat.link).sort()).toEqual([
        'direct',
        'direct',
        'direct',
        'self',
      ]);
    }
  });

  it('accepts a pasted link, and says when a code leads nowhere', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    const code = first.room.state().code;
    const pasted = guest(net, `https://example.org/game/#/join/${code.toLowerCase()}`);
    expect(pasted.room.state()).toMatchObject({ phase: 'lobby', code });
    const lost = guest(net, 'BBBBB');
    net.clock.advance(15_000);
    expect(lost.room.state().phase).not.toBe('closed');
    net.clock.advance(8000);
    expect(lost.room.state()).toMatchObject({ phase: 'closed', problem: 'no-such-room' });
    expect(guest(net, 'nonsense').room.state().problem).toBe('no-such-room');
    expect(lost.gone).toEqual([]);
  });

  it('keeps looking for a host whose page is still asleep', () => {
    const net = new FakeNet();
    const early = guest(net, 'BBBBB');
    net.clock.advance(12_000);
    const zeros = (bytes: Uint8Array<ArrayBuffer>) => void bytes.fill(0);
    const late = hostRoom(
      { capacity: 2, levelId: 'bowl', build: 'abc1234' },
      { ...net.deps(), random: zeros },
    );
    net.clock.advance(4000);
    expect(late.state().code).toBe('BBBBB');
    expect(early.room.state().phase).toBe('lobby');
  });

  it('gives up after two tries of 15 s', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    net.noPath(first.id);
    const refused = guest(net, first.room.state().code);
    net.clock.advance(20_000);
    expect(refused.room.state().phase).not.toBe('closed');
    net.clock.advance(12_000);
    expect(refused.room.state()).toMatchObject({ phase: 'closed', problem: 'cannot-connect' });
    expect(first.room.state().seats).toHaveLength(1);
  });

  it('tells a host that never answered from one that cannot be reached', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    net.refuseAll(first.id);
    const refused = guest(net, first.room.state().code);
    net.clock.advance(32_000);
    expect(refused.room.state()).toMatchObject({ phase: 'closed', problem: 'no-answer' });
    expect(first.room.state().joinFailed).toBe(false);
  });

  it.each([11_000, 13_000, 14_500])('waits for a link that takes %i ms to open', (ms) => {
    const net = new FakeNet();
    const first = host(net, 2);
    net.openMs = ms;
    const slow = guest(net, first.room.state().code);
    net.clock.advance(ms);
    expect(slow.room.state().phase).toBe('lobby');
    expect(first.room.state()).toMatchObject({ joinFailed: false });
    expect(first.room.state().seats).toHaveLength(2);
  });

  it('tells the host of a join that failed, until somebody gets in', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    const code = first.room.state().code;
    net.noPath(first.id);
    const failing = guest(net, code);
    net.clock.advance(18_000);
    expect(first.room.state().joinFailed).toBe(false);
    net.clock.advance(2000);
    expect(first.room.state()).toMatchObject({ phase: 'lobby', joinFailed: true });
    failing.room.leave();
    // The next try is not blocked.
    const other = host(net, 2);
    net.clock.advance(100);
    expect(guest(net, other.room.state().code).room.state().phase).toBe('lobby');
  });

  it('clears it, and a try given up afterwards does not bring it back', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    const stranger = () => net.transport.open(`s${net.chance()}`, NOBODY).dial(first.id);
    net.openMs = 60_000;
    stranger();
    net.clock.advance(21_000);
    expect(first.room.state().joinFailed).toBe(true);
    stranger();
    net.clock.advance(1000);
    net.openMs = null;
    guest(net, first.room.state().code);
    expect(first.room.state().joinFailed).toBe(false);
    net.clock.advance(30_000);
    expect(first.room.state().joinFailed).toBe(false);
  });

  it('closes newcomers that never open or never say hello, and holds no more than eight', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    const down: number[] = [];
    const dial = (i: number) => {
      const node = net.transport.open(`s${i}`, NOBODY);
      const link = node.dial(first.id);
      link.listen({ open() {}, text() {}, packet() {}, down: () => down.push(i) });
    };
    dial(0);
    net.clock.advance(200);
    net.openMs = 60_000;
    for (let i = 1; i < 10; i++) dial(i);
    net.clock.advance(200);
    // One that opened, seven that wait: no room for two more.
    expect(down).toEqual([8, 9]);
    net.clock.advance(10_000);
    expect(down).toEqual([8, 9, 0]);
    net.clock.advance(10_000);
    expect(down).toHaveLength(10);
  });

  it('says when the matchmaking service is away', () => {
    const net = new FakeNet();
    net.brokerDown = true;
    const first = host(net, 2);
    const second = guest(net, 'BBBBB');
    net.clock.advance(40_000);
    expect(first.room.state()).toMatchObject({ phase: 'closed', problem: 'broker' });
    expect(second.room.state()).toMatchObject({ phase: 'closed', problem: 'broker' });
  });

  it('tells the host while the service is away, and plays on', () => {
    const { net, players } = party(2);
    net.broker(false);
    expect(players[0]!.room.state()).toMatchObject({ phase: 'lobby', problem: 'broker' });
    expect(players[1]!.room.state().problem).toBeNull();
    startMatch(net, players);
    exchange(net, players);
    expectAllHeard(players);
    net.broker(true);
    expect(players[0]!.room.state().problem).toBeNull();
  });

  it('picks another code when one is taken', () => {
    const net = new FakeNet();
    net.takenIds = 2;
    const first = host(net, 2);
    net.clock.advance(500);
    expect(first.room.state().phase).toBe('lobby');
    expect(net.ids()).toEqual([`gravity-web-${first.room.state().code}`]);
  });
});

describe('seats', () => {
  it('can be changed in the lobby; the first to ask wins', () => {
    const net = new FakeNet();
    const first = host(net, 4);
    const second = guest(net, first.room.state().code);
    const third = guest(net, first.room.state().code);
    second.room.setReady(true);
    net.clock.advance(200);
    second.room.moveTo(3);
    third.room.moveTo(3);
    net.clock.advance(200);
    expect(second.room.state().seat).toBe(3);
    expect(third.room.state().seat).toBe(2);
    expect(first.room.state().seats.map((s) => [s.seat, s.ready])).toEqual([
      [0, false],
      [2, false],
      [3, false],
    ]);
    // Three players cannot start; seats 0 and 2 are one team.
    third.room.setReady(true);
    second.room.setReady(true);
    net.clock.advance(200);
    expect(first.room.state().canStart).toBe(false);
    second.room.leave();
    net.clock.advance(500);
    expect(first.room.state().canStart).toBe(false);
    third.room.moveTo(1);
    net.clock.advance(200);
    third.room.setReady(true);
    net.clock.advance(200);
    first.room.start();
    net.clock.advance(200);
    expect(third.matches[0]!.seats).toEqual([0, 1]);
  });

  it('keeps the same snapshot until something changes', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    const snapshot = first.room.state();
    net.clock.advance(2000);
    expect(first.room.state()).toBe(snapshot);
  });
});

describe('a pair that cannot connect', () => {
  it('goes by way of the host, packets and messages alike', () => {
    const net = new FakeNet();
    net.refuseGuestPairs();
    const { players } = party(4, net);
    net.clock.advance(1000);
    // Waiting for the pairs; a message sent now is kept.
    players[1]!.room.sendApp(2, 'early');
    players[1]!.room.setReady(true);
    net.clock.advance(100);
    expect(players[0]!.room.state().canStart).toBe(false);
    net.clock.advance(5000);
    expect(players[2]!.apps).toEqual([[1, 'early']]);
    expect(links(players[0]!)).toEqual(['self', 'direct', 'direct', 'direct']);
    expect(links(players[1]!)).toEqual(['direct', 'self', 'relayed', 'relayed']);
    startMatch(net, players);
    exchange(net, players);
    expectAllHeard(players);
    net.clock.advance(1000);
    expect(players[1]!.room.state().seats[2]!.rtt).toBeGreaterThanOrEqual(80);
    expect(players.flatMap((p) => p.gone)).toEqual([]);
  });

  it('falls back to the host when a direct link fails or goes quiet', () => {
    for (const how of ['fail', 'cut'] as const) {
      const { net, players } = party(4);
      startMatch(net, players);
      net[how](players[1]!.id, players[2]!.id);
      net.clock.advance(4000);
      expect(links(players[1]!)).toEqual(['direct', 'self', 'relayed', 'direct']);
      expect(links(players[2]!)).toEqual(['direct', 'relayed', 'self', 'direct']);
      exchange(net, players);
      expectAllHeard(players);
      expect(players.flatMap((p) => p.gone)).toEqual([]);
    }
  });
});

describe('losing a player', () => {
  it.each([
    ['closes the page', (_: FakeNet, p: Player) => p.room.leave(), 500],
    ['vanishes', (net: FakeNet, p: Player) => net.vanish(p.id), 7000],
  ])('reports a guest who %s once, to everybody', (_, lose, wait) => {
    const { net, players } = party(4);
    startMatch(net, players);
    lose(net, players[2]!);
    net.clock.advance(wait);
    net.clock.advance(5000);
    for (const p of [players[0]!, players[1]!, players[3]!]) {
      expect(p.gone).toEqual([2]);
      expect(p.room.state().seats[2]!.link).toBe('gone');
      expect(p.room.state()).toMatchObject({ phase: 'playing', problem: null });
    }
    players[0]!.room.backToLobby();
    net.clock.advance(300);
    expect(players[1]!.room.state().seats.map((s) => s.seat)).toEqual([0, 1, 3]);
  });

  it('frees the seat of a guest who leaves the lobby', () => {
    const { net, players } = party(2);
    players[1]!.room.leave();
    net.clock.advance(500);
    expect(players[0]!.gone).toEqual([1]);
    expect(guest(net, players[0]!.room.state().code).room.state().seat).toBe(1);
  });

  it.each([true, false])('lets guests play on without the host (saying bye: %s)', (bye) => {
    const { net, players } = party(4);
    startMatch(net, players);
    if (bye) players[0]!.room.leave();
    else net.vanish(players[0]!.id);
    net.clock.advance(12_000);
    for (const p of players.slice(1)) {
      expect(p.gone).toEqual([0]);
      expect(p.room.state()).toMatchObject({ phase: 'playing', problem: 'lost' });
    }
    exchange(net, players.slice(1));
    expectAllHeard(players.slice(1));
  });

  it('drops relayed players along with the host', () => {
    const net = new FakeNet();
    net.refuseGuestPairs();
    const { players } = party(4, net);
    net.clock.advance(5000);
    startMatch(net, players);
    net.vanish(players[0]!.id);
    net.clock.advance(12_000);
    expect(players[1]!.gone).toEqual([0, 2, 3]);
  });

  it('closes a guest whose host leaves the lobby', () => {
    const { net, players } = party(2);
    players[0]!.room.leave();
    net.clock.advance(500);
    expect(players[1]!.room.state()).toMatchObject({ phase: 'closed', problem: 'lost' });
    expect(players[0]!.room.state()).toMatchObject({ phase: 'closed', problem: null });
    expect(net.ids()).toEqual([]);
  });

  it('leaves when the page is hidden', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    let hide = () => {};
    const second = joinRoom(
      { code: first.room.state().code, build: 'abc1234' },
      {
        ...net.deps(),
        onPageHide: (fn) => {
          hide = fn;
          return () => {};
        },
      },
    );
    net.clock.advance(1000);
    hide();
    net.clock.advance(500);
    expect(second.state().phase).toBe('closed');
    expect(first.gone).toEqual([1]);
  });
});

describe('choosing the level', () => {
  const level = (p: Player) => p.room.state().levelId;

  it('tells everyone at once, keeps them ready, and starts on it', () => {
    const { net, players } = party(2);
    const [first, second] = players;
    second!.room.setReady(true);
    net.clock.advance(200);
    first!.room.setLevel('dust');
    net.clock.advance(200);
    expect(players.map(level)).toEqual(['dust', 'dust']);
    expect(first!.room.state().canStart).toBe(true);
    first!.room.start();
    net.clock.advance(200);
    expect(second!.matches[0]?.levelId).toBe('dust');
  });

  it('gives a late joiner the current one', () => {
    const net = new FakeNet();
    const first = host(net, 2);
    first.room.setLevel('dust');
    expect(level(first)).toBe('dust');
    expect(level(guest(net, first.room.state().code))).toBe('dust');
  });

  it('can be changed between matches, not during one', () => {
    const { net, players } = party(2);
    const [first] = players;
    startMatch(net, players);
    first!.room.setLevel('dust');
    net.clock.advance(200);
    expect(players.map(level)).toEqual(['bowl', 'bowl']);
    first!.room.backToLobby();
    net.clock.advance(200);
    first!.room.setLevel('dust');
    net.clock.advance(200);
    expect(players.map(level)).toEqual(['dust', 'dust']);
    startMatch(net, players);
    expect(players[1]!.matches[1]?.levelId).toBe('dust');
  });

  it("is the host's alone", () => {
    const { net, players } = party(2);
    players[1]!.room.setLevel('dust');
    net.clock.advance(200);
    expect(players.map(level)).toEqual(['bowl', 'bowl']);
  });

  it('ignores an unknown one on the host, and a guest leaves a host that names one', () => {
    const net = new FakeNet();
    const knowsLevel = (id: string) => id === 'bowl';
    const strict = listen(
      hostRoom({ capacity: 2, levelId: 'bowl', build: 'abc1234', knowsLevel }, net.deps()),
      net,
    );
    strict.room.setLevel('nowhere');
    expect(level(strict)).toBe('bowl');

    // A host that lets anything through, and a guest that checks.
    const loose = host(net, 2);
    const code = loose.room.state().code;
    const joined = listen(joinRoom({ code, build: 'abc1234', knowsLevel }, net.deps()), net);
    net.clock.advance(400);
    loose.room.setLevel('nowhere');
    net.clock.advance(400);
    expect(joined.room.state()).toMatchObject({ phase: 'closed', problem: 'version' });
    expect(loose.room.state().seats).toHaveLength(1);
    const late = listen(joinRoom({ code, build: 'abc1234', knowsLevel }, net.deps()), net);
    net.clock.advance(400);
    expect(late.room.state()).toMatchObject({ phase: 'closed', problem: 'version' });
  });
});
