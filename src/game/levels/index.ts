import type { LevelSource } from '../types.ts';
import { ARENAS } from './arenas.ts';
import { MISSIONS } from './missions.ts';

export { compileLevel, validateLevel } from './compile.ts';

/** Missions in order, then the duel arenas. */
export const LEVELS: readonly LevelSource[] = [...MISSIONS, ...ARENAS];

export function findLevel(id: string): LevelSource | undefined {
  return LEVELS.find((level) => level.id === id);
}
