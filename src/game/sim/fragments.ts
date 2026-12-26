/** The bits an explosion throws out, and the pits they leave. */
import { DT, FRAGMENT, PAD_SLAB } from '../config.ts';
import { Material, type Fragment, type World } from '../types.ts';
import { TAU } from './math.ts';
import { digCircle, isSolid, materialAt, raycast } from './terrain.ts';
import { dropUnmountedTurrets } from './turrets.ts';

/** How far into the struck cell the middle of a pit lies. */
const BITE = 0.9;
/** A second, smaller bite beside the first makes a pit ragged: its size as a share of the first. */
const NICK = 0.7;

/** The next number in [0, 1) from the world's own generator (mulberry32). */
function random(world: World): number {
  world.rng = (world.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(world.rng ^ (world.rng >>> 15), world.rng | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}

const between = (world: World, [lo, hi]: readonly [number, number]) =>
  lo + random(world) * (hi - lo);

/** Throws a burst out all round from (x, y), carrying some of the velocity (vx, vy). */
export function throwFragments(
  world: World,
  source: 'ship' | 'turret' | 'bomb',
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): void {
  const [least, most] = FRAGMENT[source];
  const count = least + Math.floor(random(world) * (most - least + 1));
  const room = Math.min(count, FRAGMENT.max - world.fragments.length);
  for (let i = 0; i < room; i++) {
    // One to each slice of the circle, so that no side is left out by chance.
    const a = ((i + random(world)) / room) * TAU;
    const speed = between(world, FRAGMENT.speed);
    const life = between(world, FRAGMENT.life);
    world.fragments.push({
      x,
      y,
      prevX: x,
      prevY: y,
      vx: vx * FRAGMENT.inherit + Math.sin(a) * speed,
      vy: vy * FRAGMENT.inherit - Math.cos(a) * speed,
      life,
      span: life,
      size: random(world) < FRAGMENT.big ? 2 : 1,
    });
  }
}

/** Solid to a fragment: anything but the lattice of a pad, which it falls through. */
function stops(world: World, x: number, y: number): boolean {
  if (!isSolid(world.level.terrain, x, y)) return false;
  return !world.level.pads.some(
    (pad) => x >= pad.x && x < pad.x + pad.width && y >= pad.y && y < pad.y + PAD_SLAB,
  );
}

/** Flies a fragment for one step. False once it has burnt out or hit something. */
function fly(world: World, f: Fragment): boolean {
  f.life -= DT;
  if (f.life <= 0) return false;
  f.vy += world.level.gravity * DT;
  const terrain = world.level.terrain;
  const x1 = f.x + f.vx * DT;
  const y1 = f.y + f.vy * DT;
  const t = raycast(terrain, f.x, f.y, x1, y1, (cx, cy) => stops(world, cx, cy));
  if (t === null) {
    f.x = x1;
    f.y = y1;
    return true;
  }
  const speed = Math.hypot(f.vx, f.vy) || 1;
  const ux = f.vx / speed;
  const uy = f.vy / speed;
  const x = f.x + (x1 - f.x) * t;
  const y = f.y + (y1 - f.y) * t;
  // Rock and steel only stop it.
  if (materialAt(terrain, x + ux * 0.01, y + uy * 0.01) !== Material.Dirt) return false;
  const radius = between(world, FRAGMENT.pit);
  const cx = x + ux * BITE;
  const cy = y + uy * BITE;
  const side = (random(world) < 0.5 ? -1 : 1) * radius;
  const pit = digCircle(terrain, cx, cy, radius);
  const nick = digCircle(terrain, cx - uy * side, cy + ux * side, radius * NICK);
  if (pit || nick) world.events.push({ type: 'chip', x, y });
  return false;
}

export function stepFragments(world: World): void {
  if (world.fragments.length === 0) return;
  const before = world.events.length;
  world.fragments = world.fragments.filter((f) => fly(world, f));
  // Once for all the pits of this step. A turret that falls throws fragments of its own.
  if (world.events.length > before) dropUnmountedTurrets(world);
}
