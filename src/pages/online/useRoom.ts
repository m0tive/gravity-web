import { useEffect, useSyncExternalStore } from 'react';
import type { RoomState } from '../../net/room.ts';
import { getMatch, getRoom, hold, subscribe } from './currentRoom.ts';

const state = (): RoomState | null => getRoom()?.state() ?? null;

export const useRoomState = () => useSyncExternalStore(subscribe, state, state);
export const useMatch = () => useSyncExternalStore(subscribe, getMatch, getMatch);

/** Keep the room for as long as the page is up. */
export function useHold(): void {
  useEffect(() => hold(), []);
}
