import { expect, it } from 'vitest';
import { nextScheme, schemeLabel } from './touchScheme.ts';

it('steps through every touch scheme and back to the first', () => {
  const second = nextScheme('buttons');
  const third = nextScheme(second);
  expect([second, third, nextScheme(third)]).toEqual(['stick-left', 'stick-right', 'buttons']);
  expect(new Set(['buttons', second, third] as const).size).toBe(3);
  expect(schemeLabel('stick-right')).toBe('Touch: Stick right');
});
