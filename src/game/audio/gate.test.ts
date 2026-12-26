import { describe, expect, it } from 'vitest';
import { createGate } from './gate.ts';
import type { Request } from './gate.ts';

const request = (over: Partial<Request> = {}): Request => ({
  key: 'a',
  minInterval: 0,
  priority: 1,
  duration: 1,
  ...over,
});

describe('createGate', () => {
  it('limits how often one key sounds, not the others', () => {
    const gate = createGate();
    const fast = request({ minInterval: 0.1 });
    expect(gate.admit(fast, 0)).not.toBeNull();
    expect(gate.admit(fast, 0.05)).toBeNull();
    expect(gate.admit(request({ key: 'b', minInterval: 0.1 }), 0.05)).not.toBeNull();
    expect(gate.admit(fast, 0.11)).not.toBeNull();
  });

  it('cuts the oldest least important voice when full', () => {
    const gate = createGate(3);
    gate.admit(request({ priority: 3 }), 0);
    const low = gate.admit(request({ priority: 1 }), 0)!;
    gate.admit(request({ priority: 1 }), 0);
    expect(gate.admit(request({ priority: 2 }), 0)?.evict).toBe(low.id);
  });

  it('refuses a newcomer less important than everything playing', () => {
    const gate = createGate(1);
    gate.admit(request({ priority: 3 }), 0);
    expect(gate.admit(request({ priority: 1 }), 0)).toBeNull();
  });

  it('frees a place when a voice ends', () => {
    const gate = createGate(1);
    gate.admit(request({ duration: 0.5 }), 0);
    expect(gate.admit(request({ priority: 0 }), 0.6)).toMatchObject({ evict: null });
  });
});
