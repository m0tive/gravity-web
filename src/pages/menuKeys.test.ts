import { describe, expect, it } from 'vitest';
import { menuStep, moveCursor } from './menuKeys.ts';

describe('menu keys', () => {
  it('moves with the arrows and with W and S', () => {
    expect(['ArrowUp', 'KeyW', 'ArrowDown', 'KeyS', 'KeyA'].map(menuStep)).toEqual([
      -1, -1, 1, 1, 0,
    ]);
  });

  it('wraps round the list', () => {
    expect(moveCursor(0, 3, -1)).toBe(2);
    expect(moveCursor(2, 3, 1)).toBe(0);
    expect(moveCursor(-1, 3, 1)).toBe(0);
    expect(moveCursor(-1, 3, -1)).toBe(2);
    expect(moveCursor(0, 0, 1)).toBe(-1);
  });
});
