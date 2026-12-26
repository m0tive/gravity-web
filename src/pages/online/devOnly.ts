/**
 * Switches for development, read from localStorage. The production build has none of them.
 * `gravity-web:broker` = `127.0.0.1:5310` uses a matchmaking server on this machine;
 * `gravity-web:lag` = `100,40,5` holds game packets back: one way ms, jitter ms, loss %;
 * `gravity-web:hook` = `1` puts the match on `window.__match`, to drive it from a test;
 * `gravity-web:teams` = `1` offers 2 against 2.
 */
import type { OnlineMatch } from '../../game/online/match.ts';
import { peerTransport } from '../../net/peerTransport.ts';
import type { RoomDeps } from '../../net/room.ts';
import { lagged, parseLag } from './lag.ts';

const read = (key: string): string | null =>
  typeof localStorage === 'undefined' ? null : localStorage.getItem(key);

export function devDeps(): Partial<RoomDeps> {
  if (!import.meta.env.DEV) return {};
  const at = read('gravity-web:broker');
  const lag = parseLag(read('gravity-web:lag'));
  if (!at && !lag) return {};
  const [host, port] = (at ?? '').split(':');
  const transport = at
    ? peerTransport({
        broker: { host: host!, port: Number(port), path: '/', secure: false },
        iceServers: [],
      })
    : peerTransport();
  return { transport: lag ? lagged(transport, lag) : transport };
}

export function exposeMatch(match: OnlineMatch): void {
  if (import.meta.env.DEV && read('gravity-web:hook') === '1') {
    Object.assign(window, { __match: match });
  }
}

export const devTeams = (): boolean => import.meta.env.DEV && read('gravity-web:teams') === '1';
