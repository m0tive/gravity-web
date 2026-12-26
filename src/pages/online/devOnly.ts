/**
 * Switches for development, read from localStorage. The production build has none of them.
 * `gravity-web:broker` = `127.0.0.1:5310` uses a matchmaking server on this machine;
 * `gravity-web:teams` = `1` offers 2 against 2.
 */
import { peerTransport } from '../../net/peerTransport.ts';
import type { RoomDeps } from '../../net/room.ts';

const read = (key: string): string | null =>
  typeof localStorage === 'undefined' ? null : localStorage.getItem(key);

export function devDeps(): Partial<RoomDeps> {
  if (!import.meta.env.DEV) return {};
  const at = read('gravity-web:broker');
  if (!at) return {};
  const [host, port] = at.split(':');
  return {
    transport: peerTransport({
      broker: { host, port: Number(port), path: '/', secure: false },
      iceServers: [],
    }),
  };
}

export const devTeams = (): boolean => import.meta.env.DEV && read('gravity-web:teams') === '1';
