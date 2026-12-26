/** The first mission can be played from start to finish, through ShipInput only. */
import { describe, expect, it } from 'vitest';
import { SOLO_LIVES } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('first-descent, flown by the autopilot', () => {
  const report = play(CAREFUL);

  it('is won with all three pods delivered and a ship to spare', () => {
    expect(report.status).toBe('won');
    expect(report.delivered).toBe(3);
    expect(report.livesLost).toBeLessThanOrEqual(SOLO_LIVES - 1);
  });

  it('lands on open ground without damage', () => {
    expect(report.openLandings).toBeGreaterThan(0);
    expect(report.openLandingDamage).toBe(0);
  });

  it('digs through the dirt plug and destroys the turret', () => {
    expect(report.shotsDug).toBeGreaterThan(3);
    expect(report.dirtDug).toBeGreaterThan(800);
    expect(report.turretLost).toBe(true);
  });
}, 20_000);
