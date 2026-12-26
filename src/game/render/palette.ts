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
  dirtLight: '#bb7733',
  dirt: '#8c5020',
  dirtDark: '#5c3010',
  rockLight: '#7a839c',
  rock: '#535b74',
  rockDark: '#333a50',
  violet: '#9955dd',
  green: '#22aa22',
  cream: '#ffdd99',
} as const;

export interface Tones {
  light: string;
  main: string;
  dark: string;
}

const PLAYERS: Tones[] = [
  { light: C.silver, main: C.cyan, dark: C.cyanDark },
  { light: C.cream, main: C.orange, dark: C.orangeDark },
];
const NEUTRAL: Tones = { light: C.silver, main: C.violet, dark: C.slate };

export const playerColour = (player: number): Tones => PLAYERS[player] ?? NEUTRAL;
export const padColour = (owner: number | null): Tones =>
  owner === null ? NEUTRAL : playerColour(owner);
