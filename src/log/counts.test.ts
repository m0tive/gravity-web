import { describe, expect, it } from 'vitest';
import { count, counts } from './counts.ts';

describe('what builds up', () => {
  it('counts live against made, and each only once when let go', () => {
    const first = count('things');
    count('things');
    first();
    first();
    expect(counts().things).toBe('1/2');
  });
});
