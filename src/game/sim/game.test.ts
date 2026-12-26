import { expect, test } from 'vitest';
import { DUEL_KILLS, SHIP, SOLO_LIVES } from '../config.ts';
import { Material, type Level } from '../types.ts';
import { createWorld, digCircle, materialAt } from './index.ts';
import { box, fill, padLevel, place, run } from './testing.ts';

test('starts landed, lifts off with thrust, lands again without harm', () => {
  const world = createWorld(padLevel());
  const ship = world.ships[0]!;
  expect(ship.landedOn).toBe(0);
  run(world, 60, { turn: 1 });
  expect([ship.angle, ship.y, ship.landedOn]).toEqual([0, 243, 0]);
  run(world, 20, { thrust: true });
  expect(ship.landedOn).toBeNull();
  expect(ship.y).toBeLessThan(243);

  place(world, 124, 230, 0, 45).angle = 0.4;
  const events = run(world, 30);
  expect(events.filter((e) => e.type === 'land')).toHaveLength(1);
  expect(events.some((e) => e.type === 'bump')).toBe(false);
  expect([ship.y, ship.vy, ship.shield]).toEqual([243, 0, SHIP.shield]);
  expect(ship.angle).toBe(0);
});

test('touching down tilted or fast is not a landing', () => {
  const tilted = createWorld(padLevel());
  place(tilted, 124, 240, 0, 20).angle = 1;
  // It gets up by itself later; see landing.test.ts.
  run(tilted, 12);
  expect(tilted.ships[0]!.landedOn).toBeNull();
  const fast = createWorld(padLevel());
  place(fast, 124, 236, 0, 90);
  run(fast, 6);
  expect(fast.ships[0]!.shield).toBeLessThan(SHIP.shield);
});

test('pads service the ship gradually', () => {
  const world = createWorld(padLevel());
  const ship = world.ships[0]!;
  Object.assign(ship, { fuel: 0, shield: 10, bombs: 0 });
  run(world, 90);
  expect(ship.fuel).toBeCloseTo(18);
  expect(ship.shield).toBeCloseTo(55);
  expect(ship.bombs).toBeCloseTo(1.5);
});

test('pods: pickup, delivery wins, loss returns them', () => {
  const pods = [{ x: 200, y: 100 }];
  const world = createWorld(padLevel({ pods }));
  place(world, 200, 100);
  expect(run(world, 1).some((e) => e.type === 'pickup')).toBe(true);
  expect(world.ships[0]!.cargo).toBe(1);
  place(world, 260, 100);
  world.ships[0]!.shield = 1;
  place(world, 250, 240, 0, 150);
  run(world, 4);
  expect(world.pods[0]).toEqual({ x: 200, y: 100, state: 'waiting', carrier: null });
  run(world, 120);
  expect(world.ships[0]!.alive).toBe(true);
  expect(world.ships[0]!.lives).toBe(SOLO_LIVES - 1);

  place(world, 200, 100);
  run(world, 1);
  place(world, 124, 240, 0, 20);
  const events = run(world, 30);
  expect(events).toContainEqual(expect.objectContaining({ type: 'deliver', count: 1 }));
  expect(world.status).toBe('won');
});

test('neutral pads do not take deliveries', () => {
  const level = padLevel({ pods: [{ x: 200, y: 100 }] });
  level.pads.push({ x: 200, y: 250, width: 48, owner: null });
  const world = createWorld(level);
  place(world, 200, 100);
  run(world, 1);
  place(world, 224, 240, 0, 20);
  run(world, 30);
  expect(world.ships[0]!.landedOn).toBe(1);
  expect(world.ships[0]!.cargo).toBe(1);
});

test('solo is lost after the last ship, and the world keeps running', () => {
  const world = createWorld(padLevel());
  const events = [];
  for (let i = 0; i < SOLO_LIVES; i++) {
    place(world, 250, 230, 0, 230).shield = 1;
    events.push(...run(world, 110));
  }
  expect(world.status).toBe('lost');
  expect(events.filter((e) => e.type === 'end')).toHaveLength(1);
  expect(events.filter((e) => e.type === 'respawn')).toHaveLength(SOLO_LIVES - 1);
  const tick = world.tick;
  run(world, 10);
  expect(world.tick).toBe(tick + 10);
});

test('digging removes dirt only and records a clamped rect', () => {
  const level = box(50, 50);
  fill(level, 0, 0, 25, 50, Material.Dirt);
  fill(level, 25, 0, 25, 50, Material.Rock);
  const t = level.terrain;
  expect(digCircle(t, 25, 2, 6)).toBe(true);
  expect(materialAt(t, 22, 2)).toBe(Material.Empty);
  expect(materialAt(t, 27, 2)).toBe(Material.Rock);
  expect(t.dirty).toHaveLength(1);
  expect(t.dirty[0]!.y).toBe(0);
  expect(digCircle(t, 40, 25, 6)).toBe(false);
  expect(t.dirty).toHaveLength(1);
  expect(materialAt(t, -1, 0)).toBe(Material.Rock);
  expect(materialAt(t, 0, 50)).toBe(Material.Rock);
});

function turretLevel(mount: Material = Material.Rock): Level {
  const level = box(300, 300, { turrets: [{ x: 150, y: 242, angle: 0 }] });
  fill(level, 0, 250, 300, 50, mount);
  return level;
}

test('turrets need line of sight and a delay before the first shot', () => {
  const open = createWorld(turretLevel());
  place(open, 150, 150);
  open.level.gravity = 0;
  expect(run(open, 30)).toHaveLength(0);
  expect(run(open, 60).some((e) => e.type === 'shot')).toBe(true);
  expect(run(open, 120).some((e) => e.type === 'shipHit')).toBe(true);

  const level = turretLevel();
  level.gravity = 0;
  fill(level, 100, 200, 100, 1);
  const hidden = createWorld(level);
  place(hidden, 150, 150);
  expect(run(hidden, 200)).toHaveLength(0);
});

test('turrets leave landed and graced ships alone', () => {
  const level = padLevel({ turrets: [{ x: 250, y: 242, angle: 0 }] });
  const world = createWorld(level);
  expect(run(world, 200)).toHaveLength(0);
});

test('bullets and bombs destroy turrets', () => {
  const world = createWorld(turretLevel());
  world.level.gravity = 0;
  place(world, 150, 180).angle = Math.PI;
  const events = run(world, 45, { fire: true });
  expect(events.filter((e) => e.type === 'turretLost')).toHaveLength(1);
  expect(world.turrets).toHaveLength(0);

  const bombed = createWorld(turretLevel());
  place(bombed, 150, 180);
  expect(run(bombed, 90, { bomb: true }).some((e) => e.type === 'turretLost')).toBe(true);
});

test('a turret falls when its dirt is dug away', () => {
  const world = createWorld(turretLevel(Material.Dirt));
  world.turrets[0]!.hp = 1e9;
  place(world, 150, 180);
  const events = run(world, 90, { bomb: true });
  expect(events.some((e) => e.type === 'impact' && e.dug)).toBe(true);
  expect(events.some((e) => e.type === 'turretLost')).toBe(true);
});

test('own bomb hurts', () => {
  const level = box();
  fill(level, 0, 200, 300, 100);
  const world = createWorld(level);
  place(world, 150, 185);
  run(world, 1, { bomb: true });
  run(world, 10);
  expect(world.ships[0]!.shield).toBeLessThan(SHIP.shield);
});

function arena(): Level {
  const level = box(400, 300, {
    mode: 'duel',
    pads: [
      { x: 20, y: 250, width: 48, owner: 0 },
      { x: 320, y: 250, width: 48, owner: 1 },
    ],
    starts: [
      { x: 44, y: 243 },
      { x: 344, y: 243 },
    ],
  });
  fill(level, 0, 250, 400, 50);
  return level;
}

test('duel: shots and crashes both score for the opponent', () => {
  const world = createWorld(arena());
  expect(world.ships.map((s) => [s.landedOn, s.lives])).toEqual([
    [0, Infinity],
    [1, Infinity],
  ]);
  place(world, 100, 100, 0, 0, 0).angle = Math.PI / 2;
  place(world, 160, 100, 0, 0, 1).shield = 5;
  run(world, 20, { fire: true });
  expect(world.ships[0]!.kills).toBe(1);

  place(world, 200, 240, 0, 200, 0).shield = 1;
  run(world, 4);
  expect(world.ships[1]!.kills).toBe(1);
});

test('duel: first to the target wins, and scores then freeze', () => {
  const world = createWorld(arena());
  world.ships[0]!.kills = DUEL_KILLS - 1;
  place(world, 200, 240, 0, 200, 1).shield = 1;
  const events = run(world, 4);
  expect(events).toContainEqual({ type: 'end', status: 'won', winner: 0 });
  place(world, 100, 240, 0, 200, 0).shield = 1;
  run(world, 30);
  expect(world.ships[1]!.kills).toBe(0);
  expect(world.ships[0]!.alive).toBe(true);
  expect(world.winner).toBe(0);
});

test('duel ships bounce off each other', () => {
  const world = createWorld(arena());
  place(world, 100, 100, 50, 0, 0);
  place(world, 116, 100, -50, 0, 1);
  run(world, 10);
  expect(world.ships[0]!.vx).toBeLessThan(0);
  expect(world.ships[1]!.vx).toBeGreaterThan(0);
});
