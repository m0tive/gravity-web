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
  /** Grass on ground that faces up, and ragged roots under ceilings, as the cave was first made. */
  grass?: { blade: string; shade: string };
  /** Rock is laid as bricks, not cut as blocks. */
  bricks?: { lit: string; face: string; joint: string };
  /** Pads and girders, lightest first; blue steel if not said. */
  steel?: readonly [string, string, string, string];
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

const MEADOW: Theme = {
  dark: C.earthDark,
  main: C.earth,
  light: C.orangeDark,
  rim: C.clay,
  // Dark earth, finely speckled.
  ground: [
    '++++#+++++.+++++',
    '+.++++++*++++#++',
    '++++.+#++++.++++',
    '+*+++++++++++++.',
    '+++++#+++.++*+++',
    '.++.+++++++++++#',
    '++++++*++#+++.++',
    '+#++.+++++++++++',
    '+++++++.+++#++*+',
    '++*++++++++++.++',
    '#++++.++*++++++#',
    '++++#++++++.++++',
    '+.+++++++#++++++',
    '++++*++.++++*+.+',
    '+#++++++++++++++',
    '++++.++#+++.++#+',
  ],
  // An old flat-crowned tree, after a bonsai.
  plant: [
    '.........ggggggg...........',
    '......ggggggggggggg........',
    '.....GGGGGGtGGGGGG.........',
    '............tt.............',
    '.............t..ggggg......',
    '..ggggg......tgggggggggg...',
    'gggggggggg...tGGGGtGGGGGG..',
    '.GGGGtGGG....tt..tt........',
    '.....tt......tt.tt.........',
    '......ttt....tttt..........',
    '........ttt..ttt...gggggg..',
    '..........ttttt..gggggggggg',
    '...........tttttttGGGtGGGG.',
    '............tttttttttt.....',
    '...........ttt.............',
    '..........ttt..............',
    '..........ttt..............',
    '..........ttt..............',
    '...........ttt.............',
    '...........ttt.............',
    '..........tttt.............',
    '........tttttttt...........',
  ],
  // Longer roots among the short ones.
  drips: [
    ['mmmmmmm', 'dmmlmmd', '.ml.mm.', '.m..m..', '.l..ml.', '.m...m.', 'm....l.', 'l......'],
    ['mmmmm', '.mlm.', '.m.l.', 'l..m.', '...l.'],
  ],
  grass: { blade: C.green, shade: C.greenDark },
  bricks: { lit: C.silver, face: C.grey, joint: C.slate },
  steel: [C.white, C.silver, C.grey, C.slate],
};

export const THEMES: Readonly<Record<Level['theme'], Theme>> = {
  alien: ALIEN,
  arctic: ARCTIC,
  meadow: MEADOW,
};

export const themeOf = (name: Level['theme'] | undefined): Theme => THEMES[name ?? 'alien'];
