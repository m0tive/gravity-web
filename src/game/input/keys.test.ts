import { describe, expect, it } from 'vitest';
import { classifyKey, KeyState } from './keys.ts';
import type { KeyPress } from './keys.ts';

const press = (code: string, over: Partial<KeyPress> = {}): KeyPress => ({
  code,
  modified: false,
  repeat: false,
  focus: 'none',
  ...over,
});

describe('KeyState', () => {
  it('turns, with both directions cancelling', () => {
    const k = new KeyState();
    k.down('ArrowLeft');
    expect(k.read('solo', 0).turn).toBe(-1);
    k.down('KeyD');
    expect(k.read('solo', 0).turn).toBe(0);
    k.up('ArrowLeft');
    expect(k.read('solo', 0).turn).toBe(1);
  });

  it('splits the keyboard in a duel', () => {
    const k = new KeyState();
    ['KeyW', 'ArrowRight', 'Slash', 'KeyS'].forEach((c) => k.down(c));
    expect(k.read('duel', 0)).toMatchObject({ thrust: true, turn: 0, fire: false, bomb: true });
    expect(k.read('duel', 1)).toMatchObject({ thrust: false, turn: 1, fire: true, bomb: false });
  });

  it.each(['Space', 'KeyF'])('fires player 1 with %s', (code) => {
    const k = new KeyState();
    k.down(code);
    expect(k.read('duel', 0).fire).toBe(true);
  });

  it.each(['Enter', 'NumpadEnter', 'Slash'])('fires player 2 with %s', (code) => {
    const k = new KeyState();
    k.down(code);
    expect(k.read('duel', 1).fire).toBe(true);
  });

  it.each(['KeyS', 'ArrowDown', 'ShiftLeft', 'ShiftRight'])('bombs solo with %s', (code) => {
    const k = new KeyState();
    k.down(code);
    expect(k.read('solo', 0).bomb).toBe(true);
  });

  it('reads a quick tap exactly once, for its own player', () => {
    const k = new KeyState();
    k.down('Enter');
    k.up('Enter');
    expect(k.read('duel', 0).fire).toBe(false);
    expect(k.read('duel', 1).fire).toBe(true);
    expect(k.read('duel', 1).fire).toBe(false);
  });

  it('forgets everything on clear', () => {
    const k = new KeyState();
    k.down('KeyW');
    k.down('Space');
    k.clear();
    expect(k.read('solo', 0)).toMatchObject({ thrust: false, fire: false });
  });

  it('has nobody at player 1 in solo', () => {
    const k = new KeyState();
    k.down('ArrowUp');
    expect(k.read('solo', 1).thrust).toBe(false);
  });
});

describe('classifyKey', () => {
  it('takes bound keys and only those', () => {
    expect(classifyKey('solo', press('Space'))).toMatchObject({
      hold: true,
      preventDefault: true,
    });
    expect(classifyKey('solo', press('Tab')).preventDefault).toBe(false);
    expect(classifyKey('solo', press('Enter')).preventDefault).toBe(false);
  });

  it('leaves shortcuts and text fields alone', () => {
    expect(classifyKey('solo', press('KeyD', { modified: true })).preventDefault).toBe(false);
    expect(classifyKey('solo', press('KeyA', { focus: 'field' })).hold).toBe(false);
    expect(classifyKey('solo', press('KeyP', { focus: 'field' })).pause).toBe(false);
  });

  it('lets Enter and Space press a focused button', () => {
    for (const code of ['Space', 'Enter', 'NumpadEnter']) {
      expect(classifyKey('duel', press(code, { focus: 'control' })).preventDefault).toBe(false);
    }
    expect(classifyKey('duel', press('KeyW', { focus: 'control' })).hold).toBe(true);
  });

  it('pauses on Escape and P, not on repeats', () => {
    expect(classifyKey('solo', press('Escape')).pause).toBe(true);
    expect(classifyKey('duel', press('KeyP', { focus: 'control' })).pause).toBe(true);
    expect(classifyKey('solo', press('KeyP', { repeat: true })).pause).toBe(false);
  });
});
