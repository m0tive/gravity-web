import { describe, expect, it } from 'vitest';
import { EMBLEM_SIZE, emblemPath, shadeAt } from './emblemArt.ts';

describe('the emblem', () => {
  it('is a planet in black space with a ship on its orbit', () => {
    expect(shadeAt(EMBLEM_SIZE / 2, 40)).toMatch(/planet|band/);
    expect(shadeAt(0, 0)).toBeNull();
    for (const shade of ['planet', 'band', 'orbit', 'ship'] as const) {
      expect(emblemPath(shade)).not.toBe('');
    }
  });
});
