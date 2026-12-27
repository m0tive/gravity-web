/** Hides the jumps of a correction: an offset on what is drawn, which dies away. */
import type { Ship, World } from '../types.ts';

export interface Drawn {
  x: number;
  y: number;
  angle: number;
}

/** After 100 ms about a twentieth is left. */
const FADE_MS = 33;
/** Further than this is a new place, not a correction. */
const SNAP = 60;

const turnTo = (angle: number) => angle - Math.round(angle / (Math.PI * 2)) * Math.PI * 2;

export interface Smoothing {
  /** Call around a change to the past: `before()` then, once replayed, `after(before)`. */
  before(): (Drawn & { alive: boolean })[];
  after(before: (Drawn & { alive: boolean })[]): void;
  fade(ms: number): void;
  drawn(seat: number, alpha: number): Drawn;
}

export function createSmoothing(world: World, me: number): Smoothing {
  const offsets: Drawn[] = world.ships.map(() => ({ x: 0, y: 0, angle: 0 }));
  const place = (ship: Ship, i: number) => {
    const o = offsets[i]!;
    return { x: ship.x + o.x, y: ship.y + o.y, angle: ship.angle + o.angle, alive: ship.alive };
  };
  return {
    before: () => world.ships.map(place),
    after(before) {
      world.ships.forEach((ship, i) => {
        const was = before[i]!;
        const o = offsets[i]!;
        const jump = Math.abs(was.x - ship.x) + Math.abs(was.y - ship.y);
        const snap = i === me || !ship.alive || !was.alive || jump > SNAP;
        o.x = snap ? 0 : was.x - ship.x;
        o.y = snap ? 0 : was.y - ship.y;
        o.angle = snap ? 0 : turnTo(was.angle - ship.angle);
      });
    },
    fade(ms) {
      const keep = Math.exp(-Math.max(0, ms) / FADE_MS);
      for (const o of offsets) {
        o.x *= keep;
        o.y *= keep;
        o.angle *= keep;
      }
    },
    drawn(seat, alpha) {
      const ship = world.ships[seat]!;
      const o = offsets[seat]!;
      return {
        x: ship.prevX + (ship.x - ship.prevX) * alpha + o.x,
        y: ship.prevY + (ship.y - ship.prevY) * alpha + o.y,
        angle: ship.prevAngle + turnTo(ship.angle - ship.prevAngle) * alpha + o.angle,
      };
    },
  };
}
