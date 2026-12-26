import { createButtonsTouch } from './buttonsTouch.ts';
import type { InputSource } from './source.ts';
import { createStickTouch } from './stickTouch.ts';

/** 'buttons': rotate zones and a burn/fire pad. 'stick': a floating stick, FIRE and BOMB. */
export type TouchScheme = 'buttons' | 'stick';

/**
 * Touch controls for one player (solo, player 0), built inside `host`. To change scheme, dispose
 * and create again.
 */
export function createTouch(host: HTMLElement, scheme: TouchScheme = 'buttons'): InputSource {
  return scheme === 'stick' ? createStickTouch(host) : createButtonsTouch(host);
}
