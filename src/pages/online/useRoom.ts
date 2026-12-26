import { useEffect, useSyncExternalStore } from 'react';
import type { RoomState } from '../../net/room.ts';
import { getGame, getRoom, hold, subscribe } from './currentRoom.ts';

const state = (): RoomState | null => getRoom()?.state() ?? null;

export const useRoomState = () => useSyncExternalStore(subscribe, state, state);
export const useGame = () => useSyncExternalStore(subscribe, getGame, getGame);

/** Keep the room for as long as the page is up. */
export function useHold(): void {
  useEffect(() => hold(), []);
}
