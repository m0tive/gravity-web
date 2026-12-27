/**
 * Every tuning number that more than one module needs.
 * Units: world pixels (1 terrain cell = 1 world px), seconds, radians.
 */

/** Fixed simulation step. The sim never sees any other dt. */
export const DT = 1 / 60;

/** Level text: one character is a TILE x TILE square of terrain. */
export const TILE = 16;

/** A duel view's shorter side shows roughly this many world pixels. */
export const VIEW_SHORT_SIDE = 260;

/**
 * How much cave a solo view shows. The same for every level, so the ship is always the same size.
 * Upright: about this width (half of a 24 tile map). Wide: at least this width (a whole one),
 * unless that would leave less than `minHeight`.
 */
export const VIEW = { uprightWidth: 384, wideWidth: 768, minHeight: 320 } as const;

export const SHIP = {
  /** Collision circle; the drawn ship is about 2 * radius long. */
  radius: 7,
  thrust: 130,
  /** Fraction of velocity lost per second. */
  drag: 0.2,
  maxSpeed: 160,
  turnRate: 4.4,
  /** Seconds of full thrust in a full tank. */
  fuel: 40,
  shield: 100,
  bombs: 4,
  /** Extra mass per carried pod, as a fraction of the ship's own. */
  podMass: 0.35,
  respawnDelay: 1.6,
  /** No damage for this long after a respawn. */
  spawnGrace: 2,
} as const;

/** Default downward acceleration; a level can override it. */
export const GRAVITY = 42;

/** Touching ground slower than this never hurts. Above it, damage grows with impact speed. */
export const IMPACT = { safeSpeed: 38, damagePerSpeed: 1, bounce: 0.35 } as const;

/**
 * Coming down on the legs: slower and more upright than this is a landing, and costs nothing.
 * `maxSlope` is how far from level the ground may be, measured between the two feet, which are
 * `legSpan` apart. Pads are always level.
 */
export const LANDING = { maxSpeed: 60, maxAngle: 0.5, maxSlope: 0.3, legSpan: 12 } as const;

/**
 * Flying into dirt at `CRASH.minSpeed` or more, or with the engine pushing into it, the ship
 * ploughs on (down to `IMPACT.safeSpeed`) and pays as it goes, as in Gravity Force 2 but gentler.
 * Rock and metal still stop it.
 *
 * `cost` and `drag` are shield and speed (px/s) lost per px of tunnel as wide as the ship; a
 * graze that shaves less pays less. A full shield is 62 px, about four and a half ship lengths.
 * With `drag` 4 the engine holds a ship at about 32 px/s in dirt, two seconds of shield. A crash
 * at `CRASH.minSpeed` or more costs what it would against rock, paid at once, and the digging it
 * does comes out of that. `push` is how squarely the engine must point into the ground: the cosine
 * of the angle, so 0.5 is within 60 degrees.
 */
export const PLOUGH = {
  cost: 1.6,
  drag: 4,
  push: 0.5,
  /** Once biting, it ploughs on down to `IMPACT.safeSpeed` for this long after the last bite. */
  bite: 0.1,
  /** Seconds between the sounds and dust of digging. */
  every: 0.3,
} as const;

/** A hard hit also knocks a hole in dirt: radius per unit of impact speed, up to `maxCrater`. */
export const CRASH = { minSpeed: 70, craterPerSpeed: 0.07, maxCrater: 9, lostCrater: 18 } as const;

/** Per second, while landed on a pad you may use. */
export const PAD_SERVICE = { fuel: 12, shield: 30, bombs: 1 } as const;

/**
 * A shot's crater is a little wider than the ship, so a player can shoot a tunnel and fly it.
 * It reaches barely further than a turret does: no sniping from safety.
 */
export const GUN = { speed: 270, cooldown: 0.16, life: 0.75, damage: 14, crater: 9 } as const;
export const BOMB = { speed: 60, cooldown: 0.5, life: 6, damage: 70, crater: 22 } as const;
export const TURRET = {
  range: 190,
  cooldown: 1.5,
  speed: 120,
  life: 2.2,
  damage: 22,
  /** The same shot as a cannon's, so it digs the same. Its own footing is out of its reach. */
  crater: GUN.crater,
  hp: 40,
  radius: 8,
} as const;

/** Thickness of the metal on top of a pad. Over a drop this lattice is all there is of it. */
export const PAD_SLAB = 5;

/**
 * Hot bits thrown off an explosion. Each one digs a small pit where it lands in dirt, so keep
 * `pit` small: flat ground must stay fit to land on. Counts and ranges are [least, most].
 */
export const FRAGMENT = {
  ship: [14, 24],
  turret: [10, 14],
  bomb: [10, 16],
  /** Launch speed. */
  speed: [25, 130],
  /** Seconds before one burns out in mid air. */
  life: [1, 2],
  /** Pit radius. */
  pit: [1.5, 2.3],
  /** Share of the wreck's velocity they keep. */
  inherit: 0.4,
  /** Share of them drawn two pixels wide. */
  big: 0.2,
  /** Most alive at once. */
  max: 200,
} as const;

export const POD_RADIUS = 6;
export const SOLO_LIVES = 3;
export const DUEL_KILLS = 5;
