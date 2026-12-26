import { BOMB, DT, GUN, SHIP, TURRET } from '../config.ts';
import type { LossCause, Ship, Shot, ShotKind, Turret, World } from '../types.ts';
import { damageShip, newAftermath, settleAftermath, type Aftermath } from './damage.ts';
import { cos, hypot, sin } from './math.ts';
import { raycast } from './terrain.ts';

interface ShotSpec {
  speed: number;
  life: number;
  damage: number;
  /** Radius of the hole it makes in dirt. */
  crater: number;
  /** Radius of an explosion that hurts all around it, or 0 if only a direct hit does damage. */
  blast: number;
  falls: boolean;
  /** Goes off when its life runs out, instead of just ending. */
  burstsAtEnd: boolean;
  /**
   * Seconds after launch before it can hit its owner's team directly, or null if it never can.
   */
  arming: number | null;
  fromTail: boolean;
}

const SHOTS: Record<ShotKind, ShotSpec> = {
  bullet: { ...GUN, blast: 0, falls: false, burstsAtEnd: false, arming: null, fromTail: false },
  bomb: {
    ...BOMB,
    blast: BOMB.crater,
    falls: true,
    burstsAtEnd: true,
    arming: 0.3,
    fromTail: true,
  },
  turret: { ...TURRET, blast: 0, falls: false, burstsAtEnd: false, arming: null, fromTail: false },
};

/** Where along the segment it first comes within r of the centre, or null. */
function hitCircle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  r: number,
): number | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - cx;
  const fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  const b = fx * dx + fy * dy;
  const disc = b * b - a * c;
  if (a === 0 || b >= 0 || disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= 1 ? t : null;
}

function shipCanBeHit(world: World, shot: Shot, ship: Ship): boolean {
  if (!ship.alive || ship.grace > 0) return false;
  if (world.ships[shot.owner]?.team !== ship.team) return true;
  const { arming, life } = SHOTS[shot.kind];
  return arming !== null && shot.life <= life - arming;
}

/** How a shot ended: on ships, a turret, the ground, or just by running out. */
interface Strike {
  shot: Shot;
  ships: Ship[];
  turret: Turret | null;
  spent: boolean;
}

/** Moves a shot towards (x1, y1), stopping at the first thing in the way. Changes nothing else. */
function sweep(world: World, shot: Shot, x1: number, y1: number): Strike | null {
  const { x: x0, y: y0 } = shot;
  let t = raycast(world.level.terrain, x0, y0, x1, y1);
  // Every ship reached at the very same moment is hit.
  let ships: Ship[] = [];
  let turret: Turret | null = null;
  for (const ship of world.ships) {
    if (!shipCanBeHit(world, shot, ship)) continue;
    const hit = hitCircle(x0, y0, x1, y1, ship.x, ship.y, SHIP.radius);
    if (hit === null || (t !== null && hit > t)) continue;
    if (hit !== t) ships = [];
    t = hit;
    ships.push(ship);
  }
  if (shot.owner >= 0) {
    for (const target of world.turrets) {
      const hit = hitCircle(x0, y0, x1, y1, target.x, target.y, TURRET.radius);
      if (hit !== null && (t === null || hit <= t)) {
        t = hit;
        ships = [];
        turret = target;
      }
    }
  }
  if (t === null) {
    shot.x = x1;
    shot.y = y1;
    return null;
  }
  shot.x = x0 + (x1 - x0) * t;
  shot.y = y0 + (y1 - y0) * t;
  return { shot, ships, turret, spent: false };
}

/** One step of flight. Null while the shot is still in the air. */
function advance(world: World, shot: Shot): Strike | null {
  shot.life -= DT;
  const { falls, burstsAtEnd } = SHOTS[shot.kind];
  if (falls) shot.vy += world.level.gravity * DT;
  const strike = sweep(world, shot, shot.x + shot.vx * DT, shot.y + shot.vy * DT);
  if (strike || shot.life > 0) return strike;
  return { shot, ships: [], turret: null, spent: !burstsAtEnd };
}

interface Hit {
  amount: number;
  cause: LossCause;
}

/** All the damage that the shots of one step do, before any of it is applied. */
interface Volley {
  ships: Map<Ship, Hit[]>;
  turrets: Map<Turret, number[]>;
  after: Aftermath;
}

function add<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** A bomb going off hurts everything near it, friend and foe. */
function blast(world: World, volley: Volley, shot: Shot, cause: LossCause): void {
  const { damage, blast: radius } = SHOTS[shot.kind];
  const { x, y, vx, vy } = shot;
  // Thrown from just short of what it struck, or a wall would swallow them all.
  const back = 1.5 / (hypot(vx, vy) || 1);
  volley.after.bursts.push({
    source: 'bomb',
    x: x - vx * back,
    y: y - vy * back,
    vx: 0,
    vy: 0,
  });
  for (const ship of world.ships) {
    const falloff = 1 - hypot(ship.x - x, ship.y - y) / (radius + SHIP.radius);
    if (falloff > 0) add(volley.ships, ship, { amount: damage * falloff, cause });
  }
  for (const turret of world.turrets) {
    const falloff = 1 - hypot(turret.x - x, turret.y - y) / (radius + TURRET.radius);
    if (falloff > 0) add(volley.turrets, turret, damage * falloff);
  }
}

function collect(world: World, volley: Volley, { shot, ships, turret, spent }: Strike): void {
  const { kind, owner, x, y } = shot;
  const { damage, crater, blast: radius } = SHOTS[kind];
  const cause: LossCause = { by: 'shot', kind, owner };
  const event = { type: 'impact' as const, kind, owner, x, y, dug: false };
  const dig = () =>
    volley.after.craters.push({ x, y, r: crater, done: (dug) => (event.dug = dug) });
  if (spent) {
    // Ran out in mid air.
  } else if (radius > 0) {
    dig();
    blast(world, volley, shot, cause);
  } else if (ships.length > 0) {
    for (const ship of ships) add(volley.ships, ship, { amount: damage, cause });
  } else if (turret) {
    add(volley.turrets, turret, damage);
  } else {
    dig();
  }
  world.events.push(event);
}

/** All damage, then all digging, turret losses and fragments. */
function land(world: World, volley: Volley): void {
  const playing = world.status === 'playing';
  for (const ship of world.ships) {
    const hits = volley.ships.get(ship) ?? [];
    // Largest first, so that the order the shots were fired in changes nothing.
    hits.sort((a, b) => b.amount - a.amount);
    for (const { amount, cause } of hits) {
      const { player, x, y } = ship;
      if (!ship.alive || ship.grace > 0 || world.status !== 'playing') break;
      world.events.push({ type: 'shipHit', player, x, y });
      damageShip(world, ship, amount, cause, volley.after);
    }
  }
  if (playing) {
    for (const [turret, amounts] of volley.turrets) {
      for (const amount of amounts.sort((a, b) => a - b)) turret.hp -= amount;
    }
  }
  settleAftermath(world, volley.after);
}

/** A shot just fired: not yet moved out to its muzzle at (x, y). */
export interface Launched {
  shot: Shot;
  x: number;
  y: number;
}

/**
 * Moves every shot, old and new, against the same ground and ships, and only then lets them all
 * take effect. Two that hit in one step both count.
 */
export function stepShots(world: World, launched: readonly Launched[]): void {
  const volley: Volley = { ships: new Map(), turrets: new Map(), after: newAftermath() };
  const flying: Shot[] = [];
  const settle = (shot: Shot, strike: Strike | null) => {
    if (strike) collect(world, volley, strike);
    else flying.push(shot);
  };
  for (const shot of world.shots) settle(shot, advance(world, shot));
  for (const { shot, x, y } of launched) {
    // The muzzle may already be beyond a thin wall, so sweep out to it first.
    settle(shot, sweep(world, shot, x, y) ?? advance(world, shot));
  }
  world.shots = flying;
  land(world, volley);
}

/** Fires from the ship, out of its nose or its tail as the kind requires. */
export function launch(world: World, ship: Ship, kind: Exclude<ShotKind, 'turret'>): Launched {
  const { speed, life, fromTail } = SHOTS[kind];
  const side = fromTail ? -1 : 1;
  const ax = sin(ship.angle) * side;
  const ay = cos(ship.angle) * side;
  const x = ship.x + ax * (SHIP.radius + 1);
  const y = ship.y - ay * (SHIP.radius + 1);
  const shot: Shot = {
    kind,
    owner: ship.player,
    x: ship.x,
    y: ship.y,
    prevX: x,
    prevY: y,
    vx: ship.vx + ax * speed,
    vy: ship.vy - ay * speed,
    life,
  };
  world.events.push({ type: 'shot', kind, owner: ship.player, x, y });
  return { shot, x, y };
}
