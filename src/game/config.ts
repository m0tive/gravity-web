/**
 * Every tuning number that more than one module needs.
 * Units: world pixels (1 terrain cell = 1 world px), seconds, radians.
 */

/** Fixed simulation step. The sim never sees any other dt. */
export const DT = 1 / 60;

/** Level text: one character is a TILE x TILE square of terrain. */
export const TILE = 16;

/** The shorter side of a view shows roughly this many world pixels. */
export const VIEW_SHORT_SIDE = 260;

export const SHIP = {
  /** Collision circle; the drawn ship is about 2 * radius long. */
  radius: 7,
  thrust: 130,
  /** Fraction of velocity lost per second. */
  drag: 0.12,
  maxSpeed: 230,
  turnRate: 4.4,
  /** Seconds of full thrust in a full tank. */
  fuel: 45,
  shield: 100,
  bombs: 4,
  /** Extra mass per carried pod, as a fraction of the ship's own. */
  podMass: 0.25,
  respawnDelay: 1.6,
  /** No damage for this long after a respawn. */
  spawnGrace: 2,
} as const;

/** Default downward acceleration; a level can override it. */
export const GRAVITY = 42;

/** Touching ground slower than this never hurts. Above it, damage grows with impact speed. */
export const IMPACT = { safeSpeed: 38, damagePerSpeed: 0.75, bounce: 0.35 } as const;

/** Good enough to count as a landing on a pad. */
export const LANDING = { maxSpeed: 60, maxAngle: 0.5 } as const;

/** Per second, while landed on a pad you may use. */
export const PAD_SERVICE = { fuel: 12, shield: 30, bombs: 1 } as const;

export const GUN = { speed: 270, cooldown: 0.16, life: 1.4, damage: 14, crater: 4 } as const;
export const BOMB = { speed: 60, cooldown: 0.5, life: 6, damage: 70, crater: 22 } as const;
export const TURRET = {
  range: 190,
  cooldown: 1.5,
  speed: 120,
  life: 2.2,
  damage: 16,
  crater: 0,
  hp: 40,
  radius: 8,
} as const;

export const POD_RADIUS = 6;
export const SOLO_LIVES = 3;
export const DUEL_KILLS = 5;
