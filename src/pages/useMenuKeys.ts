import { useEffect, useRef } from 'react';
import { current, menuKey, setCursor } from './menu.ts';

/** The menu's keys, wherever focus has got to. Its first line starts with the arrow. */
export function useMenuKeys<E extends HTMLElement = HTMLUListElement>(onEscape?: () => void) {
  const menu = useRef<E>(null);
  // Once, on arrival: running again would move the arrow.
  useEffect(() => {
    const list = menu.current;
    if (!list) return;
    const first = current(list);
    if (first) {
      setCursor(list, first);
      first.focus({ preventScroll: true });
    }
    const press = (event: KeyboardEvent) => {
      // A text field keeps its letters, Space and Enter. Only the up and down arrows leave it.
      if (event.target instanceof HTMLInputElement && !event.code.startsWith('Arrow')) return;
      if (menuKey(list, event) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!['Enter', 'NumpadEnter', 'Space'].includes(event.code)) return;
      // Holding the key must not run on through the next menu.
      if (event.repeat) {
        event.preventDefault();
        return;
      }
      const focused = document.activeElement;
      // Buttons take both keys, and links Enter, by themselves.
      if (focused instanceof HTMLButtonElement) return;
      if (focused instanceof HTMLAnchorElement && event.code !== 'Space') return;
      event.preventDefault();
      current(list)?.click();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  useEffect(() => {
    if (!onEscape) return;
    const press = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && !event.repeat) onEscape();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [onEscape]);
  return menu;
}
