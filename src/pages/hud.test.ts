import { describe, expect, it } from 'vitest';
import { compileLevel, LEVELS } from '../game/levels/index.ts';
import { createWorld } from '../game/sim/index.ts';
import { createHudWriter } from './hud.ts';

/** A stand-in for the gauges: remembers each text written to the speed. */
function gauges() {
  const speeds: string[] = [];
  const root = {
    querySelector: (selector: string) => ({
      set textContent(text: string) {
        if (selector.includes('"speed"')) speeds.push(text);
      },
      style: { setProperty() {} },
      setAttribute() {},
      animate() {},
    }),
  };
  return { speeds, write: createHudWriter(root as unknown as HTMLElement) };
}

describe('the speed read-out', () => {
  const world = createWorld(compileLevel(LEVELS[0]!));
  const ship = world.ships[0]!;
  const at = (tick: number, speed: number, write: ReturnType<typeof gauges>['write']) => {
    world.tick = tick;
    ship.landed = false;
    ship.vy = speed;
    write(world, 0);
  };

  it('writes a new number ten times a second', () => {
    const { speeds, write } = gauges();
    for (let tick = 0; tick < 60; tick++) at(tick, 1 + (tick % 7), write);
    expect(speeds).toHaveLength(10);
  });

  it('writes a new word or tone at once, and the last value when settled', () => {
    const { speeds, write } = gauges();
    at(0, 1, write);
    at(1, 2, write);
    expect(speeds).toEqual(['Speed 1 safe']);
    at(2, 500, write);
    expect(speeds.at(-1)).toBe('Speed 500 fast');
    at(3, 501, write);
    ship.vy = 502;
    write(world, 0, true);
    expect(speeds.at(-1)).toBe('Speed 502 fast');
    ship.landed = true;
    write(world, 0);
    expect(speeds.at(-1)).toBe('Landed');
  });

  it('says so when the ship lies on its side on a pad', () => {
    const { speeds, write } = gauges();
    ship.angle = Math.PI / 2;
    at(0, 0, write);
    expect(speeds).toEqual(['On its side']);
    ship.angle = 0;
    at(1, 0, write);
    expect(speeds.at(-1)).toBe('Speed 0 safe');
  });
});
