/**
 * A menu in the old manner: a list with a red arrow beside one line. The arrow follows focus, and
 * the mouse or a finger takes focus with it. Lines are real links and buttons marked `data-item`.
 */
import type { PointerEvent } from 'react';
import { menuStep, moveCursor } from './menuKeys.ts';

const items = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLElement>('[data-item]')];

/** Put the arrow beside `item`. It stays there if focus wanders off. */
export function setCursor(menu: HTMLElement, item: HTMLElement): void {
  for (const other of items(menu)) other.toggleAttribute('data-cursor', other === item);
}

/** The line Enter would take: the focused one, else the one with the arrow. */
export function current(menu: HTMLElement): HTMLElement | undefined {
  const all = items(menu);
  return (
    all.find((item) => item === document.activeElement) ??
    all.find((item) => item.hasAttribute('data-cursor')) ??
    all[0]
  );
}

/** Move the arrow if `event` is a key that does. */
export function menuKey(menu: HTMLElement, event: KeyboardEvent): boolean {
  const step = menuStep(event.code);
  if (!step || event.ctrlKey || event.metaKey || event.altKey) return false;
  event.preventDefault();
  const all = items(menu);
  const at = all.findIndex((item) => item === current(menu));
  const next = all[moveCursor(at, all.length, step)];
  next?.focus();
  next?.scrollIntoView({ block: 'nearest' });
  return true;
}

/** Spread on each line. */
export const itemProps = {
  'data-item': true,
  onFocus: (event: { currentTarget: HTMLElement }) => {
    const menu = event.currentTarget.closest<HTMLElement>('[data-menu]');
    if (menu) setCursor(menu, event.currentTarget);
  },
  // Only a mouse that really moves: a menu may appear under one that lies still.
  onPointerMove: (event: PointerEvent<HTMLElement>) => {
    if (event.movementX === 0 && event.movementY === 0) return;
    if (event.currentTarget !== document.activeElement)
      event.currentTarget.focus({ preventScroll: true });
  },
  onPointerDown: (event: PointerEvent<HTMLElement>) =>
    event.currentTarget.focus({ preventScroll: true }),
} as const;
