/** Turns sim events into particles, shock rings, shake and hit flashes. Uses Math.random freely. */
import { BOMB, CRASH, GUN, LANDING, SHIP } from '../config.ts';
import { Material, type Ship, type World } from '../types.ts';
import { Particles } from './particles.ts';

/** Colour ramps for particles, young to old. */
export const RAMPS = [
  ['#ffffff', '#ffe58a', '#ffa23c', '#d9482a', '#6a2440'], // 0 fire
  ['#ffd28a', '#d6863d', '#ad5d2a', '#7e3d1f'], // 1 dirt, light
  ['#ad5d2a', '#7e3d1f', '#66301b', '#4f2419'], // 2 dirt, dark
  ['#ffffff', '#fff2b0', '#ffc24a'], // 3 spark
  ['#c9c4e8', '#7d76a8', '#4c4670', '#2f2a4a'], // 4 smoke
  ['#ffffff', '#b8fff0', '#00ffd1', '#008f86'], // 5 cyan
  ['#ffffff', '#ffd9a8', '#ff9a4d', '#a84a2c'], // 6 orange
  ['#c9925e', '#a8744c', '#80543c'], // 7 dirt dust
  ['#a9bfe0', '#6c81aa', '#4c5c7f', '#333f5d'], // 8 rock chips
] as const;

const FIRE = 0;
const DIRT = 1;
const DARK_DIRT = 2;
const SPARK = 3;
const SMOKE = 4;
const CYAN = 5;
const DUST = 7;
const ROCK = 8;
/** Ramps drawn see-through, as clouds. */
export const HAZE: readonly number[] = [SMOKE, DUST];
const playerRamp = (player: number) => CYAN + (player === 1 ? 1 : 0);

export interface Ring {
  x: number;
  y: number;
  age: number;
  span: number;
  radius: number;
  colour: string;
}

export interface Boom {
  x: number;
  y: number;
  /** Peak shake in pixels, fading over SHAKE_TIME. */
  strength: number;
  age: number;
}

export const SHAKE_TIME = 0.4;

const between = (a: number, b: number) => a + Math.random() * (b - a);

export class Effects {
  readonly particles = new Particles();
  readonly rings: Ring[] = Array.from({ length: 12 }, () => ({
    x: 0,
    y: 0,
    age: 1,
    span: 0,
    radius: 0,
    colour: '#fff',
  }));
  readonly booms: Boom[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, strength: 0, age: 9 }));
  /** Seconds of white flash left per player. */
  readonly flash = [0, 0];
  private ringNext = 0;
  private boomNext = 0;
  private readonly wasLanded: (boolean | undefined)[] = [];
  private steps = 0;

  /** Whether the sim dug within reach of a point since the last draw. */
  private dugNear(world: World, x: number, y: number) {
    return world.level.terrain.dirty.some(
      (r) => x > r.x - 14 && y > r.y - 14 && x < r.x + r.w + 14 && y < r.y + r.h + 14,
    );
  }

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

  /** Earth thrown out of a fresh hole: clods that settle, grit and dust. */
  private dirtBurst(x: number, y: number, radius: number) {
    const big = radius > 12;
    const clods = Math.round(6 + radius * 3);
    for (let i = 0; i < clods; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * 0.7 * Math.sqrt(Math.random());
      const speed = between(20, 40 + radius * 5);
      this.particles.spawn(
        x + Math.cos(a) * r,
        y + Math.sin(a) * r,
        Math.cos(a) * speed,
        Math.sin(a) * speed - between(20, 60),
        between(0.6, big ? 1.9 : 1.1),
        i % 3 === 0 ? DIRT : DARK_DIRT,
        i % 7 === 0 ? (big ? 4 : 3) : i % 2 === 0 ? 2 : 1,
        170,
        0.5,
        2,
      );
    }
    const clouds = Math.round(4 + radius * 0.8);
    this.burst(x, y, clouds, 14 + radius * 2.2, 0.8, DUST, big ? 6 : 3, -6, 2.5, 0);
  }

  /** Puffs kicked out sideways from under the feet. */
  private dust(world: World, ship: Ship, strength: number) {
    const y = ship.y + SHIP.radius;
    const ramp = this.materialNear(world, ship.x, y - 1, 4) === Material.Dirt ? DUST : SMOKE;
    for (const side of [-1, 1]) {
      for (let i = 0; i < strength; i++) {
        this.particles.spawn(
          ship.x + (side * LANDING.legSpan) / 2,
          y - 2,
          side * between(10, 55),
          between(-18, -2),
          between(0.3, 0.7),
          ramp,
          i % 2 ? 2 : 3,
          10,
          3.5,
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
    if (this.steps % (bad ? 2 : 7) !== 0) return;
    this.particles.spawn(
      ship.x + between(-3, 3),
      ship.y + between(-3, 1),
      ship.vx * 0.2 + between(-8, 8),
      ship.vy * 0.2 - between(10, 22),
      between(0.6, bad ? 1.5 : 1),
      SMOKE,
      bad ? 5 : 3,
      -10,
      1.2,
      0,
    );
    if (bad && this.steps % 12 === 0) this.burst(ship.x, ship.y, 2, 40, 0.3, FIRE, 2, 40, 1, 0);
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
    // Not stopped by terrain: a blast starts against a wall as often as not.
    this.burst(x, y, Math.round(26 * scale), 90 * scale, 0.45, FIRE, 2, 30, 3, 0);
    this.burst(x, y, Math.round(8 * scale), 30, 0.35, FIRE, 3, 0, 3, 0);
    this.burst(x, y, Math.round(14 * scale), 170 * scale, 0.35, SPARK, 1, 90, 1.5);
    this.burst(x, y, Math.round(10 * scale), 28, 1.1, SMOKE, 2, -18, 1.5, 0);
    this.ring(x, y, 22 * scale, 0.28, '#ffd9a8');
  }

  step(world: World): void {
    this.steps++;
    for (const ship of world.ships) {
      const was = this.wasLanded[ship.player];
      this.wasLanded[ship.player] = ship.alive ? ship.landed : undefined;
      if (!ship.alive) continue;
      if (was !== undefined && was !== ship.landed) this.dust(world, ship, ship.landed ? 7 : 5);
      this.damageSmoke(ship);
      if (!ship.thrusting) continue;
      const fx = Math.sin(ship.angle);
      const fy = -Math.cos(ship.angle);
      const side = between(-1.2, 1.2);
      const speed = between(60, 110);
      this.particles.spawn(
        ship.x - fx * 8 - fy * side,
        ship.y - fy * 8 + fx * side,
        ship.vx - fx * speed + between(-14, 14),
        ship.vy - fy * speed + between(-14, 14),
        between(0.15, 0.38),
        FIRE,
        1,
        25,
        2,
      );
    }
    for (const event of world.events) {
      switch (event.type) {
        case 'shot':
          this.burst(event.x, event.y, 4, 45, 0.12, SPARK, 1, 0, 2);
          break;
        case 'impact': {
          const { x, y, kind } = event;
          const bomb = kind === 'bomb';
          if (bomb) {
            this.explode(x, y, 1.6);
            this.shake(x, y, 3);
          } else {
            this.burst(x, y, 6, 70, 0.22, SPARK, 1, 80, 2, 0);
          }
          if (event.dug) {
            this.dirtBurst(x, y, bomb ? BOMB.crater : GUN.crater);
          } else {
            const material = this.materialNear(world, x, y, bomb ? 8 : 3);
            if (material === Material.Rock || material === Material.Metal) {
              this.burst(x, y, bomb ? 22 : 4, bomb ? 110 : 45, 0.6, ROCK, bomb ? 2 : 1, 170, 0.6);
            }
          }
          break;
        }
        case 'bump':
          if (event.damage > 0) {
            const hard = Math.min(60, event.damage);
            this.burst(event.x, event.y, 6 + hard, 60 + hard * 2, 0.45, SPARK, 1, 120, 1, 0);
            this.flash[event.player] = 0.08 + hard / 300;
            this.shake(event.x, event.y, Math.min(3, hard / 12));
          }
          if (this.dugNear(world, event.x, event.y)) this.dirtBurst(event.x, event.y, 7);
          break;
        case 'shipHit':
          this.burst(event.x, event.y, 12, 90, 0.3, SPARK, 1, 60, 2);
          this.flash[event.player] = 0.12;
          break;
        case 'shipLost':
          this.explode(event.x, event.y, 1.8);
          if (this.dugNear(world, event.x, event.y)) {
            this.dirtBurst(event.x, event.y, CRASH.lostCrater);
          }
          this.burst(event.x, event.y, 26, 120, 1.3, playerRamp(event.player), 2, 90, 0.8);
          this.shake(event.x, event.y, 4);
          break;
        case 'turretLost':
          this.explode(event.x, event.y, 1.2);
          this.burst(event.x, event.y, 14, 110, 1, SMOKE, 2, 130, 0.5);
          this.shake(event.x, event.y, 2);
          break;
        case 'respawn':
          this.ring(event.x, event.y, 20, 0.5, event.player === 1 ? '#ff9a4d' : '#00ffd1');
          break;
        case 'pickup':
          this.burst(event.x, event.y, 26, 70, 0.6, CYAN, 1, -10, 2.5, 0);
          this.ring(event.x, event.y, 16, 0.35, '#b8fff0');
          break;
        case 'deliver':
          this.burst(event.x, event.y, 30 + 10 * event.count, 100, 0.9, CYAN, 1, 40, 2, 0);
          this.burst(event.x, event.y, 20, 80, 0.8, SPARK, 1, 40, 2, 0);
          this.ring(event.x, event.y, 30, 0.5, '#ffffff');
          break;
      }
    }
  }

  update(dt: number, isSolid: (x: number, y: number) => boolean): void {
    this.particles.update(dt, isSolid);
    for (const r of this.rings) r.age += dt;
    for (const b of this.booms) b.age += dt;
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
