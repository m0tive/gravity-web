/** The bits an explosion throws out, and the pits they leave. */
import { DT, FRAGMENT, PAD_SLAB } from '../config.ts';
import { Material, type Fragment, type World } from '../types.ts';
import { generator, mixFloat, mixInt } from './bits.ts';
import { cos, hypot, sin, TAU } from './math.ts';
import { digCircle, isSolid, materialAt, raycast } from './terrain.ts';
import { dropUnmountedTurrets } from './turrets.ts';

/** How far into the struck cell the middle of a pit lies. */
const BITE = 0.9;
/** A second, smaller bite beside the first makes a pit ragged: its size as a share of the first. */
const NICK = 0.7;

/**
 * Random numbers for one explosion or pit, from when and where it happens. Nothing is shared, so
 * the order in which things are handled changes nothing.
 */
function randomAt(world: World, ...place: number[]): () => number {
  return generator(place.reduce(mixFloat, mixInt(world.rng, world.tick)));
}

const between = (random: () => number, [lo, hi]: readonly [number, number]) =>
  lo + random() * (hi - lo);

/** Throws a burst out all round from (x, y), carrying some of the velocity (vx, vy). */
export function throwFragments(
  world: World,
  source: 'ship' | 'turret' | 'bomb',
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): void {
  const random = randomAt(world, x, y, vx, vy);
  const [least, most] = FRAGMENT[source];
  const count = least + Math.floor(random() * (most - least + 1));
  const room = Math.min(count, FRAGMENT.max - world.fragments.length);
  for (let i = 0; i < room; i++) {
    // One to each slice of the circle, so that no side is left out by chance.
    const a = ((i + random()) / room) * TAU;
    const speed = between(random, FRAGMENT.speed);
    const life = between(random, FRAGMENT.life);
    world.fragments.push({
      x,
      y,
      prevX: x,
      prevY: y,
      vx: vx * FRAGMENT.inherit + sin(a) * speed,
      vy: vy * FRAGMENT.inherit - cos(a) * speed,
      life,
      span: life,
      size: random() < FRAGMENT.big ? 2 : 1,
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

/** A fragment's pit, waiting to be dug. */
interface Pit {
  x: number;
  y: number;
  /** The middle of each of its two bites, and the size of the first. */
  cx: number;
  cy: number;
  nx: number;
  ny: number;
  radius: number;
}

/** Flies a fragment for one step. False once it has burnt out or hit something. */
function fly(world: World, f: Fragment, pits: Pit[]): boolean {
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
  const speed = hypot(f.vx, f.vy) || 1;
  const ux = f.vx / speed;
  const uy = f.vy / speed;
  const x = f.x + (x1 - f.x) * t;
  const y = f.y + (y1 - f.y) * t;
  // Rock and steel only stop it.
  if (materialAt(terrain, x + ux * 0.01, y + uy * 0.01) !== Material.Dirt) return false;
  const random = randomAt(world, f.x, f.y, f.vx, f.vy);
  const radius = between(random, FRAGMENT.pit);
  const cx = x + ux * BITE;
  const cy = y + uy * BITE;
  const side = (random() < 0.5 ? -1 : 1) * radius;
  pits.push({ x, y, cx, cy, nx: cx - uy * side, ny: cy + ux * side, radius });
  return false;
}

/** All fragments meet the same ground; the pits are dug once all have flown. */
export function stepFragments(world: World): void {
  if (world.fragments.length === 0) return;
  const pits: Pit[] = [];
  world.fragments = world.fragments.filter((f) => fly(world, f, pits));
  const terrain = world.level.terrain;
  let dug = false;
  for (const { x, y, cx, cy, nx, ny, radius } of pits) {
    const pit = digCircle(terrain, cx, cy, radius);
    const nick = digCircle(terrain, nx, ny, radius * NICK);
    if (!pit && !nick) continue;
    dug = true;
    world.events.push({ type: 'chip', x, y });
  }
  // Once for all the pits of this step. A turret that falls throws fragments of its own.
  if (dug) dropUnmountedTurrets(world);
}
