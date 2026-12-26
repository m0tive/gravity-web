/** Path finding over the terrain for the autopilot: A* on a coarse grid with ship clearance. */
import { SHIP } from '../config.ts';
import { Material, type Point, type Terrain } from '../types.ts';

const CELL = 4;
/** A path keeps at least this far from anything solid. */
export const MIN_CLEAR = SHIP.radius + 1.5;
const COMFORT = 18;

export interface Clearance {
  /** Distance in px from each terrain pixel to the nearest rock or metal. */
  rock: Float32Array;
  dirt: Float32Array;
  width: number;
  height: number;
}

function distances(terrain: Terrain, wanted: (m: number) => boolean): Float32Array {
  const { width: w, height: h, cells } = terrain;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = wanted(cells[i]!) ? 0 : 1e4;
  const relax = (i: number, j: number, cost: number) => {
    if (d[j]! + cost < d[i]!) d[i] = d[j]! + cost;
  };
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      relax(i, i - 1, 1);
      relax(i, i - w, 1);
      relax(i, i - w - 1, 1.414);
      relax(i, i - w + 1, 1.414);
    }
  }
  for (let y = h - 2; y > 0; y--) {
    for (let x = w - 2; x > 0; x--) {
      const i = y * w + x;
      relax(i, i + 1, 1);
      relax(i, i + w, 1);
      relax(i, i + w + 1, 1.414);
      relax(i, i + w - 1, 1.414);
    }
  }
  return d;
}

/** The last answer for each terrain: recomputing it matters only after something was dug. */
const known = new WeakMap<Terrain, { sum: number; result: Clearance }>();

function checksum({ cells }: Terrain): number {
  const words = new Uint32Array(cells.buffer, cells.byteOffset, cells.byteLength >> 2);
  let sum = 0;
  for (let i = 0; i < words.length; i++) sum = (Math.imul(sum, 31) + words[i]!) | 0;
  return sum;
}

export function clearance(terrain: Terrain): Clearance {
  const sum = checksum(terrain);
  const last = known.get(terrain);
  if (last?.sum === sum) return last.result;
  const result = {
    rock: distances(terrain, (m) => m === Material.Rock || m === Material.Metal),
    dirt: distances(terrain, (m) => m === Material.Dirt),
    width: terrain.width,
    height: terrain.height,
  };
  known.set(terrain, { sum, result });
  return result;
}

export const at = (field: Float32Array, width: number, x: number, y: number): number =>
  field[Math.floor(y) * width + Math.floor(x)] ?? 0;

export interface Path {
  points: Point[];
  length: number;
}

/**
 * Shortest comfortable way from `from` to `to`. Dirt may be crossed at `digCost` times the
 * price (it will have to be shot away); pass Infinity to forbid digging.
 */
export function findPath(c: Clearance, from: Point, to: Point, digCost: number): Path | null {
  const cols = Math.floor(c.width / CELL);
  const rows = Math.floor(c.height / CELL);
  const n = cols * rows;
  const price = new Float32Array(n);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const x = gx * CELL + CELL / 2;
      const y = gy * CELL + CELL / 2;
      const rock = at(c.rock, c.width, x, y);
      const dirt = at(c.dirt, c.width, x, y);
      let p = 0;
      if (rock >= MIN_CLEAR && (dirt >= MIN_CLEAR || digCost < Infinity)) {
        const digging = dirt < MIN_CLEAR;
        const near = Math.max(0, COMFORT - (digging ? rock : Math.min(rock, dirt))) / COMFORT;
        // Digging has its own price; being near the dirt being dug costs nothing extra.
        p = 1 + 4 * near * near + (digging ? digCost - 1 : 0);
      }
      price[gy * cols + gx] = p;
    }
  }
  const node = (p: Point) => Math.floor(p.y / CELL) * cols + Math.floor(p.x / CELL);
  const start = node(from);
  const goal = node(to);
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => {
    let k = heap.push([f, i]) - 1;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (heap[up]![0] <= heap[k]![0]) break;
      [heap[up], heap[k]] = [heap[k]!, heap[up]!];
      k = up;
    }
  };
  const pop = (): number => {
    const top = heap[0]![1];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        let m = k;
        for (const child of [2 * k + 1, 2 * k + 2]) {
          if (child < heap.length && heap[child]![0] < heap[m]![0]) m = child;
        }
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k]!, heap[m]!];
        k = m;
      }
    }
    return top;
  };
  const h = (i: number) =>
    Math.hypot((i % cols) - (goal % cols), ((i / cols) | 0) - ((goal / cols) | 0));
  g[start] = 0;
  push(h(start), start);
  const closed = new Uint8Array(n);
  while (heap.length > 0) {
    const i = pop();
    if (i === goal) break;
    if (closed[i]) continue;
    closed[i] = 1;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = (i % cols) + dx;
        const y = ((i / cols) | 0) + dy;
        if ((!dx && !dy) || x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const j = y * cols + x;
        // The goal may sit close to a wall (a pod on its floor), so it is always enterable.
        const p = j === goal ? price[j] || 3 : price[j]!;
        if (!p) continue;
        const cost = g[i]! + Math.hypot(dx, dy) * p;
        if (cost >= g[j]!) continue;
        g[j] = cost;
        parent[j] = i;
        push(cost + h(j), j);
      }
    }
  }
  if (goal !== start && parent[goal] === -1) return null;
  const points: Point[] = [];
  for (let i = goal; i !== -1; i = parent[i]!) {
    points.push({ x: (i % cols) * CELL + CELL / 2, y: ((i / cols) | 0) * CELL + CELL / 2 });
  }
  points.reverse();
  points.push({ x: to.x, y: to.y });
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return { points, length };
}
