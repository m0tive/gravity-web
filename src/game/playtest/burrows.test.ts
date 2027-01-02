/** The digging mission can be played from start to finish, through ShipInput only. */
import { describe, expect, it } from 'vitest';
import { SOLO_LIVES } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('the-burrows, flown by the autopilot', () => {
  const report = play(CAREFUL, undefined, 500, 'the-burrows');

  it('is won with all three pods delivered and a ship to spare', () => {
    expect(report.status).toBe('won');
    expect(report.delivered).toBe(3);
    expect(report.livesLost).toBeLessThanOrEqual(SOLO_LIVES - 1);
  });

  it('takes a lot of digging', () => {
    expect(report.shotsDug).toBeGreaterThan(40);
    expect(report.dirtDug).toBeGreaterThan(5000);
  });
}, 90_000);
