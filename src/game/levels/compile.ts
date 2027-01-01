/** Turns level text into terrain and objects. The format is described in DESIGN.md §6. */
import { GRAVITY, PAD_SLAB, SHIP, POD_RADIUS, TILE, TURRET } from '../config.ts';
import { Material } from '../types.ts';
import type {
  Level,
  LevelSource,
  PadDef,
  PodDef,
  Point,
  Rect,
  Terrain,
  TurretDef,
} from '../types.ts';
import { valueNoise } from './noise.ts';

export const MIN_PAD_TILES = 3;
/** Tiles of empty space a pad needs above every one of its tiles. */
export const PAD_HEADROOM = 2;

const KNOWN = '#+.=-12ToO';
const PAD_CHARS = '=-12';
/** Pixels of wall kept exact behind a turret, and of floor under a pod. */
const TURRET_MOUNT = 6;
const POD_FLOOR = 4;

interface Mount {
  dx: number;
  dy: number;
  angle: number;
}

/** In order of preference: floor, ceiling, left wall, right wall. */
const MOUNTS: readonly Mount[] = [
  { dx: 0, dy: 1, angle: 0 },
  { dx: 0, dy: -1, angle: Math.PI },
  { dx: -1, dy: 0, angle: Math.PI / 2 },
  { dx: 1, dy: 0, angle: -Math.PI / 2 },
];

interface PadRun {
  char: string;
  col: number;
  row: number;
  length: number;
}

function charAt(rows: readonly string[], col: number, row: number): string {
  return rows[row]?.[col] ?? '#';
}

function isWall(char: string): boolean {
  return char === '#' || char === '+';
}

function findMount(rows: readonly string[], col: number, row: number): Mount | undefined {
  return MOUNTS.find((m) => isWall(charAt(rows, col + m.dx, row + m.dy)));
}

function findPads(rows: readonly string[]): PadRun[] {
  const pads: PadRun[] = [];
  rows.forEach((line, row) => {
    for (let col = 0; col < line.length;) {
      const char = line.charAt(col);
      let end = col + 1;
      if (PAD_CHARS.includes(char)) {
        while (line.charAt(end) === char) end++;
        pads.push({ char, col, row, length: end - col });
      }
      col = end;
    }
  });
  return pads;
}

/** Everything wrong with a level, one readable message each. Rows and columns count from 1. */
export function validateLevel(source: LevelSource): string[] {
  const { rows, mode } = source;
  const first = rows[0];
  if (first === undefined || first.length === 0) return ['the level has no rows'];

  const errors: string[] = [];
  const at = (col: number, row: number) => `row ${row + 1}, column ${col + 1}`;
  const width = first.length;

  rows.forEach((line, row) => {
    if (line.length !== width) {
      errors.push(`row ${row + 1}: is ${line.length} wide, but row 1 is ${width}`);
    }
  });
  if (errors.length > 0) return errors;

  let pods = 0;
  rows.forEach((line, row) => {
    for (let col = 0; col < width; col++) {
      const char = line.charAt(col);
      if (!KNOWN.includes(char)) errors.push(`${at(col, row)}: unknown character '${char}'`);
      const edge = row === 0 || col === 0 || row === rows.length - 1 || col === width - 1;
      if (edge && char !== '#') errors.push(`${at(col, row)}: the outer border must be rock '#'`);
      if (char === 'o' || char === 'O') pods++;
      if (char === 'T' && !findMount(rows, col, row)) {
        errors.push(`${at(col, row)}: turret has no rock or dirt beside it`);
      }
    }
  });

  const pads = findPads(rows);
  for (const pad of pads) {
    if (pad.length < MIN_PAD_TILES) {
      errors.push(`${at(pad.col, pad.row)}: pad is shorter than ${MIN_PAD_TILES} tiles`);
    }
    for (let col = pad.col; col < pad.col + pad.length; col++) {
      for (let up = 1; up <= PAD_HEADROOM; up++) {
        if (charAt(rows, col, pad.row - up) !== '.') {
          errors.push(
            `${at(col, pad.row)}: pad needs ${PAD_HEADROOM} empty tiles above it, row ${pad.row - up + 1} is blocked`,
          );
          break;
        }
      }
    }
  }

  const count = (char: string) => pads.filter((p) => p.char === char).length;
  if (mode === 'solo') {
    if (count('=') !== 1)
      errors.push(`a solo level needs exactly one home pad '=', found ${count('=')}`);
    if (count('1') + count('2') > 0)
      errors.push(`duel pads '1' and '2' do not belong in a solo level`);
    if (pods === 0) errors.push('a solo level needs at least one pod');
  } else {
    for (const digit of ['1', '2']) {
      if (count(digit) !== 1) {
        errors.push(`a duel level needs exactly one pad '${digit}', found ${count(digit)}`);
      }
    }
    if (count('=') > 0) errors.push(`home pads '=' do not belong in a duel level`);
  }
  return errors;
}

/** Noise added to the smoothed dirt field. Fills less than it carves, so passages stay open. */
const MAX_FILL = 0.12;
const MAX_CARVE = 0.2;
/** How much of that noise floors lose, so that flat ground can be landed on. */
const FLOOR_DAMPING = 0.75;
/** Loose clumps of dirt, or holes in it, smaller than this many pixels are tidied away. */
const SPECK = 120;

function roughness(x: number, y: number, seed: number): number {
  const n = 0.2 * valueNoise(x, y, 26, seed) + 0.07 * valueNoise(x, y, 11, seed + 1);
  return Math.max(-MAX_CARVE, Math.min(MAX_FILL, n));
}

/** Weights of a quadratic B-spline at offset `t` (-0.5 to 0.5) from the middle tile. */
function spline(t: number): [number, number, number] {
  return [0.5 * (0.5 - t) * (0.5 - t), 0.75 - t * t, 0.5 * (0.5 + t) * (0.5 + t)];
}

/**
 * What fills a whole tile, given it and its eight neighbours row by row, or null if a rough edge
 * between dirt and air runs through it.
 */
function flatMaterial(around: readonly Material[]): Material | null {
  if (around[4] === Material.Rock) return Material.Rock;
  if (!around.includes(Material.Dirt)) return Material.Empty;
  if (!around.includes(Material.Empty)) return Material.Dirt;
  return null;
}

/**
 * Rock is built: square blocks exactly on the tile grid. Dirt is soft: the dirt tiles are
 * blurred into round blobs, which fill into any block they touch.
 */
function shape(rows: readonly string[], seed: number): Terrain {
  const cols = rows[0]?.length ?? 0;
  const width = cols * TILE;
  const height = rows.length * TILE;
  const cells = new Uint8Array(width * height);

  /** What a tile is in the field. A pad counts only when it rests on something. */
  const tile = (col: number, row: number): Material => {
    const char = charAt(rows, col, row);
    if (char === '+') return Material.Dirt;
    if (char === '#') return Material.Rock;
    if (PAD_CHARS.includes(char) && isWall(charAt(rows, col, row + 1))) return Material.Rock;
    return Material.Empty;
  };

  const around = new Array<Material>(9);
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < cols; col++) {
      for (let i = 0; i < 9; i++) around[i] = tile(col + (i % 3) - 1, row + Math.floor(i / 3) - 1);
      const flat = flatMaterial(around);
      for (let y = row * TILE; y < (row + 1) * TILE; y++) {
        if (flat !== null) {
          cells.fill(flat, y * width + col * TILE, y * width + (col + 1) * TILE);
          continue;
        }
        const wy = spline((y + 0.5) / TILE - row - 0.5);
        for (let x = col * TILE; x < (col + 1) * TILE; x++) {
          const wx = spline((x + 0.5) / TILE - col - 0.5);
          let solid = 0;
          let slope = 0;
          for (let i = 0; i < 9; i++) {
            if (around[i] === Material.Empty) continue;
            const w = (wx[i % 3] ?? 0) * (wy[Math.floor(i / 3)] ?? 0);
            solid += w;
            slope += i >= 6 ? 1 : i < 3 ? -1 : 0;
          }
          const floor = Math.max(0, slope) / 3;
          const noise = roughness(x, y, seed) * (1 - FLOOR_DAMPING * floor);
          if (solid > 0 && solid + noise > 0.5) cells[y * width + x] = Material.Dirt;
        }
      }
    }
  }
  tidy(cells, width, Material.Dirt, Material.Empty);
  tidy(cells, width, Material.Empty, Material.Dirt);
  return { width, height, cells, dirty: [] };
}

/** Turns every patch of `from` smaller than SPECK, touching no rock, into `to`. */
function tidy(cells: Uint8Array, width: number, from: Material, to: Material): void {
  const seen = new Uint8Array(cells.length);
  /** The patch being walked: one typed array for all of them, as this is most of compiling. */
  const patch = new Int32Array(cells.length);
  const steps = [-1, 1, -width, width];
  for (let start = 0; start < cells.length; start++) {
    if (seen[start] || cells[start] !== from) continue;
    seen[start] = 1;
    patch[0] = start;
    let size = 1;
    let anchored = false;
    for (let k = 0; k < size; k++) {
      const i = patch[k]!;
      for (let s = 0; s < 4; s++) {
        const j = i + steps[s]!;
        const cell = cells[j];
        if (cell === Material.Rock) anchored ||= from === Material.Dirt;
        if (cell !== from || seen[j]) continue;
        seen[j] = 1;
        patch[size++] = j;
      }
    }
    if (!anchored && size < SPECK) for (let k = 0; k < size; k++) cells[patch[k]!] = to;
  }
}

function fillRect(terrain: Terrain, rect: Rect, material: Material): void {
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    const start = y * terrain.width + rect.x;
    terrain.cells.fill(material, start, start + rect.w);
  }
}

/** The strip of depth `depth` along the side of tile (col, row) that faces `mount`. */
function strip(col: number, row: number, mount: Mount, depth: number): Rect {
  const x = col * TILE;
  const y = row * TILE;
  if (mount.dy !== 0) {
    return { x, y: mount.dy > 0 ? y + TILE : y - depth, w: TILE, h: depth };
  }
  return { x: mount.dx > 0 ? x + TILE : x - depth, y, w: depth, h: TILE };
}

/** Compiles a level into fresh objects. Throws if the level is not valid. */
export function compileLevel(source: LevelSource): Level {
  const errors = validateLevel(source);
  if (errors.length > 0) {
    throw new Error(`Bad level '${source.id}': ${errors.join('; ')}`);
  }

  const { rows, seed, mode } = source;
  const terrain = shape(rows, seed);
  const turrets: TurretDef[] = [];
  const pods: PodDef[] = [];
  /** Kept exactly as written: air first, then the walls that must be there. */
  const air: Rect[] = [];
  const walls: { rect: Rect; material: Material }[] = [];
  const wallMaterial = (col: number, row: number): Material =>
    charAt(rows, col, row) === '+' ? Material.Dirt : Material.Rock;

  rows.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const char = line.charAt(col);
      if (char !== 'T' && char !== 'o' && char !== 'O') continue;
      const x = col * TILE + TILE / 2;
      const y = row * TILE + TILE / 2;
      air.push({ x: col * TILE, y: row * TILE, w: TILE, h: TILE });
      if (char === 'T') {
        const mount = findMount(rows, col, row);
        if (!mount) continue;
        const off = TILE / 2 - TURRET.radius;
        turrets.push({ x: x + mount.dx * off, y: y + mount.dy * off, angle: mount.angle });
        walls.push({
          rect: strip(col, row, mount, TURRET_MOUNT),
          material: wallMaterial(col + mount.dx, row + mount.dy),
        });
      } else {
        const floor = MOUNTS[0];
        const heavy = char === 'O' ? { heavy: true } : {};
        if (floor && isWall(charAt(rows, col, row + 1))) {
          pods.push({ x, y: (row + 1) * TILE - POD_RADIUS, ...heavy });
          walls.push({
            rect: strip(col, row, floor, POD_FLOOR),
            material: wallMaterial(col, row + 1),
          });
        } else {
          pods.push({ x, y, ...heavy });
        }
      }
    }
  });

  const pads: PadDef[] = [];
  const runs = findPads(rows);
  // Owned pads first, in player order, then the neutral ones.
  const order = (char: string) => (char === '-' ? 2 : char === '2' ? 1 : 0);
  runs.sort((a, b) => order(a.char) - order(b.char));
  const starts: Point[] = [];
  for (const run of runs) {
    const x = run.col * TILE;
    const y = run.row * TILE;
    const w = run.length * TILE;
    const owner = run.char === '-' ? null : run.char === '2' ? 1 : 0;
    pads.push({ x, y, width: w, owner });
    if (owner !== null) starts[owner] = { x: x + w / 2, y: y - SHIP.radius };
    air.push({ x, y: y - PAD_HEADROOM * TILE, w, h: PAD_HEADROOM * TILE });
    for (let i = 0; i < run.length; i++) {
      const below = charAt(rows, run.col + i, run.row + 1);
      const tx = x + i * TILE;
      // Over a drop the pad is a bare girder; otherwise what is below comes up to meet it.
      if (!isWall(below)) continue;
      walls.push({
        rect: { x: tx, y: y + PAD_SLAB, w: TILE, h: TILE - PAD_SLAB },
        material: wallMaterial(run.col + i, run.row + 1),
      });
    }
    walls.push({ rect: { x, y, w, h: PAD_SLAB }, material: Material.Metal });
  }

  for (const rect of air) fillRect(terrain, rect, Material.Empty);
  for (const wall of walls) fillRect(terrain, wall.rect, wall.material);

  const level: Level = {
    id: source.id,
    name: source.name,
    brief: source.brief,
    mode,
    gravity: source.gravity ?? GRAVITY,
    theme: source.theme ?? 'alien',
    terrain,
    pads,
    starts,
    turrets,
    pods,
    crates: (source.crates ?? []).map((c) => ({ x: (c.x + 0.5) * TILE, y: (c.y + 0.5) * TILE })),
  };
  if (source.mirror) mirror(level);
  return level;
}

/**
 * Makes the right half the left half seen in a mirror, pixel for pixel, with everything on it.
 * The pads and start of team 0 become those of team 1.
 */
function mirror(level: Level): void {
  const { width, height, cells } = level.terrain;
  const half = width / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < half; x++) cells[y * width + width - 1 - x] = cells[y * width + x]!;
  }
  const left = <T extends Point>(list: readonly T[]) => list.filter((item) => item.x < half);
  const flip = <T extends Point>(item: T): T => ({ ...item, x: width - item.x });
  const pads = level.pads.filter((pad) => pad.x + pad.width <= half);
  // A pad across the middle, centred on it, is its own reflection.
  const middle = level.pads.filter((pad) => pad.x < half && pad.x + pad.width / 2 === half);
  level.pads = [
    ...pads,
    ...pads.map((pad) => ({
      ...pad,
      x: width - pad.x - pad.width,
      owner: pad.owner === null ? null : 1 - pad.owner,
    })),
    ...middle,
  ];
  level.pods = [...left(level.pods), ...left(level.pods).map(flip)];
  level.crates = [
    ...left(level.crates),
    ...left(level.crates).map(flip),
    ...level.crates.filter((crate) => crate.x === half),
  ];
  level.turrets = [
    ...left(level.turrets),
    ...left(level.turrets).map((t) => ({ ...flip(t), angle: -t.angle })),
  ];
  const start = level.starts[0];
  if (start) level.starts = [start, flip(start)];
}
