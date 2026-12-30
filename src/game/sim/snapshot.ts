/**
 * Rewinding, hashing and sending a world, for online play.
 *
 * Call `startRecording` right after `createWorld`: from then on the cells dug are listed, so that
 * digging can be undone without ever copying the grid. Nothing is listed otherwise, so solo pays
 * nothing. The list grows by at most one entry per cell of the map and is never trimmed, since
 * `encodeWorld` needs all of it; so there is nothing to tell to forget old ticks. A save is just
 * dropped when no longer wanted.
 *
 *   saveState(world)            everything but the grid, sharing no objects with the world
 *   restoreState(world, saved)  back to then, ground included; go back only, never forward
 *   hashWorld(world)            32 bits over every number that matters, and the cells dug
 *   encodeWorld / applyWorld    all of it as JSON-safe data, to repair a phone that fell behind
 *
 * `events`, `prev*` and `terrain.dirty` are for the screen only and are not hashed.
 */
import type { Fragment, Pod, Ship, Shot, Turret, World } from '../types.ts';
import { mixFloat, mixInt } from './bits.ts';
import { markDirty, noteDug, undig } from './digLog.ts';

export function startRecording(world: World): void {
  world.level.terrain.log ??= { cells: [], hash: 0 };
}

function dugLog(world: World) {
  const { log } = world.level.terrain;
  if (!log) throw new Error('startRecording was not called');
  return log;
}

/** The moving parts of a world. Every object in it is flat, so one level of copying will do. */
interface Parts {
  tick: number;
  status: World['status'];
  winner: number | null;
  rng: number;
  scores: number[];
  ships: Ship[];
  shots: Shot[];
  turrets: Turret[];
  pods: Pod[];
  fragments: Fragment[];
}

export interface SavedState extends Parts {
  /** How many cells had been dug. */
  dug: number;
}

const copies = <T extends object>(list: readonly T[]): T[] => list.map((item) => ({ ...item }));

function copyParts(from: Parts): Parts {
  const { tick, status, winner, rng } = from;
  return {
    tick,
    status,
    winner,
    rng,
    scores: [...from.scores],
    ships: copies(from.ships),
    shots: copies(from.shots),
    turrets: copies(from.turrets),
    pods: copies(from.pods),
    fragments: copies(from.fragments),
  };
}

export function saveState(world: World): SavedState {
  return { ...copyParts(world), dug: dugLog(world).cells.length };
}

/** Writes parts into a world. Ship objects stay the same ones, so that holding on to one works. */
function writeParts(world: World, parts: Parts): void {
  const { ships, ...rest } = copyParts(parts);
  Object.assign(world, rest);
  ships.forEach((ship, i) => Object.assign(world.ships[i]!, ship));
  world.events = [];
}

export function restoreState(world: World, saved: SavedState): void {
  dugLog(world);
  undig(world.level.terrain, saved.dug);
  writeParts(world, saved);
}

/** Numbers for the words and nulls, for hashing. */
const WORDS = {
  playing: 1,
  won: 2,
  lost: 3,
  bullet: 4,
  bomb: 5,
  turret: 6,
  waiting: 7,
  carried: 8,
  delivered: 9,
};

type Value = number | boolean | keyof typeof WORDS | null;

function mix(h: number, values: readonly Value[]): number {
  for (const v of values) {
    if (v === null) h = mixInt(h, -1);
    else h = mixFloat(h, typeof v === 'string' ? WORDS[v] : Number(v));
  }
  return h;
}

/** Each list is preceded by its length, so that nothing can slide from one into the next. */
function mixList<T>(h: number, list: readonly T[], fields: (item: T) => Value[]): number {
  h = mixInt(h, list.length);
  for (const item of list) h = mix(h, fields(item));
  return h;
}

const shipFields = (s: Ship): Value[] => [
  ...[s.player, s.team, s.x, s.y, s.vx, s.vy, s.angle, s.alive, s.respawnIn, s.grace],
  ...[s.thrusting, s.landed, s.landedOn, s.fuel, s.shield, s.bombs, s.cargo],
  ...[s.gunCooldown, s.bombCooldown, s.lives, s.strandedFor],
  ...[s.carved, s.wallX, s.wallY, s.grindIn],
];

/** Once recording is on, the ground is covered too, at no cost per cell of the map. */
export function hashWorld(world: World): number {
  let h = mix(0x811c9dc5 | 0, [world.tick, world.status, world.winner, world.rng]);
  h = mixList(h, world.scores, (score) => [score]);
  h = mixList(h, world.ships, shipFields);
  h = mixList(h, world.shots, (s) => [s.kind, s.owner, s.x, s.y, s.vx, s.vy, s.life]);
  h = mixList(h, world.turrets, (t) => [t.x, t.y, t.angle, t.hp, t.cooldown, t.aim]);
  h = mixList(h, world.pods, (p) => [p.x, p.y, p.state, p.carrier]);
  h = mixList(h, world.fragments, (f) => [f.x, f.y, f.vx, f.vy, f.life, f.span, f.size]);
  return mixInt(h, world.level.terrain.log?.hash ?? 0) >>> 0;
}

export interface WorldData extends Parts {
  /** The cells dug since the start, packed: see packCells. */
  dug: string;
}

/** JSON has no Infinity, which is what a duel's ships have for lives. */
const ENDLESS = -1;

export function encodeWorld(world: World): WorldData {
  const parts = copyParts(world);
  for (const ship of parts.ships) if (ship.lives === Infinity) ship.lives = ENDLESS;
  return { ...parts, dug: packCells(dugLog(world).cells, world.level.terrain.width) };
}

/**
 * Makes a world of the same level and number of players into the one encoded. Saves made from it
 * before are no longer any use.
 */
export function applyWorld(world: World, data: WorldData): void {
  if (data.ships.length !== world.ships.length) throw new Error('not the same number of players');
  startRecording(world);
  const { terrain } = world.level;
  undig(terrain, 0);
  const log = dugLog(world);
  const cells = unpackCells(data.dug, terrain.width);
  for (const i of cells) {
    terrain.cells[i] = 0;
    noteDug(log, i);
  }
  markDirty(terrain, cells, terrain.width);
  writeParts(world, data);
  for (const ship of world.ships) if (ship.lives === ENDLESS) ship.lives = Infinity;
}

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/** A signed number as one or more digits of five bits each; the sixth bit says more follow. */
function packNumber(value: number): string {
  let rest = value < 0 ? -2 * value - 1 : 2 * value;
  let out = '';
  do {
    const low = rest % 32;
    rest = (rest - low) / 32;
    out += DIGITS.charAt(rest > 0 ? low + 32 : low);
  } while (rest > 0);
  return out;
}

/**
 * Cells as runs along rows, each written as its difference from the run before: rows down, start
 * across and length. Craters are round, so those differences are mostly tiny.
 */
function packCells(indices: readonly number[], width: number): string {
  // A typed array sorts by number, and many times faster.
  const sorted = Int32Array.from(indices).sort();
  let out = '';
  let row = 0;
  let column = 0;
  let length = 0;
  for (let i = 0; i < sorted.length;) {
    const first = sorted[i]!;
    const x = first % width;
    let n = 1;
    while (x + n < width && sorted[i + n] === first + n) n++;
    const y = (first - x) / width;
    out += packNumber(y - row) + packNumber(x - column) + packNumber(n - length);
    [row, column, length] = [y, x, n];
    i += n;
  }
  return out;
}

function unpackCells(text: string, width: number): number[] {
  let at = 0;
  const next = () => {
    let value = 0;
    let scale = 1;
    let digit = 32;
    while (digit >= 32) {
      digit = DIGITS.indexOf(text.charAt(at++));
      value += (digit % 32) * scale;
      scale *= 32;
    }
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  };
  const cells: number[] = [];
  let row = 0;
  let column = 0;
  let length = 0;
  while (at < text.length) {
    row += next();
    column += next();
    length += next();
    for (let i = 0; i < length; i++) cells.push(row * width + column + i);
  }
  return cells;
}
