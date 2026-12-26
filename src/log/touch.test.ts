import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeTouches, watchTouches } from './touch.ts';

afterEach(() => vi.unstubAllGlobals());

describe('touches', () => {
  it('keeps the last few, with fingers and the button pressed, and hands each over once', () => {
    const on = new Map<string, (event: unknown) => void>();
    vi.stubGlobal('document', {
      addEventListener: (type: string, fn: (event: unknown) => void) => on.set(type, fn),
    });
    watchTouches();
    const button = { getAttribute: () => null, textContent: 'Menu', tagName: 'BUTTON' };
    const event = { pointerType: 'touch', pointerId: 1, target: { closest: () => button } };
    for (let i = 0; i < 20; i++) on.get('pointerdown')!(event);
    on.get('pointercancel')!(event);
    const touches = takeTouches().split(', ');
    expect(touches).toHaveLength(8);
    expect(touches.at(-1)).toMatch(/s cancel Menu \(0\)$/);
    expect(touches.at(-2)).toMatch(/s down Menu \(1\)$/);
    expect(takeTouches()).toBe('');
  });
});
