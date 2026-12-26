/** Rooms for online play: `hostRoom` to start one, `joinRoom` to get into one. */
import type { RoomDeps } from './core.ts';
import { GuestRoom, type GuestOptions } from './guest.ts';
import { HostRoom, type HostOptions } from './host.ts';
import { peerTransport } from './peerTransport.ts';
import type { Room } from './types.ts';

export type { RoomDeps, Timing } from './core.ts';
export type { GuestOptions } from './guest.ts';
export type { HostOptions } from './host.ts';
export type * from './types.ts';

const withDefaults = (deps: Partial<RoomDeps>): RoomDeps => ({
  ...deps,
  transport: deps.transport ?? peerTransport(),
});

export function hostRoom(options: HostOptions, deps: Partial<RoomDeps> = {}): Room {
  return new HostRoom(options, withDefaults(deps));
}

export function joinRoom(options: GuestOptions, deps: Partial<RoomDeps> = {}): Room {
  return new GuestRoom(options, withDefaults(deps));
}
