/**
 * The bot's way round rock: a coarse grid over the cave as it is now. Dirt counts as rock.
 */
import { raycast, isSolid } from './sim/terrain.ts';
import type { Point, Terrain } from './types.ts';

const CELL = 16;
/**
 * Points that must be empty round a cell's middle for a ship to fit. Across, they take the same
 * columns of a cell from either end, so that both sides of a mirrored map read alike.
 */
const FIT = [-7, -1, 0, 6].flatMap((dx) => [-7, 0, 7].map((dy) => [dx, dy]));
/** How many cells ahead to look for one in plain sight. */
const AHEAD = 8;

/** Whether something `half` wide gets from a to b. */
export function clearLine(terrain: Terrain, a: Point, b: Point, half = 0): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ox = ((a.y - b.y) / length) * half;
  const oy = ((b.x - a.x) / length) * half;
  return (half ? [-1, 1] : [0]).every(
    (side) =>
      raycast(terrain, a.x + ox * side, a.y + oy * side, b.x + ox * side, b.y + oy * side) === null,
  );
}

export interface Route {
  /** Where to head now, to get to the goal the route was made for. */
  next(from: Point): Point;
}

export function planRoute(terrain: Terrain, goal: Point): Route {
  const width = Math.ceil(terrain.width / CELL);
  const height = Math.ceil(terrain.height / CELL);
  const middle = (i: number): Point => ({
    x: ((i % width) + 0.5) * CELL,
    y: (Math.floor(i / width) + 0.5) * CELL,
  });
  const open = Array.from({ length: width * height }, (_, i) => {
    const { x, y } = middle(i);
    return FIT.every(([dx, dy]) => !isSolid(terrain, x + dx!, y + dy!));
  });
  const nearest = (p: Point): number => {
    let best = -1;
    let least = Infinity;
    open.forEach((free, i) => {
      if (!free) return;
      const m = middle(i);
      const d = (m.x - p.x) ** 2 + (m.y - p.y) ** 2;
      if (d < least) [best, least] = [i, d];
    });
    return best;
  };
  const around = (i: number): number[] => {
    const x = i % width;
    const y = Math.floor(i / width);
    const free = (cx: number, cy: number) =>
      cx >= 0 && cy >= 0 && cx < width && cy < height && open[cy * width + cx];
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        // Not across the corner of a rock.
        if ((dx || dy) && free(x + dx, y + dy) && free(x + dx, y) && free(x, y + dy)) {
          out.push((y + dy) * width + x + dx);
        }
      }
    }
    return out;
  };

  /** Steps to the goal from every cell that can reach it. */
  const steps = new Array<number>(open.length).fill(Infinity);
  const queue = [nearest(goal)];
  if (queue[0]! >= 0) steps[queue[0]!] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    for (const n of around(i)) {
      if (steps[n] !== Infinity) continue;
      steps[n] = steps[i]! + 1;
      queue.push(n);
    }
  }

  return {
    next(from) {
      if (clearLine(terrain, from, goal, 9)) return goal;
      let cell = nearest(from);
      if (cell < 0) return goal;
      let aim = middle(cell);
      for (let k = 0; k < AHEAD; k++) {
        const down = around(cell).filter((n) => steps[n]! < steps[cell]!);
        if (down.length === 0) break;
        // Level steps go to the one nearer the goal, not to whichever comes first from the left.
        const off = (i: number) => Math.hypot(middle(i).x - goal.x, middle(i).y - goal.y);
        cell = down.reduce((a, b) => ((steps[b]! - steps[a]! || off(b) - off(a)) < 0 ? b : a));
        const m = middle(cell);
        // The first step is taken whether in sight or not.
        if (k > 0 && !clearLine(terrain, from, m, 8)) break;
        aim = m;
      }
      return aim;
    },
  };
}
