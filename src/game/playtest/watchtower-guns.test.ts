/** The guns of the hardest mission matter. In its own file, so that the two flights run at once. */
import { describe, expect, it } from 'vitest';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('watchtower, flown past its turrets', () => {
  const report = play({ ...CAREFUL, fightTurret: false }, undefined, 420, 'watchtower');

  it('is lost by a pilot who ignores them', () => {
    expect(report.status).toBe('lost');
  });
});
