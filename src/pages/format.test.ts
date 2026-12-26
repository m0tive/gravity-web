import { describe, expect, it } from 'vitest';
import { clockText, percent } from './format.ts';

describe('clockText', () => {
  it('shows mm:ss.t', () => {
    expect(clockText(0)).toBe('00:00.0');
    expect(clockText(9.46)).toBe('00:09.4');
    expect(clockText(59.99)).toBe('00:59.9');
    expect(clockText(754.3)).toBe('12:34.3');
  });
});

describe('percent', () => {
  it('clamps and never shows empty early', () => {
    expect(percent(45, 45)).toBe(100);
    expect(percent(0.01, 45)).toBe(1);
    expect(percent(0, 45)).toBe(0);
    expect(percent(-1, 45)).toBe(0);
    expect(percent(90, 45)).toBe(100);
  });
});
