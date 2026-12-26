export interface Tones {
  light: string;
  main: string;
  dark: string;
}

const PLAYERS: Tones[] = [
  { light: '#b8fff0', main: '#00ffd1', dark: '#008f86' },
  { light: '#ffd9a8', main: '#ff9a4d', dark: '#a84a2c' },
];
const NEUTRAL: Tones = { light: '#e6c8ff', main: '#c37ffa', dark: '#6c3fa0' };

export const playerColour = (player: number): Tones => PLAYERS[player] ?? NEUTRAL;
export const padColour = (owner: number | null): Tones =>
  owner === null ? NEUTRAL : playerColour(owner);
