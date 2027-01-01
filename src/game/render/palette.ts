/** Every colour in the game world. Nothing is blended: no alpha, no gradients. */
export const C = {
  black: '#000000',
  white: '#ffffff',
  silver: '#bbbbbb',
  grey: '#777777',
  slate: '#444444',
  cyan: '#22ccdd',
  cyanDark: '#116677',
  orange: '#ee8822',
  orangeDark: '#883311',
  red: '#cc2200',
  yellow: '#ffdd22',
  // Built things: blue blocks and girders.
  navy: '#0f1c55',
  blue: '#1f4aa5',
  azure: '#3a72cc',
  ice: '#8cc0ea',
  // Soft ground, one hue per theme, dark to rim.
  rustDark: '#701020',
  rust: '#a81c28',
  rustLight: '#cc3a36',
  rustRim: '#f07a68',
  snowDark: '#857ca8',
  snow: '#aaa2c6',
  snowLight: '#c8c2e0',
  snowRim: '#eeeaff',
  // Red-brown earth, dark to the orange of its speckles.
  earthDark: '#3a1004',
  earth: '#571c06',
  clay: '#aa4c18',
  violet: '#9955dd',
  green: '#33bb33',
  greenDark: '#116633',
  cream: '#ffdd99',
} as const;

export interface Tones {
  light: string;
  main: string;
  dark: string;
}

/** By seat: 0 and 2 are one team, 1 and 3 the other. A team's number is its first seat. */
const PLAYERS: Tones[] = [
  { light: C.silver, main: C.cyan, dark: C.cyanDark },
  { light: C.cream, main: C.orange, dark: C.orangeDark },
  { light: C.ice, main: C.cyan, dark: C.cyanDark },
  { light: C.cream, main: C.orange, dark: C.orangeDark },
];
const NEUTRAL: Tones = { light: C.silver, main: C.violet, dark: C.slate };

export const playerColour = (player: number): Tones => PLAYERS[player] ?? NEUTRAL;
export const padColour = (owner: number | null): Tones =>
  owner === null ? NEUTRAL : playerColour(owner);
