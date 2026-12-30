import { CRASH, DT, IMPACT, LANDING, PLOUGH, SHIP } from '../config.ts';
import { Material, type Ship, type Terrain, type World } from '../types.ts';
import { deepestContact, isFree, pushOut } from './collide.ts';
import { stance, TIP_ANGLE } from './ground.ts';
import { approach, cos, hypot, sin, wrapAngle } from './math.ts';
import { embeds, face, plough } from './plough.ts';
import { fitsPrint, blockedWay, printHits, slide } from './print.ts';
import { isHard, isSolid } from './terrain.ts';

/** Longest distance moved between collision tests. */
const MAX_SUBSTEP = 1;
/** Impacts slower than this stop dead instead of bouncing. */
const BOUNCE_MIN = 12;
/** A knock at least this hard is worth a `bump` event. */
const BUMP_MIN = 25;
/** Speed kept along the surface after a bounce. */
const TANGENT_KEEP = 0.9;
/** An unpowered ship slower than this on ground that would hold it stays put. */
const REST_SPEED = 6;
/** How fast a ship on one leg falls, radians per second, and how much faster away from balance. */
const FALL_RATE = 0.5;
const FALL_GAIN = 2.5;
/** Friction on ground that would hold the ship, fraction per second. */
const FRICTION = 2;
/** Sideways acceleration of a ship toppling off a ledge or sliding down a slope. */
const TIP_ACCEL = 60;
/**
 * A ship this far beyond its radius from all dirt has left its print behind: further than its
 * outline reaches, so no hollow it has carved is that wide.
 */
const CLEAR = 3;
/** Slower than this along an axis in a print, a ship is not nudged past a snag. */
const SLIP_SPEED = 12;
/** A touchdown may settle the ship at most this far up or down. */
const MAX_SETTLE = 4;

/** How far the ship is turned from standing square on the ground. */
const leanOn = (ship: Ship, slope: number): number => wrapAngle(ship.angle - slope);

/** A leg first, over ground that could hold it: the legs take the hit, whatever its speed. */
function onLegs(world: World, ship: Ship, x: number, y: number): boolean {
  if (ship.vy < 0) return false;
  const { pose } = stance(world, ship.team, x, y);
  return pose !== null && Math.abs(leanOn(ship, pose.angle)) <= TIP_ANGLE;
}

function land(world: World, ship: Ship, pad: number | null): void {
  ship.landed = true;
  ship.carved = false;
  ship.landedOn = pad;
  world.events.push({ type: 'land', player: ship.player, pad });
}

/** Where the ship would settle if touching (x, y) now is a touch on its legs, else null. */
function touchdown(world: World, ship: Ship, x: number, y: number) {
  if (ship.vy < 0 || hypot(ship.vx, ship.vy) > LANDING.maxSpeed) return null;
  const { pose } = stance(world, ship.team, x, y);
  if (!pose || Math.abs(pose.y - y) > MAX_SETTLE) return null;
  return Math.abs(leanOn(ship, pose.angle)) <= TIP_ANGLE ? pose : null;
}

/**
 * Turns a ship that isn't standing square about its lower leg: back onto its base while its weight
 * is between the legs, else over onto its side.
 */
function topple(world: World, ship: Ship, lean: number): void {
  const off = Math.abs(lean);
  const back = off <= TIP_ANGLE;
  if (!back && off >= Math.PI / 2) return;
  const rate = FALL_RATE + (FALL_GAIN * Math.abs(off - TIP_ANGLE)) / TIP_ANGLE;
  const next = approach(off, back ? 0 : Math.PI / 2, rate * DT);
  const side = Math.sign(lean);
  ship.angle -= side * (off - next);
  // The foot stays where it is: how far it is from under the centre, towards its own side.
  const foot = (a: number) => (LANDING.legSpan / 2) * cos(a) - SHIP.radius * sin(a);
  const x = ship.x + side * (foot(off) - foot(next));
  // On a slope the way there is a little uphill.
  for (let lift = 0; lift <= 1; lift += 0.25) {
    if (!isFree(world.level.terrain, x, ship.y - lift, SHIP.radius)) continue;
    ship.x = x;
    ship.y -= lift;
    break;
  }
}

/** An unpowered ship touching the ground: hold it, or let it topple. */
function rest(world: World, ship: Ship, startX: number, startY: number, held: boolean): void {
  // In its own print the walls hold it; standing it on them would lift it out.
  if (!isFree(world.level.terrain, ship.x, ship.y, SHIP.radius)) return;
  if (isFree(world.level.terrain, ship.x, ship.y + 0.5, SHIP.radius)) return;
  const { pose, tip } = stance(world, ship.team, ship.x, ship.y);
  if (!pose) {
    ship.vx += tip * TIP_ACCEL * DT;
    return;
  }
  ship.vx *= 1 - FRICTION * DT;
  ship.vy *= 1 - FRICTION * DT;
  if (hypot(ship.vx, ship.vy) >= REST_SPEED) return;
  ship.x = startX;
  ship.y = startY;
  ship.vx = 0;
  ship.vy = 0;
  // Square and at rest on good ground is landed, however softly it was set down. Otherwise it
  // falls, unless the pilot is holding its heading.
  const lean = leanOn(ship, pose.angle);
  if (Math.abs(lean) > LANDING.maxAngle) {
    if (!held) topple(world, ship, lean);
  } else if (Math.abs(pose.y - ship.y) <= MAX_SETTLE) land(world, ship, pose.pad);
}

/** What one step of flying did to the ship and the ground. */
export interface Knock {
  /** Shield lost to the worst impact and to ploughing. */
  damage: number;
  /**
   * Set if the knock is hard enough to be heard: where the ship is, the damage it feels and
   * whether earth flies.
   */
  bump: { x: number; y: number; damage: number; dug: boolean } | null;
  /** The hole it asks for, dug once every ship has moved. */
  crater: { x: number; y: number; r: number } | null;
  /** The dirt it cut its way through, taken out once every ship has moved. */
  cells: readonly number[] | null;
}

/**
 * Stops a ship in its print short of the dirt in the way of (x, y): it goes on along whichever
 * axis is open, and one that is moving slips past a snag of a pixel.
 */
function holdInPrint(terrain: Terrain, ship: Ship, x: number, y: number): void {
  if (fitsPrint(terrain, ship, x, ship.y)) {
    ship.x = x;
    ship.vy = 0;
    return;
  }
  if (fitsPrint(terrain, ship, ship.x, y)) {
    ship.y = y;
    ship.vx = 0;
    return;
  }
  const flat = Math.abs(ship.vx) >= Math.abs(ship.vy);
  if (Math.abs(flat ? ship.vx : ship.vy) > SLIP_SPEED) {
    const open = [-1, 1]
      .map((n) => (flat ? { x, y: ship.y + n, n } : { x: ship.x + n, y, n }))
      .filter((at) => fitsPrint(terrain, ship, at.x, at.y));
    // Sideways it goes the way it drifts, and not at all if that can't tell: no side is favoured.
    const way = flat ? -1 : Math.sign(ship.vx);
    const at = open.length === 1 ? open[0] : open.find((o) => o.n === way);
    if (at) {
      ship.x = at.x;
      ship.y = at.y;
      return;
    }
  }
  ship.vx = 0;
  ship.vy = 0;
}

/**
 * Flies the ship through the terrain for one step. It is only ever placed where its circle is
 * free or, in dirt it has dug, where its outline is (see print.ts). Returns the shield lost to the
 * worst impact and to ploughing. `held` is true while the pilot is turning it or holding a heading.
 */
export function moveShip(world: World, ship: Ship, held: boolean): Knock {
  const terrain = world.level.terrain;
  const r = SHIP.radius;
  const startX = ship.x;
  const startY = ship.y;
  const steps = Math.max(1, Math.ceil((hypot(ship.vx, ship.vy) * DT) / MAX_SUBSTEP));
  const h = DT / steps;
  let impact = 0;
  let damage = 0;
  let hitX = 0;
  let hitY = 0;
  let cost = 0;
  /** How hard the ship flew into solid dirt. */
  let thud = 0;
  /** The cells ploughed away, once there are any. */
  let ploughed: number[] | null = null;
  let settled = false;
  let digX = 0;
  let digY = 0;

  if (ship.carved && isFree(terrain, ship.x, ship.y, r + CLEAR)) ship.carved = false;
  // Turning in a print carves: the new heading's outline goes too.
  if (ship.carved && printHits(terrain, ship, ship.x, ship.y)) {
    ploughed = [];
    digX = ship.x;
    digY = ship.y;
    cost += plough(world, ship, ship.x, ship.y, ploughed);
  }

  for (let i = 0; i < steps; i++) {
    const x = ship.x + ship.vx * h;
    const y = ship.y + ship.vy * h;
    const within = ship.carved;
    // In and about its print only rock and metal go by the circle.
    const counts = within ? isHard : isSolid;
    const contact = deepestContact(terrain, x, y, r, counts);
    if (!contact && !(within && printHits(terrain, ship, x, y))) {
      ship.x = x;
      ship.y = y;
      continue;
    }
    if (!contact) {
      const way = blockedWay(terrain, ship, x, y);
      // Judged against the surface it came in by, while it is still heading into that.
      const faced =
        (ship.wallX !== 0 || ship.wallY !== 0) &&
        // All but nothing into it still counts: sliding leaves a rounding error either way.
        ship.wallX * ship.vx + ship.wallY * ship.vy > -1;
      const dx = faced ? ship.wallX : way.dx;
      const dy = faced ? ship.wallY : way.dy;
      const vn = ship.vx * dx + ship.vy * dy;
      digX = x + way.dx * r;
      digY = y + way.dy * r;
      if (embeds(ship, vn, dx, dy, onLegs(world, ship, x, y))) {
        ship.x = x;
        ship.y = y;
        face(ship, dx, dy);
        ploughed ??= [];
        cost += plough(world, ship, x, y, ploughed);
      } else {
        if (vn > impact) {
          impact = vn;
          hitX = digX;
          hitY = digY;
        }
        if (!faced || !slide(terrain, ship, dx, dy, h)) holdInPrint(terrain, ship, x, y);
      }
      continue;
    }
    // Down among dirt it can't stand: the legs would lift it out of its print.
    const sunk = within && !isFree(terrain, ship.x, ship.y, r);
    const pose = sunk ? null : touchdown(world, ship, x, y);
    if (pose) {
      ship.x = x;
      ship.y = pose.y;
      ship.vx = 0;
      ship.vy = 0;
      // Under power, or on one leg, the legs just take the knock; it may be a landing yet.
      const square = Math.abs(leanOn(ship, pose.angle)) <= LANDING.maxAngle;
      if (square && !ship.thrusting) land(world, ship, pose.pad);
      // On one leg it is not settled yet: rest() sees to its fall.
      settled = square;
      impact = 0;
      damage = 0;
      break;
    }
    const legs = onLegs(world, ship, x, y);
    const into = -(ship.vx * contact.nx + ship.vy * contact.ny);
    // Any rock or metal in the way, and it is a bounce like any other.
    if (
      !within &&
      embeds(ship, into, -contact.nx, -contact.ny, legs) &&
      !deepestContact(terrain, x, y, r, isHard)
    ) {
      digX = x - contact.nx * r;
      digY = y - contact.ny * r;
      // A crash into ground thick enough to stop it thuds; a stray pixel doesn't.
      const beyond = r + 5;
      if (
        into >= CRASH.minSpeed &&
        isSolid(terrain, x - contact.nx * beyond, y - contact.ny * beyond)
      ) {
        thud = Math.max(thud, (into - IMPACT.safeSpeed) * IMPACT.damagePerSpeed);
      }
      ship.x = x;
      ship.y = y;
      face(ship, -contact.nx, -contact.ny);
      ploughed ??= [];
      cost += plough(world, ship, x, y, ploughed);
      continue;
    }

    let { nx, ny } = contact;
    let wedged = false;
    const out = pushOut(terrain, x, y, r, counts);
    const fits = (fx: number, fy: number) =>
      within ? fitsPrint(terrain, ship, fx, fy) : isFree(terrain, fx, fy, r);
    if (out && (!within || !printHits(terrain, ship, out.x, out.y))) {
      ship.x = out.x;
      ship.y = out.y;
      nx = out.nx;
      ny = out.ny;
    } else if (fits(x, ship.y)) {
      ship.x = x;
    } else if (fits(ship.x, y)) {
      ship.y = y;
    } else {
      wedged = true;
    }

    const vn = -(ship.vx * nx + ship.vy * ny);
    if (vn > 0) {
      const safe = legs ? LANDING.maxSpeed : IMPACT.safeSpeed;
      damage = Math.max(damage, (vn - safe) * IMPACT.damagePerSpeed);
      if (vn > impact) {
        impact = vn;
        hitX = ship.x - nx * r;
        hitY = ship.y - ny * r;
      }
      const bounce = vn > BOUNCE_MIN ? IMPACT.bounce : 0;
      const keep = vn > BOUNCE_MIN ? TANGENT_KEEP : 1;
      const tx = ship.vx + nx * vn;
      const ty = ship.vy + ny * vn;
      ship.vx = tx * keep + nx * vn * bounce;
      ship.vy = ty * keep + ny * vn * bounce;
    } else if (wedged) {
      // No room ahead although the nearest surface faces away: turn back.
      ship.vx *= -IMPACT.bounce;
      ship.vy *= -IMPACT.bounce;
    }
  }

  if (!settled && !ship.thrusting) rest(world, ship, startX, startY, held);

  let crater: Knock['crater'] = null;
  if (impact >= CRASH.minSpeed) {
    const radius = Math.min(CRASH.maxCrater, impact * CRASH.craterPerSpeed);
    crater = { x: hitX, y: hitY, r: radius };
  }
  let bump: Knock['bump'] = null;
  if (impact > BUMP_MIN || thud > 0) {
    const felt = ship.grace > 0 || world.status !== 'playing' ? 0 : Math.max(damage, thud);
    bump = { x: ship.x, y: ship.y, damage: felt, dug: thud > 0 };
  }
  // The ground goes back as it was, so that no ship flies over what another has just cut.
  for (const i of ploughed ?? []) terrain.cells[i] = Material.Dirt;
  if (ploughed && ploughed.length > 0 && ship.grindIn === 0) {
    ship.grindIn = PLOUGH.every;
    world.events.push({ type: 'plough', player: ship.player, x: digX, y: digY });
  }
  return { damage: damage + cost, bump, crater, cells: ploughed };
}
