/** For tests: a room full of players on a fake network. */
import { FakeNet } from './fake.testing.ts';
import { hostRoom, joinRoom, type Match, type Room, type Seat } from './room.ts';

export interface Player {
  room: Room;
  /** Peer id on the fake network. */
  id: string;
  packets: [Seat, number][];
  apps: [Seat, unknown][];
  gone: Seat[];
  matches: Match[];
}

export function listen(room: Room, net: FakeNet): Player {
  const player: Player = { room, id: '', packets: [], apps: [], gone: [], matches: [] };
  room.onPacket((from, data) => player.packets.push([from, data[0]!]));
  room.onApp((from, message) => player.apps.push([from, message]));
  room.onGone((seat) => player.gone.push(seat));
  room.onStart((match) => player.matches.push(match));
  net.clock.advance(200);
  return player;
}

export function host(net: FakeNet, capacity: 2 | 4, build = 'abc1234'): Player {
  const before = net.ids();
  const player = listen(hostRoom({ capacity, levelId: 'bowl', build }, net.deps()), net);
  player.id = net.ids().find((id) => !before.includes(id)) ?? '';
  return player;
}

export function guest(net: FakeNet, code: string, build = 'abc1234'): Player {
  const before = net.ids();
  const player = listen(joinRoom({ code, build }, net.deps()), net);
  player.id = net.ids().find((id) => !before.includes(id)) ?? '';
  net.clock.advance(400);
  return player;
}

/** A host and as many guests as fill the room. */
export function party(capacity: 2 | 4, net = new FakeNet()): { net: FakeNet; players: Player[] } {
  const first = host(net, capacity);
  const players = [first];
  for (let i = 1; i < capacity; i++) players.push(guest(net, first.room.state().code));
  return { net, players };
}

export function startMatch(net: FakeNet, players: Player[]): void {
  for (const p of players.slice(1)) p.room.setReady(true);
  net.clock.advance(200);
  players[0]!.room.start();
  net.clock.advance(200);
}

export const links = (p: Player): string[] => p.room.state().seats.map((s) => s.link);
