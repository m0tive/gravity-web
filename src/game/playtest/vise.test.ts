/** The tight mission, with its heavy pod, can be played from start to finish. */
import { describe, expect, it } from 'vitest';
import { SOLO_LIVES } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('the-vise, flown by the autopilot', () => {
  const report = play(CAREFUL, undefined, 500, 'the-vise');

  it('is won with all four pods delivered and a ship to spare', () => {
    expect(report.status).toBe('won');
    expect(report.delivered).toBe(4);
    expect(report.livesLost).toBeLessThanOrEqual(SOLO_LIVES - 1);
  });

  it('needs the fuel pads, and its guns are felt', () => {
    expect(report.neutralLandings).toBeGreaterThan(0);
    expect(report.lowestFuel).toBeGreaterThanOrEqual(5);
    expect(report.turretDamage).toBeGreaterThan(0);
  });
}, 90_000);
