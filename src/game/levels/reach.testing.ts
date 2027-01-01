/** Where a circle can fly to in a level: shared by the level tests. */
import { Material, type Point, type Terrain } from '../types.ts';

/** Grid step of the flood fill, in pixels. */
export const STEP = 2;

export function cellAt(t: Terrain, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= t.width || y >= t.height) return Material.Rock;
  return t.cells[y * t.width + x] ?? Material.Rock;
}

/** Offsets of the pixels whose centres lie within `radius` of a pixel corner. */
export function disc(radius: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (let y = -radius; y < radius; y++) {
    for (let x = -radius; x < radius; x++) {
      if ((x + 0.5) ** 2 + (y + 0.5) ** 2 <= radius * radius) offsets.push([x, y]);
    }
  }
  return offsets;
}

/** Every position a circle of `radius` can fly to from `start`. */
export function flood(t: Terrain, start: Point, radius: number, digging: boolean): Point[] {
  const whole = disc(radius);
  // One step from a free place, only the rim can meet anything new.
  const rim = whole.filter(([dx, dy]) => Math.hypot(dx + 0.5, dy + 0.5) > radius - STEP);
  const blocks = (m: number) => m !== Material.Empty && !(digging && m === Material.Dirt);
  const free = (x: number, y: number, offsets: readonly [number, number][]) =>
    offsets.every(([dx, dy]) => !blocks(cellAt(t, x + dx, y + dy)));
  const first = { x: Math.round(start.x), y: Math.round(start.y) };
  if (!free(first.x, first.y, whole)) return [];
  const seen = new Set<number>([first.y * t.width + first.x]);
  const reached = [first];
  for (const p of reached) {
    for (const [x, y] of [
      [p.x + STEP, p.y],
      [p.x - STEP, p.y],
      [p.x, p.y + STEP],
      [p.x, p.y - STEP],
    ] as const) {
      const key = y * t.width + x;
      if (seen.has(key)) continue;
      seen.add(key);
      if (free(x, y, rim)) reached.push({ x, y });
    }
  }
  return reached;
}

/**
 * How far it is from a to b for a circle of `radius` flying round everything, or Infinity if it
 * can't: a search on a grid of 4 px, straight and diagonal steps.
 */
export function shortestWay(t: Terrain, a: Point, b: Point, radius: number): number {
  const cell = 4;
  const cols = Math.floor(t.width / cell);
  const offsets = disc(radius);
  const nodeAt = (p: Point) => Math.round(p.y / cell) * cols + Math.round(p.x / cell);
  const known = new Map<number, boolean>();
  const open = (node: number) => {
    let free = known.get(node);
    if (free === undefined) {
      const x = (node % cols) * cell;
      const y = Math.floor(node / cols) * cell;
      free = offsets.every(([dx, dy]) => cellAt(t, x + dx, y + dy) === Material.Empty);
      known.set(node, free);
    }
    return free;
  };
  const goal = nodeAt(b);
  const best = new Map([[nodeAt(a), 0]]);
  /** Nodes to visit, in buckets of one pixel of distance. */
  const queue: number[][] = [[nodeAt(a)]];
  for (let d = 0; d < queue.length; d++) {
    for (const node of queue[d] ?? []) {
      const here = best.get(node)!;
      if (Math.floor(here) !== d) continue;
      if (node === goal) return here;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = node + dy * cols + dx;
          if ((!dx && !dy) || !open(next)) continue;
          const way = here + cell * Math.hypot(dx, dy);
          if (way >= (best.get(next) ?? Infinity)) continue;
          best.set(next, way);
          (queue[Math.floor(way)] ??= []).push(next);
        }
      }
    }
  }
  return Infinity;
}
