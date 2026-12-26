/** A world's look: the soft ground (one material in four tones of a hue) and what grows on it. */
import type { Level } from '../types.ts';
import { C } from './palette.ts';

export interface Theme {
  /** Gaps, body, lit side, and the rim along the contour. */
  dark: string;
  main: string;
  light: string;
  rim: string;
  /** The 16x16 repeating ground: '.' dark, '+' main, '#' light, '*' rim. */
  ground: readonly string[];
  /** A little thing that stands on flat ground, bottom row on the surface. */
  plant: readonly string[];
  /** Hang from ceilings, top row inside the ground. 'd', 'm', 'l', 'r' are the four tones. */
  drips: readonly (readonly string[])[];
}

const ALIEN: Theme = {
  dark: C.rustDark,
  main: C.rust,
  light: C.rustLight,
  rim: C.rustRim,
  // Packed bubbles, lit from the top left.
  ground: [
    '.##+..++...##+..',
    '#*#++.+++.#*#++.',
    '##+++..+..##+++.',
    '#++++.....#++++.',
    '.+++..##+..+++..',
    '..+..#*#++..+..#',
    '+....##+++.....#',
    '++...#++++..##+.',
    '++.##.+++..#*#++',
    '+.#*#+.....##+++',
    '..##++..##.#++++',
    '..#+++.#*#+.+++.',
    '...++..##++.....',
    '.##....#+++..##+',
    '#*#+....++..#*#+',
    '##++..++....##++',
  ],
  plant: [
    '..ggg...ggg..',
    '.gGGGg.gGGGg.',
    'gG...GgG...Gg',
    'g...ggGgg...g',
    '...gG.g.Gg...',
    '..gG..t..Gg..',
    '..g...t...g..',
    '......t......',
    '.....tt......',
    '.....tt......',
  ],
  drips: [
    ['rmmmmmr', '.rmmmr.', '..rmr..', '..rmr..', '..rmr..', '.rlmmr.', '.rlmdr.', '..rrr..'],
    ['rmmmr', '.rmr.', 'rlmdr', '.rrr.'],
  ],
};

const ARCTIC: Theme = {
  dark: C.snowDark,
  main: C.snow,
  light: C.snowLight,
  rim: C.snowRim,
  // Fine speckled snow.
  ground: [
    '+#+++++++.++++++',
    '+++++#+++++++*++',
    '++.+++++++#+++++',
    '+++++++.++++++.+',
    '#++++++++++#++++',
    '++++*+++++++++++',
    '+.++++++#++++.++',
    '++++++++++++++++',
    '+++#++.+++++#+++',
    '++++++++++*+++++',
    '.++++++#+++++++#',
    '+++++++++++.++++',
    '++*++.++++++++++',
    '+++++++++#++++++',
    '+#++++++++++++*+',
    '++++++.++++#++++',
  ],
  plant: [
    '.....w.....',
    '....wGw....',
    '...wGGGw...',
    '..wwgGgww..',
    '....gGg....',
    '...wgGGw...',
    '..wggGGGw..',
    '.wwGgGgGww.',
    '...ggGGG...',
    '..wggGGGw..',
    '.wggGGGGGw.',
    'wwGwGGGwGww',
    '....ttt....',
    '....ttt....',
  ],
  drips: [
    ['rrrrr', '.rlm.', '.rlm.', '..rl.', '..rl.', '..r..', '..r..'],
    ['rrr', 'rlr', '.r.', '.r.'],
  ],
};

export const THEMES: Readonly<Record<Level['theme'], Theme>> = { alien: ALIEN, arctic: ARCTIC };

export const themeOf = (name: Level['theme'] | undefined): Theme => THEMES[name ?? 'alien'];
