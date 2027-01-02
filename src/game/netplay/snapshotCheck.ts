/**
 * Checks that a snapshot from another phone is one the game could have produced, so that a bad one
 * can't freeze the page, fill its memory or make up a result.
 */
import {
  BOMB,
  DT,
  DUEL_KILLS,
  FRAGMENT,
  GUN,
  HEAVY_POD,
  PLOUGH,
  SHIP,
  TEAM_KILLS,
  TURRET,
} from '../config.ts';
import type { WorldData } from '../sim/index.ts';
import { STRANDED_TIME } from '../sim/ship.ts';
import { ACQUIRE_DELAY } from '../sim/turrets.ts';
import type { World } from '../types.ts';
import { isObject } from './messages.ts';

type Check = (v: unknown) => boolean;

/** How far past the map's edge anything may be. Outside is rock, so nothing gets far. */
const MARGIN = 64;
/** A ship flies at maxSpeed at most; bounces off the others add to it, but never this much. */
const SHIP_SPEED = SHIP.maxSpeed * 8;
/** For sums of fractions of a second. */
const SLACK = 1e-6;

const range =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && v >= min - SLACK && v <= max + SLACK;
const whole =
  (min: number, max: number): Check =>
  (v) =>
    Number.isInteger(v) && range(min, max)(v);
const bool: Check = (v) => typeof v === 'boolean';
const or =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const oneOf =
  (...words: unknown[]): Check =>
  (v) =>
    words.includes(v);

/** Exactly these fields and no others, so that nothing else gets into the world. */
function fits(item: unknown, shape: Record<string, Check>): boolean {
  const keys = Object.entries(shape);
  return (
    isObject(item) &&
    Object.keys(item).length === keys.length &&
    keys.every(([key, ok]) => Object.hasOwn(item, key) && ok(item[key]))
  );
}

function listOf(v: unknown, shape: Record<string, Check>, min: number, max: number): boolean {
  return Array.isArray(v) && v.length >= min && v.length <= max && v.every((i) => fits(i, shape));
}

/** What each kind of thing in this world can be on tick `tick`. */
function shapes(world: World, tick: number) {
  const { width, height } = world.level.terrain;
  const seats = world.ships.length;
  const x = range(-MARGIN, width + MARGIN);
  const y = range(-MARGIN, height + MARGIN);
  // Falling adds to the speed for as long as a thing lives.
  const shotSpeed = SHIP_SPEED + GUN.speed + world.level.gravity * BOMB.life;
  const fragSpeed =
    shotSpeed * FRAGMENT.inherit + FRAGMENT.speed[1] + world.level.gravity * FRAGMENT.life[1];
  const shotV = range(-shotSpeed, shotSpeed);
  const fragV = range(-fragSpeed, fragSpeed);
  // Angles are never wrapped: at most a full turn rate since the start, and a turn to spare.
  const most = SHIP.turnRate * DT * tick + 4 * Math.PI;
  const angle = range(-most, most);
  const speed = range(-SHIP_SPEED, SHIP_SPEED);

  const ship = {
    player: whole(0, seats - 1),
    team: whole(0, 1),
    ...{ x, y, prevX: x, prevY: y, vx: speed, vy: speed, angle, prevAngle: angle },
    alive: bool,
    thrusting: bool,
    landed: bool,
    landedOn: or(whole(0, world.level.pads.length - 1)),
    respawnIn: range(0, SHIP.respawnDelay),
    grace: range(0, SHIP.spawnGrace),
    fuel: range(0, SHIP.fuel),
    shield: range(0, SHIP.shield),
    bombs: range(0, SHIP.bombs),
    cargo: whole(
      0,
      world.level.pods.reduce((sum, pod) => sum + (pod.heavy ? HEAVY_POD : 1), 0),
    ),
    gunCooldown: range(0, GUN.cooldown),
    bombCooldown: range(0, BOMB.cooldown),
    carved: bool,
    wallX: range(-1, 1),
    wallY: range(-1, 1),
    grindIn: range(0, PLOUGH.every),
    // -1 is endless; 0 is a player who has left.
    lives: oneOf(-1, 0),
    // It may go on counting in the ticks after the game has ended.
    strandedFor: range(0, STRANDED_TIME + 10),
  };
  const shot = {
    kind: oneOf('bullet', 'bomb', 'turret'),
    owner: whole(-1, seats - 1),
    ...{ x, y, prevX: x, prevY: y, vx: shotV, vy: shotV },
    life: range(0, Math.max(GUN.life, BOMB.life, TURRET.life)),
  };
  const turret = {
    x,
    y,
    angle: range(-4 * Math.PI, 4 * Math.PI),
    hp: range(0, TURRET.hp),
    cooldown: range(0, Math.max(TURRET.cooldown, ACQUIRE_DELAY + 0.6)),
    aim: range(-6 * Math.PI, 6 * Math.PI),
  };
  const pod = {
    x,
    y,
    state: oneOf('waiting', 'carried', 'delivered'),
    carrier: or(whole(0, seats - 1)),
  };
  const fragment = {
    ...{ x, y, prevX: x, prevY: y, vx: fragV, vy: fragV },
    life: range(0, FRAGMENT.life[1]),
    span: range(FRAGMENT.life[0], FRAGMENT.life[1]),
    size: oneOf(1, 2),
  };
  // As many shots as guns, bomb racks and turrets can have in the air together.
  const perShip = Math.ceil(GUN.life / GUN.cooldown) + Math.ceil(BOMB.life / BOMB.cooldown) + 2;
  const perTurret = Math.ceil(TURRET.life / TURRET.cooldown) + 1;
  const shots = seats * perShip + world.level.turrets.length * perTurret;
  return { ship, shot, turret, pod, fragment, shots };
}

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

/**
 * Walks the packed cells as sim/snapshot.ts will, and refuses any run that leaves the map or goes
 * back over an earlier one.
 */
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
  /** The first cell, counting along the rows, that the next run may use. */
  let free = 0;
  while (at < text.length) {
    row += next();
    column += next();
    length += next();
    const inside = row >= 0 && row < height && column >= 0 && column + length <= width;
    if (bad || !inside || length < 1 || row * width + column < free) return false;
    free = row * width + column + length;
  }
  return true;
}

/** Turrets only ever disappear: each must be one of the level's, in the level's order. */
function turretsAreOurs(list: WorldData['turrets'], world: World): boolean {
  let from = 0;
  return list.every((turret) => {
    const found = world.level.turrets.findIndex(
      (def, i) =>
        i >= from && def.x === turret.x && def.y === turret.y && def.angle === turret.angle,
    );
    from = found + 1;
    return found >= 0;
  });
}

/** The status, winner and scores must tell the same story. */
function endingFits(data: WorldData, goal: number): boolean {
  const { status, winner, scores, ships } = data;
  const [first = 0, second = 0] = scores;
  const reached = Math.max(first, second) >= goal;
  const empty = [0, 1].filter((team) => ships.every((s) => s.team !== team || s.lives === 0));
  if (status === 'playing') return winner === null && !reached && empty.length === 0;
  const byScore = reached && winner === (first === second ? null : first > second ? 0 : 1);
  return byScore || empty.some((team) => winner === 1 - team);
}

export function isWorldData(data: unknown, world: World): data is WorldData {
  if (!isObject(data) || !whole(0, 2 ** 31)(data.tick)) return false;
  const { width, height } = world.level.terrain;
  const seats = world.ships.length;
  const goal = seats > 2 ? TEAM_KILLS : DUEL_KILLS;
  const shape = shapes(world, data.tick as number);
  const sound =
    data.rng === world.rng &&
    oneOf('playing', 'won')(data.status) &&
    or(whole(0, 1))(data.winner) &&
    Array.isArray(data.scores) &&
    data.scores.length === world.scores.length &&
    // The ships of one team may both be lost on the very step that wins.
    data.scores.every(whole(0, goal - 1 + seats / 2)) &&
    listOf(data.ships, shape.ship, seats, seats) &&
    listOf(data.shots, shape.shot, 0, shape.shots) &&
    listOf(data.turrets, shape.turret, 0, world.level.turrets.length) &&
    listOf(data.pods, shape.pod, world.pods.length, world.pods.length) &&
    listOf(data.fragments, shape.fragment, 0, FRAGMENT.max) &&
    typeof data.dug === 'string' &&
    cellsFit(data.dug, width, height);
  if (!sound) return false;
  const parts = data as unknown as WorldData;
  return (
    parts.ships.every((ship, seat) => ship.player === seat && ship.team === seat % 2) &&
    turretsAreOurs(parts.turrets, world) &&
    endingFits(parts, goal)
  );
}
