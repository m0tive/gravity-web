import { describe, expect, it } from 'vitest';
import { moveStick, startStick, STICK } from './stick.ts';

const bounds = { left: 0, top: 0, right: 400, bottom: 800 };
const at = (dx: number, dy: number, from = startStick(200, 400, bounds)) =>
  moveStick(from, 200 + dx, 400 + dy, bounds);

describe('stick', () => {
  it('appears under the thumb and does nothing yet', () => {
    expect(startStick(200, 400, bounds)).toMatchObject({
      baseX: 200,
      baseY: 400,
      heading: null,
      thrust: false,
    });
  });

  it('keeps the ring on screen, without acting until the thumb moves', () => {
    const s = startStick(5, 795, bounds);
    expect(s).toMatchObject({ baseX: STICK.outer, baseY: 800 - STICK.outer });
    expect(moveStick(s, 7, 794, bounds)).toMatchObject({ heading: null, thrust: false });
    expect(moveStick(s, 5, 780, bounds).heading).not.toBeNull();
  });

  it('points clockwise from up', () => {
    expect(at(0, -30).heading).toBeCloseTo(0);
    expect(at(30, 0).heading).toBeCloseTo(Math.PI / 2);
    expect(at(-30, 0).heading).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(at(0, 30).heading ?? 0)).toBeCloseTo(Math.PI);
  });

  it('has a dead zone', () => {
    expect(at(0, -(STICK.dead - 1), at(0, -30)).heading).toBeNull();
  });

  it('thrusts past the inner ring, with hysteresis', () => {
    const between = (STICK.thrustOn + STICK.thrustOff) / 2;
    expect(at(0, -between).thrust).toBe(false);
    const burning = at(0, -(STICK.thrustOn + 1));
    expect(burning.thrust).toBe(true);
    expect(at(0, -between, burning).thrust).toBe(true);
    expect(at(0, -(STICK.thrustOff - 1), burning).thrust).toBe(false);
  });

  it('drags the base along beyond the outer ring', () => {
    const s = at(100, 0);
    expect(s.baseX).toBeCloseTo(300 - STICK.outer);
    expect(s.baseY).toBeCloseTo(400);
    expect(s.thrust).toBe(true);
  });
});
