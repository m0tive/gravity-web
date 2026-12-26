/** The hardest mission can be played from start to finish, through ShipInput only. */
import { describe, expect, it } from 'vitest';
import { SOLO_LIVES } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('watchtower, flown by the autopilot', () => {
  const report = play(CAREFUL, undefined, 420, 'watchtower');

  it('is won with all four pods delivered and a ship to spare', () => {
    expect(report.status).toBe('won');
    expect(report.delivered).toBe(4);
    expect(report.livesLost).toBeLessThanOrEqual(SOLO_LIVES - 1);
  });

  it('leaves fuel to spare by using the pads', () => {
    expect(report.neutralLandings).toBeGreaterThan(0);
    expect(report.lowestFuel).toBeGreaterThanOrEqual(8);
  });
});
