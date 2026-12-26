/** The guns of the hardest mission are felt. In its own file, so that the two flights run at once. */
import { describe, expect, it } from 'vitest';
import { SHIP } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('watchtower, flown past its turrets', () => {
  const report = play({ ...CAREFUL, fightTurret: false }, undefined, 420, 'watchtower');

  // Whether such a pilot wins hangs on tiny things: the slightest change of gravity decides it. What
  // holds either way is how much the guns take.
  it('costs a pilot who ignores them more than a full shield', () => {
    expect(report.turretDamage).toBeGreaterThan(SHIP.shield);
  });
});
