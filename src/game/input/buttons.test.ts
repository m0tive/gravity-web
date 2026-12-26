import { describe, expect, it } from 'vitest';
import { ButtonState, hitButton } from './buttons.ts';
import type { Square } from './buttons.ts';

const squares: Square[] = [
  { name: 'fire', x: 300, y: 700, r: 46 },
  { name: 'bomb', x: 196, y: 716, r: 34 },
];

describe('hitButton', () => {
  it('picks the nearer button, with some slop', () => {
    expect(hitButton(300, 700, squares)).toBe('fire');
    expect(hitButton(196, 716, squares)).toBe('bomb');
    expect(hitButton(300, 645, squares)).toBe('fire');
    expect(hitButton(300, 500, squares)).toBeNull();
  });
});

describe('ButtonState', () => {
  it('moves a finger from one button to the other', () => {
    const b = new ButtonState();
    b.set(1, 'fire');
    expect(b.take('fire')).toBe(true);
    b.set(1, 'bomb');
    expect(b.take('fire')).toBe(false);
    expect(b.take('bomb')).toBe(true);
    b.lift(1);
    expect(b.take('bomb')).toBe(false);
  });

  it('reads a quick tap once', () => {
    const b = new ButtonState();
    b.set(1, 'fire');
    b.lift(1);
    expect(b.take('fire')).toBe(true);
    expect(b.take('fire')).toBe(false);
  });
});
