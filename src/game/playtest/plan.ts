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
  // Written out, with no calls inside the loops: this runs over every pixel, twice, per dig.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let v = d[i]!;
      if (d[i - 1]! + 1 < v) v = d[i - 1]! + 1;
      if (d[i - w]! + 1 < v) v = d[i - w]! + 1;
      if (d[i - w - 1]! + 1.414 < v) v = d[i - w - 1]! + 1.414;
      if (d[i - w + 1]! + 1.414 < v) v = d[i - w + 1]! + 1.414;
      d[i] = v;
    }
  }
  for (let y = h - 2; y > 0; y--) {
    for (let x = w - 2; x > 0; x--) {
      const i = y * w + x;
      let v = d[i]!;
      if (d[i + 1]! + 1 < v) v = d[i + 1]! + 1;
      if (d[i + w]! + 1 < v) v = d[i + w]! + 1;
      if (d[i + w + 1]! + 1.414 < v) v = d[i + w + 1]! + 1.414;
      if (d[i + w - 1]! + 1.414 < v) v = d[i + w - 1]! + 1.414;
      d[i] = v;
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

/** The price of each grid cell, kept for as long as its clearance is. */
const priced = new WeakMap<Clearance, Map<number, Float32Array>>();

function prices(c: Clearance, digCost: number): Float32Array {
  const known = priced.get(c) ?? new Map<number, Float32Array>();
  priced.set(c, known);
  const done = known.get(digCost);
  if (done) return done;
  const cols = Math.floor(c.width / CELL);
  const rows = Math.floor(c.height / CELL);
  const price = new Float32Array(cols * rows);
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
  known.set(digCost, price);
  return price;
}

/** A binary heap of grid cells by cost, in arrays so that nothing is allocated per entry. */
function createHeap() {
  let keys = new Float64Array(1024);
  let cells = new Int32Array(1024);
  let size = 0;
  const swap = (a: number, b: number) => {
    const key = keys[a]!;
    const cell = cells[a]!;
    keys[a] = keys[b]!;
    cells[a] = cells[b]!;
    keys[b] = key;
    cells[b] = cell;
  };
  return {
    get size() {
      return size;
    },
    push(key: number, cell: number) {
      if (size === keys.length) {
        const moreKeys = new Float64Array(size * 2);
        const moreCells = new Int32Array(size * 2);
        moreKeys.set(keys);
        moreCells.set(cells);
        [keys, cells] = [moreKeys, moreCells];
      }
      let k = size++;
      keys[k] = key;
      cells[k] = cell;
      while (k > 0) {
        const up = (k - 1) >> 1;
        if (keys[up]! <= keys[k]!) break;
        swap(up, k);
        k = up;
      }
    },
    pop(): number {
      const top = cells[0]!;
      size -= 1;
      keys[0] = keys[size]!;
      cells[0] = cells[size]!;
      for (let k = 0; ;) {
        let m = k;
        const left = 2 * k + 1;
        if (left < size && keys[left]! < keys[m]!) m = left;
        if (left + 1 < size && keys[left + 1]! < keys[m]!) m = left + 1;
        if (m === k) return top;
        swap(m, k);
        k = m;
      }
    },
  };
}

/**
 * Shortest comfortable way from `from` to `to`. Dirt may be crossed at `digCost` times the
 * price (it will have to be shot away); pass Infinity to forbid digging.
 */
export function findPath(c: Clearance, from: Point, to: Point, digCost: number): Path | null {
  const cols = Math.floor(c.width / CELL);
  const rows = Math.floor(c.height / CELL);
  const n = cols * rows;
  const price = prices(c, digCost);
  const node = (p: Point) => Math.floor(p.y / CELL) * cols + Math.floor(p.x / CELL);
  const start = node(from);
  const goal = node(to);
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const heap = createHeap();
  const h = (i: number) =>
    Math.hypot((i % cols) - (goal % cols), ((i / cols) | 0) - ((goal / cols) | 0));
  g[start] = 0;
  heap.push(h(start), start);
  const closed = new Uint8Array(n);
  while (heap.size > 0) {
    const i = heap.pop();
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
        heap.push(cost + h(j), j);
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
