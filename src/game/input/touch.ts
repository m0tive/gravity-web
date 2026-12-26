import { createButtonsTouch } from './buttonsTouch.ts';
import type { InputSource } from './source.ts';
import { createStickTouch } from './stickTouch.ts';

/**
 * 'buttons': rotate zones and a burn/fire pad. The others: a floating stick under that thumb, with
 * FIRE and BOMB under the other. In the order the menus step through them.
 */
export const TOUCH_SCHEMES = ['buttons', 'stick-left', 'stick-right'] as const;
export type TouchScheme = (typeof TOUCH_SCHEMES)[number];

/**
 * Touch controls for one player (solo, player 0), built inside `host`. To change scheme, dispose
 * and create again.
 */
export function createTouch(host: HTMLElement, scheme: TouchScheme = 'buttons'): InputSource {
  if (scheme === 'buttons') return createButtonsTouch(host);
  return createStickTouch(host, scheme === 'stick-right' ? 'right' : 'left');
}
