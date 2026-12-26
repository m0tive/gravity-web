import { TOUCH_SCHEMES, type TouchScheme } from '../game/input/index.ts';

const LABELS: Record<TouchScheme, string> = {
  buttons: 'Buttons',
  'stick-left': 'Stick left',
  'stick-right': 'Stick right',
};

/** Short enough for one line on the narrowest phone. */
export const schemeLabel = (scheme: TouchScheme) => `Touch: ${LABELS[scheme]}`;

export const nextScheme = (scheme: TouchScheme): TouchScheme =>
  TOUCH_SCHEMES[(TOUCH_SCHEMES.indexOf(scheme) + 1) % TOUCH_SCHEMES.length] ?? 'buttons';
