import type { LevelSource } from '../types.ts';
import { MISSIONS } from './missions.ts';
import { THE_BOWL } from './training.ts';

export { compileLevel, validateLevel } from './compile.ts';
export { restoreTerrain } from './restore.ts';

/**
 * What can be played, in order. The duel arenas are left out until there is gamepad support: many
 * keyboards can't send both players' keys at once.
 */
export const LEVELS: readonly LevelSource[] = [THE_BOWL, ...MISSIONS];

export function findLevel(id: string): LevelSource | undefined {
  return LEVELS.find((level) => level.id === id);
}
