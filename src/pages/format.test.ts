import { describe, expect, it } from 'vitest';
import { clockText, percent, shieldTone, speedReadout } from './format.ts';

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

describe('shieldTone', () => {
  it('turns yellow under half and red under a quarter', () => {
    expect([100, 50, 49, 25, 24, 0].map(shieldTone)).toEqual([
      'green',
      'green',
      'yellow',
      'yellow',
      'red',
      'red',
    ]);
  });
});

describe('speedReadout', () => {
  it('says whether it is safe to touch down', () => {
    expect(speedReadout(38.4, 38, 60)).toEqual({ text: '38 safe', tone: 'green' });
    expect(speedReadout(60, 38, 60)).toEqual({ text: '60 ok to land', tone: 'yellow' });
    expect(speedReadout(61, 38, 60)).toEqual({ text: '61 fast', tone: 'red' });
  });
});
