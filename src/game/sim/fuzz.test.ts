import { expect, test } from 'vitest';
import { FRAGMENT, SHIP } from '../config.ts';
import { Material, type Level, type ShipInput } from '../types.ts';
import { isFree } from './collide.ts';
import { createWorld, stepWorld } from './index.ts';
import { box, fill, input } from './testing.ts';

function random(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 2 ** 32;
  };
}

function messy(seed: number): Level {
  const rand = random(seed);
  const level = box(480, 320, {
    mode: 'duel',
    pads: [
      { x: 20, y: 300, width: 48, owner: 0 },
      { x: 400, y: 300, width: 48, owner: 1 },
    ],
    starts: [
      { x: 44, y: 293 },
      { x: 424, y: 293 },
    ],
    turrets: [{ x: 240, y: 292, angle: 0 }],
    pods: [{ x: 240, y: 150 }],
  });
  for (let i = 0; i < 160; i++) {
    const w = 1 + Math.floor(rand() * 24);
    const h = 1 + Math.floor(rand() * 24);
    const x = Math.floor(rand() * (480 - w));
    const y = Math.floor(rand() * (260 - h));
    fill(level, x, y, w, h, rand() < 0.6 ? Material.Dirt : Material.Rock);
  }
  fill(level, 0, 300, 480, 20);
  // Keep the air above each pad clear.
  fill(level, 16, 250, 60, 50, Material.Empty);
  fill(level, 396, 250, 60, 50, Material.Empty);
  return level;
}

function pilot(seed: number) {
  const rand = random(seed);
  const held = [input(), input()];
  return (): ShipInput[] => {
    held.forEach((_, i) => {
      if (rand() > 0.05) return;
      held[i] = input({
        turn: rand() * 2 - 1,
        heading: rand() < 0.2 ? rand() * 7 - 3.5 : null,
        thrust: rand() < 0.6,
        fire: rand() < 0.4,
        bomb: rand() < 0.2,
      });
    });
    return held;
  };
}

test('same seed and inputs give the same world all the way through', () => {
  const start = () => ({ world: createWorld(messy(3), 7), next: pilot(11) });
  const a = start();
  const b = start();
  const seen = new Set<string>();
  // Turrets soon get shot in random play; these last, so that their aim is compared too.
  for (const { world } of [a, b]) for (const t of world.turrets) t.hp = 1e9;
  for (let i = 1; i <= 1500; i++) {
    stepWorld(a.world, a.next());
    stepWorld(b.world, b.next());
    // Everything but the level, every step: a difference can heal before the end.
    expect({ ...b.world, level: null }, `step ${i}`).toEqual({ ...a.world, level: null });
    if (i % 300 === 0) expect(b.world.level).toEqual(a.world.level);
    for (const e of a.world.events) seen.add(e.type === 'shot' ? `${e.kind} shot` : e.type);
  }
  expect([...seen]).toEqual(expect.arrayContaining(['turret shot', 'bump', 'chip', 'plough']));
});

test('random play keeps the invariants and each step is cheap', () => {
  let steps = 0;
  let spent = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const world = createWorld(messy(seed), seed);
    const next = pilot(seed * 13);
    for (let i = 0; i < 4000; i++) {
      // Keep the match from ending so there is always something going on.
      for (const ship of world.ships) ship.kills = 0;
      const inputs = next();
      const before = performance.now();
      stepWorld(world, inputs);
      spent += performance.now() - before;
      steps++;
      const sane =
        world.fragments.length <= FRAGMENT.max &&
        world.fragments.every(
          (f) => [f.x, f.y, f.vx, f.vy].every(Number.isFinite) && f.life > 0 && f.life <= f.span,
        );
      if (!sane) expect.fail(`seed ${seed} step ${i}: bad fragments`);
      for (const s of world.ships) {
        const ok =
          [s.x, s.y, s.vx, s.vy, s.angle].every(Number.isFinite) &&
          s.fuel >= 0 &&
          s.fuel <= SHIP.fuel &&
          s.shield >= 0 &&
          s.shield <= SHIP.shield &&
          s.bombs >= 0 &&
          s.bombs <= SHIP.bombs &&
          (!s.landed || (s.vx === 0 && s.vy === 0)) &&
          (s.landed || s.landedOn === null) &&
          (!s.alive || isFree(world.level.terrain, s.x, s.y, SHIP.radius - 0.05));
        if (!ok) expect.fail(`seed ${seed} step ${i}: ${JSON.stringify(s)}`);
      }
    }
  }
  expect(spent / steps).toBeLessThan(0.5);
});
