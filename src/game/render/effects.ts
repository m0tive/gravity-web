/** Turns sim events into debris, blasts, shake and hit flashes. Uses Math.random freely. */
import { BOMB, CRASH, GUN, LANDING, SHIP } from '../config.ts';
import { Material, type Ship, type ShotKind, type World } from '../types.ts';
import { C, playerColour } from './palette.ts';
import { Particles } from './particles.ts';
import type { Theme } from './themes.ts';

/** Colour ramps for particles, young to old. Earth is thrown in the colours of the theme. */
export function rampsFor(theme: Theme): readonly (readonly string[])[] {
  return [
    [C.yellow, C.orange, C.red], // 0 fire
    [theme.rim, theme.light], // 1 dirt, light
    [theme.light, theme.main], // 2 dirt, dark
    [C.white, C.yellow], // 3 spark
    [C.grey], // 4 smoke
    [C.white, C.cyan], // 5 cyan
    [C.cream, C.orange], // 6 orange
    [theme.rim], // 7 dirt dust
    [C.ice, C.azure, C.blue], // 8 rock chips
  ];
}

const FIRE = 0;
const DIRT = 1;
const DARK_DIRT = 2;
const SPARK = 3;
const SMOKE = 4;
const CYAN = 5;
const DUST = 7;
const ROCK = 8;
const playerRamp = (player: number) => CYAN + (player % 2);
/** Long enough to be seen once. */
const FLASH = 0.04;

export interface Ring {
  x: number;
  y: number;
  age: number;
  span: number;
  radius: number;
  colour: string;
}

/** An explosion: a disc and then a ring, stepping through flat colours. */
export interface Blast {
  x: number;
  y: number;
  radius: number;
  age: number;
}

export const BLAST_FRAME = 0.06;

export interface Boom {
  x: number;
  y: number;
  /** Peak shake in pixels, fading over SHAKE_TIME. */
  strength: number;
  age: number;
}

export const SHAKE_TIME = 0.4;

const between = (a: number, b: number) => a + Math.random() * (b - a);

interface ImpactLook {
  /** A full explosion with shake, rather than a few sparks. */
  explodes: boolean;
  /** Size of the dirt burst when it digs. */
  crater: number;
  /** Chips thrown off rock or metal within `reach`. */
  chips: { reach: number; count: number; speed: number; size: number };
}

const SMALL_IMPACT: ImpactLook = {
  explodes: false,
  crater: GUN.crater,
  chips: { reach: 3, count: 4, speed: 45, size: 1 },
};

const IMPACT_LOOKS: Record<ShotKind, ImpactLook> = {
  bullet: SMALL_IMPACT,
  bomb: {
    explodes: true,
    crater: BOMB.crater,
    chips: { reach: 8, count: 22, speed: 110, size: 2 },
  },
  turret: SMALL_IMPACT,
};

export class Effects {
  readonly particles = new Particles();
  readonly rings: Ring[] = Array.from({ length: 12 }, () => ({
    x: 0,
    y: 0,
    age: 1,
    span: 0,
    radius: 0,
    colour: C.white,
  }));
  readonly blasts: Blast[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, radius: 0, age: 9 }));
  readonly booms: Boom[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, strength: 0, age: 9 }));
  /** Seconds of white flash left per player. */
  readonly flash = [0, 0];
  private ringNext = 0;
  private boomNext = 0;
  private blastNext = 0;
  private readonly wasLanded: (boolean | undefined)[] = [];
  private steps = 0;

  private materialNear(world: World, x: number, y: number, reach: number): Material {
    const { cells, width, height } = world.level.terrain;
    for (let k = 1; k <= reach; k++) {
      for (const [dx, dy] of [
        [0, k],
        [0, -k],
        [k, 0],
        [-k, 0],
      ] as const) {
        const cx = Math.floor(x + dx);
        const cy = Math.floor(y + dy);
        if (cx < 0 || cy < 0 || cx >= width || cy >= height) return Material.Rock;
        const m = cells[cy * width + cx] as Material;
        if (m !== Material.Empty) return m;
      }
    }
    return Material.Empty;
  }

  /** Earth thrown out of a fresh hole: square clods that settle, and grit. */
  private dirtBurst(x: number, y: number, radius: number) {
    const clods = Math.round(6 + radius * 2.5);
    for (let i = 0; i < clods; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * 0.7 * Math.sqrt(Math.random());
      const speed = between(20, 40 + radius * 5);
      this.particles.spawn(
        x + Math.cos(a) * r,
        y + Math.sin(a) * r,
        Math.cos(a) * speed,
        Math.sin(a) * speed - between(20, 60),
        between(0.5, radius > 12 ? 1.6 : 0.9),
        i % 3 === 0 ? DIRT : DARK_DIRT,
        i % 6 === 0 ? 3 : i % 2 === 0 ? 2 : 1,
        170,
        0.5,
        2,
      );
    }
    this.burst(x, y, Math.round(radius * 0.6), 20 + radius * 2, 0.5, DUST, 1, 0, 2, 0);
  }

  /** A few single pixels kicked out sideways from under the feet. */
  private dust(world: World, ship: Ship, strength: number) {
    const y = ship.y + SHIP.radius;
    const ramp = this.materialNear(world, ship.x, y - 1, 4) === Material.Dirt ? DUST : SMOKE;
    for (const side of [-1, 1]) {
      for (let i = 0; i < strength; i++) {
        this.particles.spawn(
          ship.x + (side * LANDING.legSpan) / 2,
          y - 1,
          side * between(10, 45),
          between(-16, -2),
          between(0.2, 0.5),
          ramp,
          1,
          20,
          3,
          0,
        );
      }
    }
  }

  /** Smoke from a hurt ship, thicker the worse it is. */
  private damageSmoke(ship: Ship) {
    const left = ship.shield / SHIP.shield;
    if (left >= 0.5) return;
    const bad = left < 0.25;
    if (this.steps % (bad ? 2 : 6) !== 0) return;
    this.particles.spawn(
      ship.x + between(-3, 3),
      ship.y + between(-3, 1),
      ship.vx * 0.2 + between(-8, 8),
      ship.vy * 0.2 - between(10, 22),
      between(0.5, bad ? 1.4 : 0.9),
      SMOKE,
      bad ? 2 : 1,
      -10,
      1.2,
      0,
    );
    if (bad && this.steps % 12 === 0) this.burst(ship.x, ship.y, 2, 40, 0.3, FIRE, 1, 40, 1, 0);
  }

  private burst(
    x: number,
    y: number,
    count: number,
    speed: number,
    life: number,
    ramp: number,
    size: number,
    gravity: number,
    drag: number,
    solid = 1,
  ) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.25 + 0.75 * Math.random());
      this.particles.spawn(
        x,
        y,
        Math.cos(a) * v,
        Math.sin(a) * v,
        life * between(0.5, 1),
        ramp,
        size,
        gravity,
        drag,
        solid,
      );
    }
  }

  private ring(x: number, y: number, radius: number, span: number, colour: string) {
    const r = this.rings[this.ringNext]!;
    this.ringNext = (this.ringNext + 1) % this.rings.length;
    Object.assign(r, { x, y, radius, span, colour, age: 0 });
  }

  private shake(x: number, y: number, strength: number) {
    const b = this.booms[this.boomNext]!;
    this.boomNext = (this.boomNext + 1) % this.booms.length;
    Object.assign(b, { x, y, strength, age: 0 });
  }

  private explode(x: number, y: number, scale: number) {
    const b = this.blasts[this.blastNext]!;
    this.blastNext = (this.blastNext + 1) % this.blasts.length;
    Object.assign(b, { x: Math.round(x), y: Math.round(y), radius: 9 * scale, age: 0 });
    // Not stopped by terrain: a blast starts against a wall as often as not.
    this.burst(x, y, Math.round(8 * scale), 90 * scale, 0.5, FIRE, 2, 60, 2, 0);
    this.burst(x, y, Math.round(4 * scale), 150 * scale, 0.35, SPARK, 1, 90, 1.5);
  }

  step(world: World): void {
    this.steps++;
    for (const ship of world.ships) {
      const was = this.wasLanded[ship.player];
      this.wasLanded[ship.player] = ship.alive ? ship.landed : undefined;
      if (!ship.alive) continue;
      if (was !== undefined && was !== ship.landed) this.dust(world, ship, ship.landed ? 7 : 5);
      this.damageSmoke(ship);
      if (!ship.thrusting || this.steps % 4 !== 0) continue;
      const fx = Math.sin(ship.angle);
      const fy = -Math.cos(ship.angle);
      const speed = between(60, 100);
      this.particles.spawn(
        ship.x - fx * 8,
        ship.y - fy * 8,
        ship.vx - fx * speed + between(-14, 14),
        ship.vy - fy * speed + between(-14, 14),
        between(0.15, 0.3),
        FIRE,
        1,
        25,
        2,
      );
    }
    for (const event of world.events) {
      switch (event.type) {
        case 'shot':
          this.burst(event.x, event.y, 3, 45, 0.1, SPARK, 1, 0, 2);
          break;
        case 'impact': {
          const { x, y } = event;
          const { explodes, crater, chips } = IMPACT_LOOKS[event.kind];
          if (explodes) {
            this.explode(x, y, 1.6);
            this.shake(x, y, 3);
          } else {
            this.burst(x, y, 6, 70, 0.22, SPARK, 1, 80, 2, 0);
          }
          if (event.dug) {
            this.dirtBurst(x, y, crater);
          } else {
            const material = this.materialNear(world, x, y, chips.reach);
            if (material === Material.Rock || material === Material.Metal) {
              this.burst(x, y, chips.count, chips.speed, 0.6, ROCK, chips.size, 170, 0.6);
            }
          }
          break;
        }
        case 'bump':
          if (event.damage > 0) {
            const hard = Math.min(60, event.damage);
            this.burst(event.x, event.y, 6 + hard, 60 + hard * 2, 0.45, SPARK, 1, 120, 1, 0);
            this.flash[event.player] = FLASH;
            this.shake(event.x, event.y, Math.min(3, hard / 12));
          }
          if (event.dug) this.dirtBurst(event.x, event.y, 7);
          break;
        case 'plough':
          // A handful of earth: it comes a few times a second while the ship digs.
          this.burst(event.x, event.y, 5, 45, 0.45, DUST, 1, 90, 2, 0);
          this.burst(event.x, event.y, 3, 35, 0.5, DARK_DIRT, 2, 150, 1, 0);
          break;
        case 'scrape':
          this.burst(event.x, event.y - 1, 16, 75, 0.35, SPARK, 1, 120, 2, 0);
          this.flash[event.player] = FLASH;
          break;
        case 'shipHit':
          this.burst(event.x, event.y, 12, 90, 0.3, SPARK, 1, 60, 2);
          this.flash[event.player] = FLASH;
          break;
        case 'shipLost':
          this.explode(event.x, event.y, 1.8);
          if (event.dug) this.dirtBurst(event.x, event.y, CRASH.lostCrater);
          this.burst(event.x, event.y, 26, 120, 1.3, playerRamp(event.player), 2, 90, 0.8);
          this.shake(event.x, event.y, 4);
          break;
        case 'turretLost':
          this.explode(event.x, event.y, 1.2);
          this.burst(event.x, event.y, 14, 110, 1, SMOKE, 2, 130, 0.5);
          this.shake(event.x, event.y, 2);
          break;
        case 'chip':
          // A speck or two of earth where a fragment bit in.
          this.burst(event.x, event.y, 1 + (this.steps % 2), 30, 0.35, DUST, 1, 90, 2, 0);
          break;
        case 'respawn':
          this.ring(event.x, event.y, 20, 0.5, playerColour(event.player).main);
          break;
        case 'pickup':
          this.burst(event.x, event.y, 26, 70, 0.6, CYAN, 1, -10, 2.5, 0);
          this.ring(event.x, event.y, 16, 0.35, C.cyan);
          break;
        case 'deliver':
          this.burst(event.x, event.y, 30 + 10 * event.count, 100, 0.9, CYAN, 1, 40, 2, 0);
          this.burst(event.x, event.y, 20, 80, 0.8, SPARK, 1, 40, 2, 0);
          this.ring(event.x, event.y, 30, 0.5, C.white);
          break;
      }
    }
  }

  update(dt: number, isSolid: (x: number, y: number) => boolean): void {
    this.particles.update(dt, isSolid);
    for (const r of this.rings) r.age += dt;
    for (const b of this.booms) b.age += dt;
    for (const b of this.blasts) b.age += dt;
    this.flash[0] = this.flash[0]! - dt;
    this.flash[1] = this.flash[1]! - dt;
  }

  /** Shake strength felt by a view looking at (x, y). */
  shakeAt(x: number, y: number): number {
    let strength = 0;
    for (const b of this.booms) {
      if (b.age >= SHAKE_TIME) continue;
      const near = 1 - Math.min(1, Math.hypot(b.x - x, b.y - y) / 320);
      strength = Math.max(strength, b.strength * near * (1 - b.age / SHAKE_TIME));
    }
    return strength;
  }
}
