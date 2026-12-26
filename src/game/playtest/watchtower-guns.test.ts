/** The guns of the hardest mission are felt. In its own file, so that the two flights run at once. */
import { describe, expect, it } from 'vitest';
import { SHIP } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('watchtower, flown past its turrets', () => {
  const report = play({ ...CAREFUL, fightTurret: false }, undefined, 420, 'watchtower');

  // Whether such a pilot wins hangs on tiny things: over eight flights with slightly different
  // gravity, six were won. What held in all eight is that the guns took most of a shield or more.
  it('costs a pilot who ignores them most of a shield', () => {
    expect(report.turretDamage).toBeGreaterThan(SHIP.shield * 0.8);
  });
});
