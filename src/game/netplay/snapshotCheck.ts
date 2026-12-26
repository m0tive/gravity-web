/** Checks that a snapshot from another phone is sound, so that a bad one can't break the game. */
import { FRAGMENT } from '../config.ts';
import type { WorldData } from '../sim/index.ts';
import type { World } from '../types.ts';
import { isObject } from './messages.ts';

type Check = (v: unknown) => boolean;

const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const bool: Check = (v) => typeof v === 'boolean';
const or =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const oneOf =
  (...words: string[]): Check =>
  (v) =>
    words.includes(v as string);

const all = (names: string): Record<string, Check> =>
  Object.fromEntries(names.split(' ').map((name) => [name, num]));

const SHIP = {
  ...all('player team x y vx vy angle prevX prevY prevAngle respawnIn grace fuel shield'),
  ...all('bombs cargo gunCooldown bombCooldown lives strandedFor'),
  alive: bool,
  thrusting: bool,
  landed: bool,
  landedOn: or(num),
};
const SHOT = {
  ...all('owner x y prevX prevY vx vy life'),
  kind: oneOf('bullet', 'bomb', 'turret'),
};
const TURRET = all('x y angle hp cooldown aim');
const POD = { ...all('x y'), state: oneOf('waiting', 'carried', 'delivered'), carrier: or(num) };
const FRAG = all('x y prevX prevY vx vy life span size');

const listOf = (v: unknown, shape: Record<string, Check>, min: number, max: number) =>
  Array.isArray(v) &&
  v.length >= min &&
  v.length <= max &&
  v.every((item) => isObject(item) && Object.entries(shape).every(([key, ok]) => ok(item[key])));

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/** Walks the packed cells as sim/snapshot.ts will, and refuses any run that leaves the map. */
function cellsFit(text: string, width: number, height: number): boolean {
  let at = 0;
  let bad = false;
  const next = () => {
    let value = 0;
    let scale = 1;
    let digit = 32;
    while (digit >= 32) {
      digit = at < text.length ? DIGITS.indexOf(text.charAt(at++)) : -1;
      if (digit < 0 || scale > 2 ** 30) {
        bad = true;
        return 0;
      }
      value += (digit % 32) * scale;
      scale *= 32;
    }
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  };
  let row = 0;
  let column = 0;
  let length = 0;
  let total = 0;
  while (at < text.length) {
    row += next();
    column += next();
    length += next();
    total += length;
    const inside = row >= 0 && row < height && column >= 0 && column + length <= width;
    if (bad || !inside || length < 1 || total > width * height) return false;
  }
  return true;
}

export function isWorldData(data: unknown, world: World): data is WorldData {
  if (!isObject(data)) return false;
  const { width, height } = world.level.terrain;
  const ships = world.ships.length;
  return (
    [data.tick, data.rng].every(num) &&
    oneOf('playing', 'won', 'lost')(data.status) &&
    or(num)(data.winner) &&
    Array.isArray(data.scores) &&
    data.scores.length === world.scores.length &&
    data.scores.every(num) &&
    listOf(data.ships, SHIP, ships, ships) &&
    listOf(data.shots, SHOT, 0, 400) &&
    listOf(data.turrets, TURRET, 0, world.level.turrets.length) &&
    listOf(data.pods, POD, world.pods.length, world.pods.length) &&
    listOf(data.fragments, FRAG, 0, FRAGMENT.max) &&
    typeof data.dug === 'string' &&
    cellsFit(data.dug, width, height)
  );
}
