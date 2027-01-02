/**
 * The contract between sim, levels, render, input and audio.
 * World space: x right, y down, in world pixels. Angle 0 points up, clockwise is positive,
 * so "forward" is (sin a, -cos a).
 */

/** Terrain cell materials. Only Dirt can be destroyed. */
export const Material = { Empty: 0, Dirt: 1, Rock: 2, Metal: 3 } as const;
export type Material = (typeof Material)[keyof typeof Material];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One byte per world pixel. Everything outside the map counts as Rock. */
export interface Terrain {
  width: number;
  height: number;
  cells: Uint8Array;
  /** Areas changed since the renderer last looked. The sim pushes, the renderer empties it. */
  dirty: Rect[];
  /** Present once digging is being recorded, for rewinding and hashing (sim/snapshot.ts). */
  log?: DigLog;
}

/** The cells dug since recording began, in order. */
export interface DigLog {
  cells: number[];
  /** Sum of a hash of each cell in `cells`, so that the order does not matter. */
  hash: number;
}

export type Mode = 'solo' | 'duel';

/** A level as written by hand (and, later, by the editor). See DESIGN.md §6. */
export interface LevelSource {
  id: string;
  name: string;
  /** One or two short sentences shown before the level starts. */
  brief: string;
  mode: Mode;
  /** Seeds the rough edges of the caves, so a level always looks the same. */
  seed: number;
  gravity?: number;
  /** The right half is the left half seen in a mirror, rough edges and all (compile.ts). */
  mirror?: boolean;
  /** Defaults to 'alien'. */
  theme?: 'alien' | 'arctic' | 'meadow';
  rows: string[];
  /**
   * Spots for weapon crates, in tiles (x is the column, y the row, from 0). Nothing uses them
   * yet: special weapons come later.
   */
  crates?: Point[];
}

export interface PadDef {
  /** Left end and top surface. */
  x: number;
  y: number;
  width: number;
  /** Team that starts there and brings its pods there, or null. Any ship is served on any pad. */
  owner: number | null;
}

export interface TurretDef {
  /** Centre of the turret, sitting on its wall. */
  x: number;
  y: number;
  /** Direction pointing away from the wall. */
  angle: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface PodDef extends Point {
  /** Weighs as much as HEAVY_POD ordinary pods. */
  heavy?: boolean;
}

/** A level turned into terrain. Compile a fresh one per game: the sim digs into `terrain`. */
export interface Level {
  id: string;
  name: string;
  brief: string;
  mode: Mode;
  gravity: number;
  theme: 'alien' | 'arctic' | 'meadow';
  terrain: Terrain;
  pads: PadDef[];
  /** Start position (ship centre, resting on a pad) per team. Two ships of a team start beside it. */
  starts: Point[];
  turrets: TurretDef[];
  pods: PodDef[];
  /** Middles of the weapon crate spots, in pixels. Not drawn, and nothing uses them yet. */
  crates: Point[];
}

export interface ShipInput {
  /** -1 (left) to 1 (right). Ignored while `heading` is set. */
  turn: number;
  /** Turn towards this angle at the ship's normal turn rate (touch stick), or null. */
  heading: number | null;
  thrust: boolean;
  fire: boolean;
  bomb: boolean;
}

export const NO_INPUT: Readonly<ShipInput> = {
  turn: 0,
  heading: null,
  thrust: false,
  fire: false,
  bomb: false,
};

export interface Ship {
  /** Seat: index into world.ships and into the inputs. */
  player: number;
  /** Seats 0 and 2 are team 0, 1 and 3 team 1. Solo is team 0. */
  team: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  /** State at the previous step, for drawing between steps. */
  prevX: number;
  prevY: number;
  prevAngle: number;
  alive: boolean;
  /** Seconds until respawn while dead. */
  respawnIn: number;
  /** Seconds of invulnerability left. */
  grace: number;
  /** Engine burning this step (false with an empty tank). */
  thrusting: boolean;
  /** Resting safely on its legs: on a pad, or on any ground flat and wide enough. */
  landed: boolean;
  /** Index into world.level.pads while landed on a pad it may use, else null. */
  landedOn: number | null;
  fuel: number;
  shield: number;
  bombs: number;
  /** Weight on board, in ordinary pods: a heavy one counts HEAVY_POD. */
  cargo: number;
  gunCooldown: number;
  bombCooldown: number;
  /** Solo: ships left including this one. Duel: Infinity, or 0 once the player has left. */
  lives: number;
  /**
   * Has dug its way into dirt and is not yet well clear of it: dirt counts only where its outline
   * touches, not its circle. See sim/print.ts.
   */
  carved: boolean;
  /**
   * The way into the surface it last dug in by (a unit vector, or zero if the engine drove it):
   * what speed into that is judged by.
   */
  wallX: number;
  wallY: number;
  /** Seconds until ploughing or scraping may make itself heard again. */
  grindIn: number;
  /** Seconds spent dry, at rest and off any pad. On the ship so that a copied World keeps it. */
  strandedFor: number;
}

export type ShotKind = 'bullet' | 'bomb' | 'turret';

export interface Shot {
  kind: ShotKind;
  /** Player index, or -1 for turrets. */
  owner: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
}

export interface Turret extends TurretDef {
  hp: number;
  cooldown: number;
  /** Where the barrel points now. */
  aim: number;
}

export interface Pod extends Point {
  /** 'waiting' in the cave, 'carried' by `carrier`, or 'delivered'. */
  state: 'waiting' | 'carried' | 'delivered';
  carrier: number | null;
}

/** A hot bit of an explosion. It hurts nobody; where it lands in dirt it digs a small pit. */
export interface Fragment {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  /** The life it started with. */
  span: number;
  /** Drawn width in pixels. */
  size: 1 | 2;
}

/** What did the damage that destroyed a ship. */
export type LossCause =
  | { by: 'shot'; kind: ShotKind; owner: number }
  /** Flew into the ground. `dry` if the tank was empty. */
  | { by: 'crash'; dry: boolean }
  /** Lay over on hard ground until the shield wore through. */
  | { by: 'scrape' }
  /** Out of fuel, at rest, nowhere to refuel. */
  | { by: 'stranded' };

/** Things that happened during the last step, for sound, particles and rumble. */
export type GameEvent =
  /** `owner` is a player index, or -1 for turrets. */
  | { type: 'shot'; kind: ShotKind; owner: number; x: number; y: number }
  /** A shot ended. `dug` is true if it removed dirt. */
  | { type: 'impact'; kind: ShotKind; owner: number; x: number; y: number; dug: boolean }
  /** The ship hit terrain. */
  | { type: 'bump'; player: number; x: number; y: number; damage: number; dug: boolean }
  /** The ship is ploughing through dirt. (x, y) is where it digs. A few a second at most. */
  | { type: 'plough'; player: number; x: number; y: number }
  /** The ship lies over on hard ground, losing shield. (x, y) is under it. A few a second at most. */
  | { type: 'scrape'; player: number; x: number; y: number }
  | { type: 'shipHit'; player: number; x: number; y: number }
  | { type: 'shipLost'; player: number; x: number; y: number; dug: boolean; cause: LossCause }
  | { type: 'respawn'; player: number; x: number; y: number }
  /** `pad` is null for a landing on open ground. */
  | { type: 'land'; player: number; pad: number | null }
  | { type: 'pickup'; player: number; x: number; y: number }
  | { type: 'deliver'; player: number; count: number; x: number; y: number }
  | { type: 'turretLost'; x: number; y: number }
  /** A fragment dug its pit. */
  | { type: 'chip'; x: number; y: number }
  | { type: 'fuelLow'; player: number }
  | { type: 'end'; status: 'won' | 'lost'; winner: number | null };

export interface World {
  level: Level;
  tick: number;
  status: 'playing' | 'won' | 'lost';
  /** The team that won a duel, or null. */
  winner: number | null;
  /** Points per team. */
  scores: number[];
  ships: Ship[];
  shots: Shot[];
  turrets: Turret[];
  pods: Pod[];
  fragments: Fragment[];
  /** Seed of the sim's own random numbers. */
  rng: number;
  /** Replaced at every step. */
  events: GameEvent[];
}
