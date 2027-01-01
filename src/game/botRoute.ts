/**
 * The bot's way round what it can't fly through: a coarse grid over the cave as it is now. Rock
 * always bars the way; a speck or crumb of dirt does not. What a gun can see is dear, not barred.
 */
import { TURRET } from './config.ts';
import { materialAt, raycast } from './sim/terrain.ts';
import { Material, type Point, type Terrain, type Turret } from './types.ts';

const CELL = 16;
/**
 * Points that must be empty round a cell's middle for a ship to fit. Across, they take the same
 * columns of a cell from either end, so that both sides of a mirrored map read alike.
 */
const FIT = [-7, -1, 0, 6].flatMap((dx) => [-7, 0, 7].map((dy) => [dx, dy]));
/**
 * Dirt no thicker than this, in px, is flown through: digging costs by the pixel, so what a fight
 * leaves lying about costs next to nothing.
 */
const CRUMB = 5;
/** How many of a cell's `FIT` points may be dirt: one speck or crumb, but not a wall. */
const SPECKS = 1;
/** How many cells ahead to look for one in plain sight. */
const AHEAD = 8;
/** What a step into a gun's sight costs, against 1 for any other. */
const WATCHED = 4;

/** Whether any of the guns could see a ship at p: the sim's own rule (sim/turrets.ts). */
export function watched(terrain: Terrain, turrets: readonly Turret[], p: Point): boolean {
  return turrets.some((gun) => {
    const dx = p.x - gun.x;
    const dy = p.y - gun.y;
    const d = Math.hypot(dx, dy);
    if (d > TURRET.range || dx * Math.sin(gun.angle) - dy * Math.cos(gun.angle) <= 0) return false;
    const muzzle = TURRET.radius + 1;
    const x = gun.x + (dx / d) * muzzle;
    const y = gun.y + (dy / d) * muzzle;
    return d <= muzzle || raycast(terrain, x, y, p.x, p.y) === null;
  });
}

/**
 * How far, in px, from (x0, y0) towards (x1, y1) lies something worth stopping for: rock, metal,
 * or dirt thicker than `CRUMB`. Null if there is nothing.
 */
export function reach(
  terrain: Terrain,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number | null {
  // `raycast`'s walk, written out: this is most of what the bot costs, and a call per cell shows.
  const { width, height, cells } = terrain;
  const dx = x1 - x0;
  const dy = y1 - y0;
  let cx = Math.floor(x0);
  let cy = Math.floor(y0);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const deltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const deltaY = dy === 0 ? Infinity : Math.abs(1 / dy);
  let nextX = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - x0 : x0 - cx) * deltaX;
  let nextY = dy === 0 ? Infinity : (dy > 0 ? cy + 1 - y0 : y0 - cy) * deltaY;
  let dirt = 0;
  let t = 0;
  while (t <= 1) {
    // Outside the map counts as rock, as in `materialAt`.
    const inside = cx >= 0 && cy >= 0 && cx < width && cy < height;
    const material = inside ? cells[cy * width + cx] : Material.Rock;
    if (material === Material.Empty) {
      dirt = 0;
    } else if (material !== Material.Dirt) {
      return t * Math.hypot(dx, dy);
    } else if (++dirt > CRUMB) {
      // Thick dirt begins where the run of it did, not where it grew too long to ignore.
      return Math.max(0, t * Math.hypot(dx, dy) - CRUMB);
    }
    if (nextX < nextY) {
      t = nextX;
      nextX += deltaX;
      cx += stepX;
    } else {
      t = nextY;
      nextY += deltaY;
      cy += stepY;
    }
  }
  return null;
}

/** Whether something `half` wide gets from a to b. */
export function clearLine(terrain: Terrain, a: Point, b: Point, half = 0): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ox = ((a.y - b.y) / length) * half;
  const oy = ((b.x - a.x) / length) * half;
  return (half ? [-1, 1] : [0]).every(
    (side) =>
      reach(terrain, a.x + ox * side, a.y + oy * side, b.x + ox * side, b.y + oy * side) === null,
  );
}

export interface Route {
  /** Where to head now, to get to the goal the route was made for. */
  next(from: Point): Point;
}

export function planRoute(terrain: Terrain, goal: Point, turrets: readonly Turret[] = []): Route {
  const width = Math.ceil(terrain.width / CELL);
  const height = Math.ceil(terrain.height / CELL);
  const middle = (i: number): Point => ({
    x: ((i % width) + 0.5) * CELL,
    y: (Math.floor(i / width) + 0.5) * CELL,
  });
  // Looked at only as the search gets there: a big cave is mostly never asked about.
  const known = new Array<boolean | undefined>(width * height);
  const open = (i: number): boolean => {
    let free = known[i];
    if (free === undefined) {
      const { x, y } = middle(i);
      let specks = 0;
      free = known[i] = FIT.every(([dx, dy]) => {
        const material = materialAt(terrain, x + dx!, y + dy!);
        return material === Material.Empty || (material === Material.Dirt && ++specks <= SPECKS);
      });
    }
    return free;
  };
  /** The open cell nearest to p, or -1: looked for in rings round p, outwards. */
  const nearest = (p: Point): number => {
    const px = Math.max(0, Math.min(width - 1, Math.floor(p.x / CELL)));
    const py = Math.max(0, Math.min(height - 1, Math.floor(p.y / CELL)));
    let best = -1;
    let least = Infinity;
    for (let r = 0; r < Math.max(width, height); r++) {
      for (let y = Math.max(0, py - r); y <= Math.min(height - 1, py + r); y++) {
        // The whole of the ring's top and bottom rows, and the two ends of those between.
        const step = Math.abs(y - py) === r ? 1 : 2 * r;
        for (let x = px - r; x <= px + r; x += step) {
          const i = y * width + x;
          if (x < 0 || x >= width || !open(i)) continue;
          const m = middle(i);
          const d = (m.x - p.x) ** 2 + (m.y - p.y) ** 2;
          if (d < least || (d === least && i < best)) [best, least] = [i, d];
        }
      }
      // Every cell further out is at least this far off.
      if (least < ((r + 0.5) * CELL) ** 2) break;
    }
    return best;
  };
  const free = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && open(y * width + x);
  /** The open neighbours of a cell, of those that are `wanted`. */
  const around = (i: number, wanted: (n: number) => boolean): number[] => {
    const x = i % width;
    const y = (i - x) / width;
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = (y + dy) * width + x + dx;
        // Not across the corner of a rock. Asked whether wanted first, which is far cheaper.
        if ((dx || dy) && wanted(n) && free(x + dx, y + dy) && free(x + dx, y) && free(x, y + dy)) {
          out.push(n);
        }
      }
    }
    return out;
  };

  // Asked once per cell and route: a route is remade about once a second.
  const seen = new Array<boolean | undefined>(width * height);
  const exposed = (i: number): boolean =>
    (seen[i] ??= turrets.length > 0 && watched(terrain, turrets, middle(i)));
  /** Whether the straight way from a to b enters any gun's sight. */
  const crossesSight = (a: Point, b: Point): boolean => {
    const parts = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / CELL);
    for (let k = 1; turrets.length && k <= parts; k++) {
      const at = { x: a.x + ((b.x - a.x) * k) / parts, y: a.y + ((b.y - a.y) * k) / parts };
      if (watched(terrain, turrets, at)) return true;
    }
    return false;
  };

  /** Cost to the goal from each cell, -1 where not (yet) known. */
  const steps = new Int32Array(width * height).fill(-1);
  /**
   * The cells reached, by cost, spread from in that order. The cost is that of the cell stepped
   * into, so the first cost a cell is given is its least.
   */
  const queues: number[][] = [[]];
  const start = nearest(goal);
  if (start >= 0) {
    steps[start] = 0;
    queues[0]!.push(start);
  }
  let cost = 0;
  let head = 0;
  const unknown = (n: number): boolean => steps[n] === -1;
  /** Spreads out from the goal until `cell` is reached, or there is nowhere left to go. */
  const spread = (cell: number): void => {
    while (steps[cell]! < 0 && cost < queues.length) {
      const i = queues[cost]?.[head++];
      if (i === undefined) {
        cost++;
        head = 0;
        continue;
      }
      for (const n of around(i, unknown)) {
        steps[n] = cost + (exposed(n) ? WATCHED : 1);
        (queues[steps[n]] ??= []).push(n);
      }
    }
  };

  return {
    next(from) {
      if (clearLine(terrain, from, goal, 9) && !crossesSight(from, goal)) return goal;
      let cell = nearest(from);
      if (cell < 0) return goal;
      spread(cell);
      let aim = middle(cell);
      for (let k = 0; k < AHEAD; k++) {
        const nearer = (n: number) => steps[n]! >= 0 && steps[n]! < steps[cell]!;
        const down = around(cell, nearer);
        if (down.length === 0) break;
        // Level steps go to the one nearer the goal, not to whichever comes first from the left.
        const off = (i: number) => Math.hypot(middle(i).x - goal.x, middle(i).y - goal.y);
        cell = down.reduce((a, b) => ((steps[b]! - steps[a]! || off(b) - off(a)) < 0 ? b : a));
        const m = middle(cell);
        // The first step is taken whether in sight or not.
        if (k > 0 && !clearLine(terrain, from, m, 8)) break;
        // No cutting a corner through a gun's sight that the way itself goes round.
        if (k > 0 && !exposed(cell) && crossesSight(from, m)) break;
        aim = m;
      }
      return aim;
    },
  };
}
