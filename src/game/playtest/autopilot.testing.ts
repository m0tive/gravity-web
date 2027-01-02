/**
 * A test pilot that plays a solo mission through ShipInput only. It reads the world and never
 * writes it. It is held to roughly what a person can do: it decides about 8 times a second,
 * sees the ship as it was a reaction time ago (guessing forward from what it has pressed since),
 * turns at -1, 0 or 1 and presses each key at most once per decision.
 */
import { DT, LANDING, SHIP } from '../config.ts';
import { wrapAngle } from '../sim/math.ts';
import { deepestContact } from '../sim/collide.ts';
import { stance, TIP_ANGLE } from '../sim/ground.ts';
import { raycast } from '../sim/terrain.ts';
import { Material, NO_INPUT, type Point, type ShipInput, type World } from '../types.ts';
import { at, clearance, findPath, MIN_CLEAR, type Clearance, type Path } from './plan.ts';

export interface PilotStyle {
  /** Steps between decisions. */
  decide: number;
  /** Reaction time in steps. */
  delay: number;
  /** How much of the reaction time is made up by guessing forward, 0 to 1. */
  anticipate: number;
  /** Random error on where the nose is pointed, radians. */
  aimNoise: number;
  /** Top speed it lets itself fly at, px/s. */
  cruise: number;
  /** Pod indexes collected per trip, in order. Pods not named are fetched after, one a trip. */
  trips: number[][];
  /** Land on open ground once on the first trip. */
  rest: boolean;
  /** Shoot the turret before going for the pod it guards. */
  fightTurret: boolean;
  /** Price of a px through dirt against a px of open air; Infinity never digs. */
  digCost: number;
  /** Fuel level that sends it to the neutral pad. */
  refuelBelow: number;
  /** False: keys may only be held for whole decision periods (no short taps). */
  taps: boolean;
  seed: number;
}

export const CAREFUL: PilotStyle = {
  decide: 8,
  delay: 9,
  anticipate: 1,
  aimNoise: 0,
  cruise: 55,
  trips: [[0], [1], [2]],
  rest: true,
  fightTurret: true,
  digCost: 3,
  refuelBelow: 20,
  taps: true,
  seed: 1,
};

export const SLOPPY: PilotStyle = {
  ...CAREFUL,
  delay: 15,
  anticipate: 0.6,
  aimNoise: 0.2,
  cruise: 60,
};

export const GREEDY: PilotStyle = { ...CAREFUL, cruise: 70, trips: [[0, 1, 2]], rest: false };

interface Snapshot {
  tick: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
}

interface Aim {
  x: number;
  y: number;
}

export interface Pilot {
  /** The keys to hold for the coming step. Call once per step, or as often as you can. */
  control(world: World): ShipInput;
  /** What it is doing, for logs and screenshots. */
  status(): string;
  /** Times it had to hop because the sim held a still ship just short of a landing. */
  hops(): number;
}

/** A flat bit of open ground near `near`, as the ship position that rests on it. */
function restSpot(world: World, c: Clearance, near: Point): Point | null {
  let best: Point | null = null;
  let bestD = Infinity;
  for (let x = near.x - 90; x <= near.x + 40; x += 4) {
    for (let y = near.y - 40; y <= near.y + 70; y++) {
      if (at(c.rock, c.width, x, y) <= SHIP.radius - 1) continue;
      const { pose } = stance(world, x, y);
      if (!pose || pose.pad !== null || Math.abs(pose.y - y) > 0.6) continue;
      if (Math.abs(pose.angle) > 0.12) continue;
      const headroom = raycast(world.level.terrain, x, pose.y - 9, x, pose.y - 45);
      if (headroom !== null) continue;
      const d = Math.abs(x - (near.x - 45)) + Math.abs(y - near.y) * 2;
      if (d < bestD) [best, bestD] = [{ x, y: pose.y }, d];
    }
  }
  return best;
}

export function createPilot(style: PilotStyle): Pilot {
  let seed = style.seed >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const history: Snapshot[] = [];
  /** Inputs issued, by tick. */
  const log = new Map<number, ShipInput>();
  let plan: { from: number; turn: number; turnFor: number; thrustFor: number; fire: boolean } = {
    from: 0,
    turn: 0,
    turnFor: 0,
    thrustFor: 0,
    fire: false,
  };
  let next = 0;
  let logged = -1;
  let held: ShipInput = { ...NO_INPUT };
  let owed = 0;
  let path: Path | null = null;
  let pathKey = '';
  let pathTick = 0;
  let field: Clearance | null = null;
  let rested = false;
  let restAt: Point | null = null;
  let restSince = 0;
  let takingOff = 0;
  let descending = false;
  let lives = Infinity;
  let doing = 'start';
  let anchor: Point | null = null;
  let digging = 0;
  let stillSince = -1;
  let hops = 0;

  const planned = (tick: number): ShipInput => {
    const age = tick - plan.from;
    return {
      turn: age < plan.turnFor ? plan.turn : 0,
      heading: null,
      thrust: age < plan.thrustFor,
      fire: plan.fire && age < 3,
      bomb: false,
    };
  };

  /** Where the ship probably is now, from what was seen a reaction time ago. */
  function guess(tick: number, gravity: number, cargo: number): Snapshot {
    const seenAt = tick - style.delay;
    let seen = history[0]!;
    for (const s of history) if (s.tick <= seenAt) seen = s;
    const g = { ...seen };
    const span = Math.round((tick - seen.tick) * style.anticipate);
    for (let i = 0; i < span; i++) {
      const input = log.get(seen.tick + i) ?? NO_INPUT;
      g.angle += input.turn * SHIP.turnRate * DT;
      if (input.thrust) {
        const a = SHIP.thrust / (1 + SHIP.podMass * cargo);
        g.vx += Math.sin(g.angle) * a * DT;
        g.vy -= Math.cos(g.angle) * a * DT;
      }
      g.vy += gravity * DT;
      g.vx *= 1 - SHIP.drag * DT;
      g.vy *= 1 - SHIP.drag * DT;
      g.x += g.vx * DT;
      g.y += g.vy * DT;
    }
    return g;
  }

  /** Turn and feather the engine towards an acceleration, or towards an aim. */
  function steer(me: Snapshot, ax: number, ay: number, aim: Aim | null, maxTilt: number): void {
    const want = Math.hypot(ax, ay);
    let heading = want > 15 ? Math.atan2(ax, -ay) : 0;
    heading = Math.max(-maxTilt, Math.min(maxTilt, wrapAngle(heading)));
    if (aim) heading = Math.atan2(aim.x, -aim.y);
    heading += (random() - 0.5) * 2 * style.aimNoise;
    const error = wrapAngle(heading - me.angle);
    const step = SHIP.turnRate * DT;
    let turnFor = Math.round(Math.abs(error) / step);
    turnFor = Math.min(style.decide, turnFor);
    if (!style.taps) turnFor = Math.abs(error) > (step * style.decide) / 2 ? style.decide : 0;
    else if (turnFor < 2) turnFor = 0;
    const turn = Math.sign(error);
    // The nose half way through the decision.
    const mid = me.angle + turn * step * Math.min(turnFor, style.decide / 2);
    const along = ax * Math.sin(mid) - ay * Math.cos(mid);
    owed = Math.max(-30, Math.min(160, owed * 0.5 + along));
    let thrustFor = Math.round(
      (Math.max(0, Math.min(SHIP.thrust, owed)) / SHIP.thrust) * style.decide,
    );
    if (thrustFor < 3) thrustFor = 0;
    if (!style.taps) thrustFor = owed > SHIP.thrust / 2 ? style.decide : 0;
    if (aim && ay > -60) thrustFor = 0;
    owed -= (thrustFor / style.decide) * SHIP.thrust;
    plan.turn = turnFor > 0 ? turn : 0;
    plan.turnFor = turnFor;
    plan.thrustFor = thrustFor;
    plan.fire = aim !== null && Math.abs(wrapAngle(heading - mid)) < 0.1;
  }

  /** Accelerate so as to fly at (vx, vy), allowing for gravity. */
  function fly(world: World, me: Snapshot, vx: number, vy: number, aim: Aim | null, tilt: number) {
    const ax = (vx - me.vx) * 2.6 + SHIP.drag * me.vx;
    const ay = (vy - me.vy) * 2.6 + SHIP.drag * me.vy - world.level.gravity;
    // A person soon learns to lean on the engine under a heavy pod: ask it for that much more.
    const { cargo } = world.ships[0]!;
    const load = world.level.pods.some((pod, i) => pod.heavy && world.pods[i]!.state === 'carried');
    const push = load ? 1 + SHIP.podMass * cargo : 1;
    steer(me, ax * push, ay * push, aim, tilt);
  }

  const hover = (world: World, me: Snapshot, spot: Point, aim: Aim | null) => {
    const vx = Math.max(-30, Math.min(30, (spot.x - me.x) * 1.5));
    const vy = Math.max(-30, Math.min(30, (spot.y - me.y) * 1.5));
    fly(world, me, vx, vy, aim, 1.3);
  };

  /** Follow a path towards `to`, digging where dirt is in the way. */
  function travel(world: World, me: Snapshot, to: Point, slowAtEnd: boolean): void {
    const tick = world.tick;
    const key = `${Math.round(to.x)},${Math.round(to.y)}`;
    if (!path || key !== pathKey || tick - pathTick >= 30) {
      field = clearance(world.level.terrain);
      path = findPath(field, me, to, style.digCost) ?? path;
      pathKey = key;
      pathTick = tick;
    }
    if (!path || !field) return hover(world, me, to, null);
    const c = field;
    const pts = path.points;
    let near = 0;
    let best = Infinity;
    pts.forEach((p, i) => {
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d < best) [near, best] = [i, d];
    });

    // Dirt on the way: stop short and shoot it out.
    let along = 0;
    for (let i = near + 1; i < pts.length - 1 && along < 46; i++) {
      const p = pts[i]!;
      along += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
      if (at(c.dirt, c.width, p.x, p.y) >= MIN_CLEAR - 0.5) continue;
      const target = dirtNear(world, me, p);
      if (!target) continue;
      doing = 'digging';
      digging = tick;
      // Hang back from the face being dug.
      let back = i;
      while (back > 0 && Math.hypot(pts[back]!.x - p.x, pts[back]!.y - p.y) < 30) back -= 1;
      anchor ??= { ...pts[back]! };
      const aim = { x: target.x - me.x, y: target.y - me.y };
      // Aim only while the ship is under control.
      const steady = Math.hypot(me.vx, me.vy) < 30;
      return hover(world, me, anchor, steady ? aim : null);
    }
    if (tick - digging > 30) anchor = null;

    // Pure pursuit: the furthest point in a clear straight line.
    let goal = pts[Math.min(near + 2, pts.length - 1)]!;
    for (let i = near + 3; i < pts.length; i++) {
      const p = pts[i]!;
      if (Math.hypot(p.x - me.x, p.y - me.y) > 36) break;
      let clear = true;
      for (let t = 0.1; t <= 1; t += 0.1) {
        const x = me.x + (p.x - me.x) * t;
        const y = me.y + (p.y - me.y) * t;
        const room = Math.min(at(c.rock, c.width, x, y), at(c.dirt, c.width, x, y));
        if (room < MIN_CLEAR) clear = false;
      }
      if (!clear) break;
      goal = p;
    }
    const room = Math.min(at(c.rock, c.width, me.x, me.y), at(c.dirt, c.width, me.x, me.y));
    const left = Math.hypot(to.x - me.x, to.y - me.y);
    let speed = Math.min(style.cruise, 22 + Math.max(0, room - MIN_CLEAR) * 2.5);
    if (slowAtEnd) speed = Math.min(speed, 10 + left * 0.8);
    const d = Math.hypot(goal.x - me.x, goal.y - me.y) || 1;
    fly(world, me, ((goal.x - me.x) / d) * speed, ((goal.y - me.y) / d) * speed, null, 1.45);
  }

  /** The dirt pixel to shoot so that the ship fits at `p`. */
  function dirtNear(world: World, me: Point, p: Point): Point | null {
    const { width, cells } = world.level.terrain;
    let best: Point | null = null;
    let bestD = Infinity;
    const r = MIN_CLEAR;
    for (let y = Math.floor(p.y - r); y <= p.y + r; y++) {
      for (let x = Math.floor(p.x - r); x <= p.x + r; x++) {
        if (cells[y * width + x] !== Material.Dirt || Math.hypot(x - p.x, y - p.y) > r) continue;
        const d = Math.hypot(x - me.x, y - me.y);
        if (d < bestD) [best, bestD] = [{ x, y }, d];
      }
    }
    return best;
  }

  function land(world: World, me: Snapshot, spot: Point): void {
    const dx = spot.x - me.x;
    const height = spot.y - me.y;
    if (Math.abs(dx) < 14 && height > -6 && height < 48) descending = true;
    if (Math.abs(dx) > 26 || height > 70 || height < -10) descending = false;
    if (!descending) {
      doing += ' (approach)';
      return travel(world, me, { x: spot.x, y: spot.y - 28 }, true);
    }
    doing += ' (descending)';
    const vx = Math.max(-20, Math.min(20, dx * 1.2));
    const vy = Math.abs(dx) > 9 ? 0 : Math.max(16, Math.min(30, height * 1.1));
    fly(world, me, vx, vy, null, height < 14 ? LANDING.maxAngle : 0.5);
    if (height < 3 && Math.abs(me.vx) < 25) {
      plan.thrustFor = 0;
      owed = 0;
    }
  }

  function decide(world: World): void {
    const ship = world.ships[0]!;
    plan = { from: world.tick, turn: 0, turnFor: 0, thrustFor: 0, fire: false };
    if (!ship.alive || world.status !== 'playing') {
      doing = 'waiting';
      path = null;
      return;
    }
    if (ship.lives < lives) {
      lives = ship.lives;
      path = null;
      anchor = null;
      descending = false;
    }
    const me = guess(world.tick, world.level.gravity, ship.cargo);
    // Still, engine off, and yet not landed: the sim will leave it so. Hop and set down again.
    if (ship.landed || Math.hypot(ship.vx, ship.vy) > 0.5) stillSince = -1;
    else if (stillSince < 0) stillSince = world.tick;
    else if (world.tick - stillSince > 60) {
      hops += 1;
      stillSince = -1;
      takingOff = world.tick + 16;
      descending = false;
    }
    // Lying over on the ground, where the shield wears away: up and off.
    const under = deepestContact(world.level.terrain, me.x, me.y + 0.5, SHIP.radius);
    const lying =
      !ship.landed &&
      under !== null &&
      under.ny < -0.5 &&
      Math.abs(wrapAngle(me.angle)) > TIP_ANGLE &&
      Math.hypot(me.vx, me.vy) < 25;
    if (lying) takingOff = world.tick + 16;
    const { pods, pads } = world.level;
    const home = pads.find((p) => p.owner === 0)!;
    const away = (p: (typeof pads)[number]) => Math.hypot(p.x + p.width / 2 - me.x, p.y - me.y);
    // The nearest fuel stop.
    const spare = pads.filter((p) => p.owner === null).sort((a, b) => away(a) - away(b))[0];
    const padSpot = (p: (typeof pads)[number]) => ({ x: p.x + p.width / 2, y: p.y - SHIP.radius });
    const due = (i: number) => world.pods[i] !== undefined && world.pods[i].state !== 'delivered';
    const named = new Set(style.trips.flat());
    const trip =
      style.trips.find((t) => t.some(due)) ??
      world.pods.map((_, i) => [i]).find(([i]) => !named.has(i!) && due(i!));
    const pod = trip?.find((i) => world.pods[i]!.state === 'waiting');

    // Sit on a pad until serviced, or on open ground for a moment.
    if (ship.landed) {
      descending = false;
      path = null;
      if (ship.landedOn === null && restAt && !rested) {
        rested = true;
        restSince = world.tick;
      }
      const serving =
        ship.landedOn !== null && (ship.fuel < SHIP.fuel - 2 || ship.shield < SHIP.shield - 5);
      if (serving || (ship.landedOn === null && world.tick - restSince < 60)) {
        doing = serving ? 'servicing' : 'resting on open ground';
        return;
      }
      takingOff = world.tick + 45;
    }
    if (world.tick < takingOff) {
      doing = 'take-off';
      steer(me, 0, -110, null, 0.3);
      return;
    }

    if (style.rest && !rested && trip === style.trips[0] && pod !== undefined) {
      restAt ??= restSpot(world, clearance(world.level.terrain), pods[pod]!);
      if (restAt) {
        doing = 'open-ground landing';
        return land(world, me, restAt);
      }
    }
    // Low on fuel, top up: on the climb home only if the stop is on the way.
    const onTheWay =
      spare !== undefined &&
      (pod !== undefined || (away(spare) < away(home) && spare.y < me.y + 120));
    if (onTheWay && ship.fuel < style.refuelBelow) {
      doing = 'refuel';
      return land(world, me, padSpot(spare));
    }
    if (pod === undefined) {
      doing = 'home';
      return land(world, me, padSpot(home));
    }
    const target = pods[pod]!;
    doing = `pod ${pod + 1}`;
    if (style.fightTurret) {
      // The first turret in reach and in plain sight, on the floor or level with the ship.
      const turret = world.turrets.find(
        (t) =>
          Math.hypot(t.x - me.x, t.y - me.y) < 130 &&
          t.y - me.y > -20 &&
          raycast(world.level.terrain, me.x, me.y, t.x, t.y - 6) === null,
      );
      if (turret) {
        const dx = turret.x - me.x;
        const dy = turret.y - me.y;
        const dist = Math.hypot(dx, dy);
        doing = 'turret fight';
        anchor ??= { x: me.x, y: Math.min(me.y, turret.y - 25) };
        const nx = (dx / dist) * 270 - me.vx;
        const ny = (dy / dist) * 270 - me.vy;
        const steady = me.vy < 32 && Math.abs(me.vx) < 35;
        return hover(world, me, anchor, steady ? { x: nx, y: ny } : null);
      }
    }
    travel(world, me, target, false);
  }

  return {
    control(world) {
      const ship = world.ships[0]!;
      history.push({
        tick: world.tick,
        x: ship.x,
        y: ship.y,
        vx: ship.vx,
        vy: ship.vy,
        angle: ship.angle,
      });
      while (history.length > 2 && history[1]!.tick <= world.tick - style.delay) history.shift();
      // A respawn jumps; do not guess from a life ago.
      const last = history[history.length - 2];
      if (last && Math.hypot(ship.x - last.x, ship.y - last.y) > 40)
        history.splice(0, history.length - 1);
      if (world.tick >= next) {
        decide(world);
        next = world.tick + style.decide;
      }
      const input = planned(world.tick);
      // Called less than once a step (in a browser), the keys stayed down in between.
      for (let t = Math.max(logged + 1, world.tick - 60); t < world.tick; t++) log.set(t, held);
      log.set(world.tick, input);
      logged = world.tick;
      held = input;
      for (const t of log.keys()) if (t < world.tick - 120) log.delete(t);
      return input;
    },
    status: () => doing,
    hops: () => hops,
  };
}
