/** The last and longest mission can be played from start to finish. */
import { describe, expect, it } from 'vitest';
import { SHIP, SOLO_LIVES } from '../config.ts';
import { CAREFUL } from './autopilot.testing.ts';
import { play } from './run.ts';

describe('rock-bottom, flown by the autopilot', () => {
  const report = play(CAREFUL, undefined, 700, 'rock-bottom');

  it('is won with all four pods delivered and a ship to spare', () => {
    expect(report.status).toBe('won');
    expect(report.delivered).toBe(4);
    expect(report.livesLost).toBeLessThanOrEqual(SOLO_LIVES - 1);
  });

  // Several tanks' worth of flying: no getting by without the fuel pads.
  it('takes several tanks of fuel', () => {
    expect(report.fuelPerTrip.reduce((sum, burnt) => sum + burnt, 0)).toBeGreaterThan(
      4 * SHIP.fuel,
    );
    expect(report.neutralLandings).toBeGreaterThan(1);
  });

  it('digs for its sealed pods', () => {
    expect(report.shotsDug).toBeGreaterThan(20);
  });
}, 120_000);
