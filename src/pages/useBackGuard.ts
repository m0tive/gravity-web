import { useCallback, useEffect, useRef } from 'react';
import { NavigationType, useBlocker, type BlockerFunction } from 'react-router';
import { note } from '../log/index.ts';
import { isLeaving, makeRoomBehind } from './history.ts';

/**
 * While a game is on, the browser's Back (and Android's back gesture, which starts where the thumbs
 * are) works the game's menu and goes nowhere. It asks nothing of a reload or a closing tab.
 * `playing` reads the game as it is now; only one page at a time may use this.
 */
export function useBackGuard(playing: () => boolean, back: () => void): void {
  const now = useRef({ playing, back });
  useEffect(() => {
    now.current = { playing, back };
  });
  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ historyAction }) =>
        historyAction === NavigationType.Pop && !isLeaving() && now.current.playing(),
      [],
    ),
  );
  const on = playing();
  useEffect(() => {
    if (on) makeRoomBehind();
  }, [on]);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    note('back blocked');
    now.current.back();
    blocker.reset();
  }, [blocker]);
}
