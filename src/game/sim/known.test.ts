import { expect, test } from 'vitest';
import { checkCode, KNOWN, RUNS } from './known.ts';

test('the check code is short, and another answer gives another code', () => {
  const answers = RUNS.map((run) => KNOWN[run.name]!);
  const code = checkCode(answers);
  expect(code).toMatch(/^[0-9A-Z]{7}$/);
  expect(checkCode([...answers])).toBe(code);
  expect(checkCode([`${answers[0]} x`, ...answers.slice(1)])).not.toBe(code);
});
