import type { TouchScheme } from '../game/input/index.ts';

export const schemeLabel = (scheme: TouchScheme) =>
  `Touch controls: ${scheme === 'stick' ? 'Stick' : 'Buttons'}`;

export const otherScheme = (scheme: TouchScheme): TouchScheme =>
  scheme === 'stick' ? 'buttons' : 'stick';
