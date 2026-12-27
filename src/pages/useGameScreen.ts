/** What the screens with a game on them share. */
import { useEffect, useState } from 'react';
import { getTouchScheme, setTouchScheme } from '../storage.ts';
import { nextScheme } from './touchScheme.ts';

/** Names the tab, and stops the page scrolling or pulling to refresh under the game. */
export function useInGame(title: string): void {
  useEffect(() => {
    document.title = `${title} · Gravity Web`;
    document.documentElement.classList.add('in-game');
    return () => {
      document.title = 'Gravity Web';
      document.documentElement.classList.remove('in-game');
    };
  }, [title]);
}

/** The saved touch scheme, and the way to the next one. */
export function useTouchScheme() {
  const [scheme, setScheme] = useState(getTouchScheme);
  const switchScheme = () => {
    setTouchScheme(nextScheme(scheme));
    setScheme(nextScheme(scheme));
  };
  return [scheme, switchScheme] as const;
}
