/** Turns level text into terrain and objects. The format is described in DESIGN.md §6. */
import { GRAVITY, SHIP, POD_RADIUS, TILE, TURRET } from '../config.ts';
import { Material } from '../types.ts';
import type { Level, LevelSource, PadDef, Point, Rect, Terrain, TurretDef } from '../types.ts';
import { valueNoise } from './noise.ts';

export const MIN_PAD_TILES = 3;
/** Tiles of empty space a pad needs above every one of its tiles. */
export const PAD_HEADROOM = 2;
/** Thickness of the metal on top of a pad, in pixels. */
export const PAD_SLAB = 5;

const KNOWN = '#+.=-12To';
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
      if (edge && !isWall(char)) {
        errors.push(`${at(col, row)}: the outer border must be rock or dirt`);
      }
      if (char === 'o') pods++;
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

/** Noise added to the smoothed tile field. Fills less than it carves, so passages stay open. */
const MAX_FILL = 0.18;
const MAX_CARVE = 0.3;
const FLOOR_DAMPING = 0.75;

function roughness(x: number, y: number, seed: number): number {
  const n =
    0.24 * valueNoise(x, y, 23, seed) +
    0.16 * valueNoise(x, y, 10, seed + 1) +
    0.07 * valueNoise(x, y, 4.5, seed + 2);
  return Math.max(-MAX_CARVE, Math.min(MAX_FILL, n));
}

/** Material of a tile's text: pads and everything outside the map behave as rock in the field. */
function tileMaterial(char: string): Material {
  if (char === '+') return Material.Dirt;
  return char === '#' || PAD_CHARS.includes(char) ? Material.Rock : Material.Empty;
}

function roughen(rows: readonly string[], seed: number): Terrain {
  const cols = rows[0]?.length ?? 0;
  const width = cols * TILE;
  const height = rows.length * TILE;
  const cells = new Uint8Array(width * height);

  // Tile materials with a one tile rock margin, so lookups never leave the grid.
  const stride = cols + 2;
  const tiles = new Uint8Array(stride * (rows.length + 2)).fill(Material.Rock);
  rows.forEach((line, row) => {
    for (let col = 0; col < cols; col++) {
      tiles[(row + 1) * stride + col + 1] = tileMaterial(line.charAt(col));
    }
  });
  const tile = (col: number, row: number): number => tiles[(row + 1) * stride + col + 1] ?? 2;

  const uniform = (col: number, row: number): boolean => {
    const here = tile(col, row);
    for (let r = Math.max(-1, row - 1); r <= Math.min(rows.length, row + 1); r++) {
      for (let c = Math.max(-1, col - 1); c <= Math.min(cols, col + 1); c++) {
        if (tile(c, r) !== here) return false;
      }
    }
    return true;
  };

  const pixel = (x: number, y: number): Material => {
    // Bilinear blend of the four nearest tile centres: rounds every corner.
    const gx = (x + 0.5) / TILE - 0.5;
    const gy = (y + 0.5) / TILE - 0.5;
    const col = Math.floor(gx);
    const row = Math.floor(gy);
    const fx = gx - col;
    const fy = gy - row;
    const a = tile(col, row);
    const b = tile(col + 1, row);
    const c = tile(col, row + 1);
    const d = tile(col + 1, row + 1);
    const wa = (1 - fx) * (1 - fy);
    const wb = fx * (1 - fy);
    const wc = (1 - fx) * fy;
    const wd = fx * fy;
    const solid = (a && wa) + (b && wb) + (c && wc) + (d && wd);
    // Floors are roughened much less than walls, so that flat ground can be landed on.
    const floor = Math.max(0, (c ? 1 : 0) + (d ? 1 : 0) - (a ? 1 : 0) - (b ? 1 : 0)) / 2;
    const noise = roughness(x, y, seed) * (1 - FLOOR_DAMPING * floor);
    if (solid === 0 || solid + noise <= 0.5) return Material.Empty;

    // The dirt/rock boundary gets a wobble of its own.
    const dirt =
      (a === Material.Dirt ? wa : 0) +
      (b === Material.Dirt ? wb : 0) +
      (c === Material.Dirt ? wc : 0) +
      (d === Material.Dirt ? wd : 0);
    const wobble = 0.5 * valueNoise(x, y, 14, seed + 3) + 0.16 * valueNoise(x, y, 6, seed + 4);
    return dirt / solid + wobble > 0.5 ? Material.Dirt : Material.Rock;
  };

  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < cols; col++) {
      const flat = uniform(col, row);
      for (let y = row * TILE; y < (row + 1) * TILE; y++) {
        if (flat) {
          cells.fill(tile(col, row), y * width + col * TILE, y * width + (col + 1) * TILE);
        } else {
          for (let x = col * TILE; x < (col + 1) * TILE; x++) cells[y * width + x] = pixel(x, y);
        }
      }
    }
  }
  return { width, height, cells, dirty: [] };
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
  const terrain = roughen(rows, seed);
  const turrets: TurretDef[] = [];
  const pods: Point[] = [];
  /** Kept exactly as written: air first, then the walls that must be there. */
  const air: Rect[] = [];
  const walls: { rect: Rect; material: Material }[] = [];
  const wallMaterial = (col: number, row: number): Material =>
    charAt(rows, col, row) === '+' ? Material.Dirt : Material.Rock;

  rows.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const char = line.charAt(col);
      if (char !== 'T' && char !== 'o') continue;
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
        if (floor && isWall(charAt(rows, col, row + 1))) {
          pods.push({ x, y: (row + 1) * TILE - POD_RADIUS });
          walls.push({
            rect: strip(col, row, floor, POD_FLOOR),
            material: wallMaterial(col, row + 1),
          });
        } else {
          pods.push({ x, y });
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
      walls.push({
        rect: { x: tx, y: y + PAD_SLAB, w: TILE, h: TILE - PAD_SLAB },
        material: isWall(below) ? wallMaterial(run.col + i, run.row + 1) : Material.Metal,
      });
    }
    walls.push({ rect: { x, y, w, h: PAD_SLAB }, material: Material.Metal });
  }

  for (const rect of air) fillRect(terrain, rect, Material.Empty);
  for (const wall of walls) fillRect(terrain, wall.rect, wall.material);

  return {
    id: source.id,
    name: source.name,
    brief: source.brief,
    mode,
    gravity: source.gravity ?? GRAVITY,
    terrain,
    pads,
    starts,
    turrets,
    pods,
  };
}
