import { count } from '../../log/counts.ts';
import { TILE } from '../config.ts';
import { type Ship, type Shot, type ShotKind, type World } from '../types.ts';
import { placeArrow } from './arrows.ts';
import {
  bottomRoom,
  createCamera,
  raise,
  updateCamera,
  viewOrigin,
  type Camera,
} from './camera.ts';
import { findDecor, type Decor } from './decor.ts';
import { BLAST_FRAME, Effects, rampsFor } from './effects.ts';
import { computeLayout, type Layout } from './layout.ts';
import { drawYou } from './marker.ts';
import { hash } from './noise.ts';
import { outsideRock } from './paint.ts';
import { C, padColour, playerColour } from './palette.ts';
import { MAX_PARTICLES } from './particles.ts';
import { columnOf, headingIndex, SHIP_REACH } from '../shipShape.ts';
import { shipFeet } from './shipArt.ts';
import { ARROW_SIZE, canvasOf, createSprites, POD_SIZE, TURRET_SIZE } from './sprites.ts';
import { createTerrainLayer, isSolid } from './terrainLayer.ts';
import { themeOf, type Theme } from './themes.ts';
import { planViews } from './view.ts';

export interface Renderer {
  resize(): void;
  /** Call after every sim step: reads `world.events` to spawn particles and shake. */
  onEvents(world: World): void;
  /** `alpha` 0..1 between the previous and current step; `frameDt` in seconds. */
  draw(world: World, alpha: number, frameDt: number): void;
  /**
   * A new game in the same level, whose terrain has been restored. The painting of the cave and
   * everything prerendered are kept.
   */
  restart(world: World): void;
  dispose(): void;
}

/** Online: one view of your own ship, with ships drawn where the netplay says. */
export interface OwnView {
  seat: number;
  pose(seat: number, alpha: number): { x: number; y: number; angle: number };
  /** Whether to point your ship out just now. */
  marked(): boolean;
}

const ARROW_INSET = 14;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpAngle(a: number, b: number, t: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/** What lies beyond the map: it counts as rock, so it looks like rock. */
function outsideTile(theme: Theme): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(16, 16);
  const image = ctx.createImageData(16, 16);
  new Uint32Array(image.data.buffer).set(outsideRock(theme));
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A filled disc in whole pixels, or just its rim when `hole` is positive. */
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hole = 0) {
  for (let dy = -Math.floor(r); dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    const gap = Math.abs(dy) < hole ? Math.floor(Math.sqrt(hole * hole - dy * dy)) : -1;
    if (gap < 0) {
      ctx.fillRect(x - half, y + dy, half * 2 + 1, 1);
    } else {
      ctx.fillRect(x - half, y + dy, half - gap, 1);
      ctx.fillRect(x + gap + 1, y + dy, half - gap, 1);
    }
  }
}

function pixelRing(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const steps = Math.max(8, Math.round(radius * 5));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ctx.fillRect(Math.round(x + Math.cos(a) * radius), Math.round(y + Math.sin(a) * radius), 1, 1);
  }
}

export function createRenderer(canvas: HTMLCanvasElement, world: World, own?: OwnView): Renderer {
  const uncount = count('renderers');
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('2D canvas not available');
  const ctx: CanvasRenderingContext2D = context;

  const { terrain, pads, mode, starts } = world.level;
  const theme = themeOf(world.level.theme);
  const layer = createTerrainLayer(terrain, pads, theme);
  const sprites = createSprites(Math.max(1, world.ships.length), theme);
  const ramps = rampsFor(theme);
  const outsidePattern = ctx.createPattern(outsideTile(theme), 'repeat')!;
  const decor: Decor[] = findDecor(terrain, theme, [...world.turrets, ...world.pods]);
  let effects = new Effects();
  const plan = planViews(mode, own?.seat ?? null);
  let cameras: Camera[] = [createCamera(), createCamera()];
  const solid = (x: number, y: number) => isSolid(terrain, x, y);

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const originalStyle = {
    width: canvas.style.width,
    height: canvas.style.height,
    imageRendering: canvas.style.imageRendering,
  };
  let layout: Layout;
  let time = 0;
  let disposed = false;

  function resize() {
    if (disposed) return;
    // Back to the host's styling first, so that we measure the space we were given.
    canvas.style.width = originalStyle.width;
    canvas.style.height = originalStyle.height;
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    layout = computeLayout(cssW, cssH, window.devicePixelRatio || 1, plan.layout);
    canvas.width = layout.width;
    canvas.height = layout.height;
    canvas.style.width = `${layout.cssWidth}px`;
    canvas.style.height = `${layout.cssHeight}px`;
    canvas.style.imageRendering = 'pixelated';
  }

  const pose = (s: Ship, alpha: number) =>
    own
      ? own.pose(s.player, alpha)
      : {
          x: lerp(s.prevX, s.x, alpha),
          y: lerp(s.prevY, s.y, alpha),
          angle: lerpAngle(s.prevAngle, s.angle, alpha),
        };

  /** A few fixed stars, the same in every view. */
  function drawStars(x: number, y: number, w: number, h: number) {
    for (let i = 0; i < (w * h) / 2200; i++) {
      ctx.fillStyle = i % 9 === 0 ? C.silver : i % 3 === 0 ? C.grey : C.slate;
      ctx.fillRect(x + Math.floor(hash(i, 1) * w), y + Math.floor(hash(i, 2) * h), 1, 1);
    }
  }

  /** Only what is in the view, which starts at (x, y) in the world. */
  function drawDecor(x: number, y: number, w: number, h: number) {
    for (const item of decor) {
      const image = item.kind === 'plant' ? sprites.plant : sprites.drips[item.variant]!;
      if (item.left >= x + w || item.top >= y + h) continue;
      if (item.left + image.width <= x || item.top + image.height <= y) continue;
      if (!item.standing(terrain)) continue;
      ctx.drawImage(image, item.left, item.top);
    }
  }

  /** An upright post at each end of a pad with a lamp on it, the lamps taking turns. */
  function drawPads() {
    const [lit, shaded] = theme.steel ?? [C.ice, C.azure];
    const on = Math.floor(time * 2.2) % 2 === 0;
    for (const pad of pads) {
      const colour = padColour(pad.owner);
      const y = Math.round(pad.y);
      for (const [end, x] of [pad.x, pad.x + pad.width - 2].entries()) {
        ctx.fillStyle = lit;
        ctx.fillRect(x, y - 5, 1, 5);
        ctx.fillStyle = shaded;
        ctx.fillRect(x + 1, y - 5, 1, 5);
        ctx.fillStyle = on === (end === 0) ? colour.main : colour.dark;
        ctx.fillRect(x - 1, y - 8, 4, 3);
        ctx.fillRect(x, y - 9, 2, 1);
      }
    }
  }

  function drawTurrets() {
    const half = (TURRET_SIZE - 1) / 2;
    for (const turret of world.turrets) {
      if (turret.hp <= 0) continue;
      const x = Math.round(turret.x);
      const y = Math.round(turret.y);
      ctx.drawImage(sprites.turret(turret.angle), x - half, y - half);
      const ax = Math.sin(turret.aim);
      const ay = -Math.cos(turret.aim);
      // A black sleeve first keeps the barrel clear of red ground.
      ctx.fillStyle = C.black;
      for (let k = 6; k <= 11; k++) {
        ctx.fillRect(Math.round(x + ax * k) - 2, Math.round(y + ay * k) - 2, 4, 4);
      }
      for (let k = 2; k <= 11; k++) {
        ctx.fillStyle = k > 9 ? C.yellow : k < 4 ? C.grey : C.silver;
        ctx.fillRect(Math.round(x + ax * k) - 1, Math.round(y + ay * k) - 1, 2, 2);
      }
    }
  }

  function drawPods() {
    for (let i = 0; i < world.pods.length; i++) {
      const pod = world.pods[i]!;
      if (pod.state !== 'waiting') continue;
      const frame = Math.floor(time * 2 + i * 0.5) % 2 === 0 ? 0 : 1;
      // A heavy one is half as big again, and stands on the same floor.
      const heavy = world.level.pods[i]?.heavy;
      const size = heavy ? POD_SIZE * 1.5 : POD_SIZE;
      ctx.drawImage(
        (heavy ? sprites.heavyPods : sprites.pods)[frame],
        Math.round(pod.x) - size / 2,
        Math.round(pod.y) + POD_SIZE / 2 - size,
        size,
        size,
      );
    }
  }

  /** Each kind at (x, y), heading along the unit vector (ux, uy). */
  const shotArt: Record<
    ShotKind,
    (shot: Shot, x: number, y: number, ux: number, uy: number) => void
  > = {
    bullet(shot, x, y, ux, uy) {
      ctx.fillStyle = playerColour(shot.owner).main;
      ctx.fillRect(Math.round(x - ux * 3), Math.round(y - uy * 3), 1, 1);
      ctx.fillStyle = C.white;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    },
    turret(_shot, x, y) {
      ctx.fillStyle = C.red;
      ctx.fillRect(x - 2, y - 1, 4, 2);
      ctx.fillRect(x - 1, y - 2, 2, 4);
      ctx.fillStyle = C.yellow;
      ctx.fillRect(x - 1, y - 1, 2, 2);
    },
    bomb(_shot, x, y) {
      ctx.fillStyle = C.grey;
      ctx.fillRect(x - 2, y - 1, 5, 3);
      ctx.fillRect(x - 1, y - 2, 3, 5);
      ctx.fillStyle = C.silver;
      ctx.fillRect(x - 1, y - 1, 2, 2);
      ctx.fillStyle = Math.floor(time * 10) % 2 ? C.red : C.yellow;
      ctx.fillRect(x, y, 1, 1);
    },
  };

  function drawShot(shot: Shot, alpha: number) {
    const x = Math.round(lerp(shot.prevX, shot.x, alpha));
    const y = Math.round(lerp(shot.prevY, shot.y, alpha));
    const speed = Math.hypot(shot.vx, shot.vy) || 1;
    shotArt[shot.kind](shot, x, y, shot.vx / speed, shot.vy / speed);
  }

  /** On the ground, a corner left in the air by a slope or a bump is drawn down to meet it. */
  function drawFeet(ship: Ship, x: number, y: number, heading: number) {
    ctx.fillStyle = playerColour(ship.player).light;
    for (const foot of shipFeet(heading)) {
      const fx = x + foot.dx;
      for (let k = 1; k <= 4 && !solid(fx, y + foot.dy + k); k++) {
        ctx.fillRect(fx, y + foot.dy + k, 1, 1);
      }
    }
  }

  function drawShip(ship: Ship, alpha: number) {
    if (!ship.alive) return;
    const at = pose(ship, alpha);
    // The pixel it is in, as the sim digs: see sim/print.ts.
    const x = columnOf(at.x, world.level.terrain.width);
    const y = Math.floor(at.y);
    const { angle } = at;
    const heading = headingIndex(angle);

    // Pods on board are slung beside the hull, clear of the flame. A heavy one is bigger.
    let slung = 0;
    world.pods.forEach((pod, i) => {
      if (pod.state !== 'carried' || pod.carrier !== ship.player) return;
      const heavy = world.level.pods[i]?.heavy;
      const size = heavy ? 6 : 4;
      const side = slung % 2 === 0 ? -1 : 1;
      const px = x + side * (9 + Math.floor(slung / 2) * 5);
      slung++;
      ctx.fillStyle = C.silver;
      ctx.fillRect(px - size / 2, y, size, size);
      ctx.fillStyle = heavy ? C.orange : C.cyanDark;
      ctx.fillRect(px - size / 2 + 1, y + 1, size - 2, size - 2);
    });

    if (ship.thrusting) {
      const fx = Math.sin(angle);
      const fy = -Math.cos(angle);
      const length = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < length; k++) {
        const d = 4.5 + k;
        ctx.fillStyle = k < length / 2 ? C.yellow : C.red;
        const size = k === 0 ? 2 : 1;
        ctx.fillRect(
          Math.round(x - fx * d - (size - 1) / 2),
          Math.round(y - fy * d - (size - 1) / 2),
          size,
          size,
        );
      }
    }

    // Blinks while it can't be hurt.
    if (ship.grace > 0 && Math.floor(time * 12) % 2 === 0) return;
    if (ship.landed) drawFeet(ship, x, y, heading);
    const flash = effects.flash[ship.player]! > 0;
    ctx.drawImage(sprites.ship(ship.player, heading, flash), x - SHIP_REACH, y - SHIP_REACH);
  }

  function drawEffects() {
    const p = effects.particles;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const life = p.life[i]!;
      if (life <= 0) continue;
      const colours = ramps[p.ramp[i]!]!;
      const age = 1 - life / p.span[i]!;
      ctx.fillStyle = colours[Math.min(colours.length - 1, Math.floor(age * colours.length))]!;
      const size = p.size[i]!;
      ctx.fillRect(Math.round(p.x[i]! - size / 2), Math.round(p.y[i]! - size / 2), size, size);
    }
    for (const b of effects.blasts) {
      const frame = Math.floor(b.age / BLAST_FRAME);
      if (frame > 3) continue;
      const r = b.radius;
      if (frame === 0) {
        ctx.fillStyle = C.white;
        disc(ctx, b.x, b.y, r * 0.6);
      } else if (frame === 1) {
        ctx.fillStyle = C.yellow;
        disc(ctx, b.x, b.y, r);
        ctx.fillStyle = C.white;
        disc(ctx, b.x, b.y, r * 0.5);
      } else {
        ctx.fillStyle = frame === 2 ? C.orange : C.red;
        disc(ctx, b.x, b.y, r * (frame === 2 ? 1.15 : 1.3), r * (frame === 2 ? 0.6 : 1.05));
      }
    }
    for (const r of effects.rings) {
      if (r.age >= r.span) continue;
      const t = r.age / r.span;
      ctx.fillStyle = r.colour;
      pixelRing(ctx, r.x, r.y, r.radius * (0.25 + 0.75 * Math.sqrt(t)));
    }
  }

  /** Single hot pixels, a few of them two wide, cooling from white to red. */
  function drawFragments(alpha: number) {
    for (const f of world.fragments) {
      const age = 1 - f.life / f.span;
      ctx.fillStyle = age < 0.2 ? C.white : age < 0.45 ? C.yellow : age < 0.75 ? C.orange : C.red;
      const x = Math.round(lerp(f.prevX, f.x, alpha) - f.size / 2);
      const y = Math.round(lerp(f.prevY, f.y, alpha) - f.size / 2);
      ctx.fillRect(x, y, f.size, f.size);
    }
  }

  function pointAt(
    camX: number,
    camY: number,
    w: number,
    h: number,
    viewX: number,
    viewY: number,
    x: number,
    y: number,
    colour: string,
  ) {
    const arrow = placeArrow(w, h, x - camX, y - camY, ARROW_INSET);
    if (!arrow) return;
    const half = (ARROW_SIZE - 1) / 2;
    const nudge = Math.sin(time * 6) > 0 ? 1 : 0;
    ctx.drawImage(
      sprites.arrow(colour, arrow.angle),
      viewX + arrow.x - half + Math.round(Math.sin(arrow.angle) * nudge),
      viewY + arrow.y - half - Math.round(Math.cos(arrow.angle) * nudge),
    );
  }

  function drawArrows(ship: Ship, camX: number, camY: number, index: number, alpha: number) {
    const view = layout.views[index]!;
    const point = (x: number, y: number, colour: string) =>
      pointAt(camX, camY, view.w, view.h, view.x, view.y, x, y, colour);
    if (mode === 'duel') {
      for (const other of world.ships) {
        if (other === ship || !other.alive) continue;
        const at = pose(other, alpha);
        point(at.x, at.y, playerColour(other.player).main);
      }
      return;
    }
    for (const pod of world.pods) if (pod.state === 'waiting') point(pod.x, pod.y, C.cyan);
    if (ship.cargo > 0) {
      const home = pads.find((p) => p.owner === ship.team);
      if (home) point(home.x + home.width / 2, home.y + TILE / 2, padColour(home.owner).main);
    }
  }

  function drawView(index: number, alpha: number, dt: number) {
    const view = layout.views[index]!;
    const ship = world.ships[plan.seats[index]!] ?? world.ships[0];
    if (!ship) return;
    const cam = cameras[index]!;
    const at = pose(ship, alpha);
    updateCamera(
      cam,
      {
        x: at.x,
        y: at.y,
        vx: ship.vx,
        vy: ship.vy,
        alive: ship.alive,
        respawns: plan.glides && ship.lives > 0 && world.status === 'playing',
      },
      starts[ship.player] ?? ship,
      view.w,
      view.h,
      dt,
      motion.matches,
    );
    let camX = viewOrigin(cam.baseX, cam.offsetX, view.w, terrain.width);
    let camY = viewOrigin(
      cam.baseY,
      cam.offsetY + raise(view.h),
      view.h,
      terrain.height,
      bottomRoom(view.h),
    );
    const shake =
      motion.matches || dt === 0 ? 0 : effects.shakeAt(camX + view.w / 2, camY + view.h / 2);
    if (shake >= 0.5) {
      camX += Math.round((Math.random() * 2 - 1) * shake);
      camY += Math.round((Math.random() * 2 - 1) * shake);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(view.x, view.y, view.w, view.h);
    ctx.clip();
    ctx.fillStyle = C.black;
    ctx.fillRect(view.x, view.y, view.w, view.h);
    drawStars(view.x, view.y, view.w, view.h);
    ctx.translate(view.x - camX, view.y - camY);

    const { width, height } = terrain;
    if (camX < 0 || camY < 0 || camX + view.w > width || camY + view.h > height) {
      ctx.fillStyle = outsidePattern;
      const right = camX + view.w;
      const bottom = camY + view.h;
      if (camX < 0) ctx.fillRect(camX, camY, -camX, view.h);
      if (right > width) ctx.fillRect(width, camY, right - width, view.h);
      if (camY < 0) ctx.fillRect(0, camY, width, -camY);
      if (bottom > height) ctx.fillRect(0, height, width, bottom - height);
    }
    const sx = Math.max(0, camX);
    const sy = Math.max(0, camY);
    const sw = Math.min(width, camX + view.w) - sx;
    const sh = Math.min(height, camY + view.h) - sy;
    if (sw > 0 && sh > 0) ctx.drawImage(layer.canvas, sx, sy, sw, sh, sx, sy, sw, sh);

    drawDecor(camX, camY, view.w, view.h);
    drawPads();
    drawTurrets();
    drawPods();
    for (const s of world.ships) drawShip(s, alpha);
    for (const shot of world.shots) drawShot(shot, alpha);
    drawEffects();
    drawFragments(alpha);
    if (own?.marked() && ship.alive) {
      drawYou(ctx, Math.round(at.x), Math.round(at.y), playerColour(ship.player).main);
    }
    ctx.restore();

    drawArrows(ship, camX, camY, index, alpha);
  }

  resize();

  return {
    resize,
    onEvents(w) {
      effects.step(w);
    },
    draw(w, alpha, frameDt) {
      if (disposed) return;
      world = w;
      const dt = Math.min(0.05, Math.max(0, frameDt));
      time += dt;
      layer.update();
      effects.update(dt, solid);
      ctx.imageSmoothingEnabled = false;
      for (let i = 0; i < layout.views.length; i++) drawView(i, alpha, dt);
      const divider = layout.divider;
      if (divider) {
        ctx.fillStyle = C.grey;
        ctx.fillRect(divider.x, divider.y, divider.w, divider.h);
      }
    },
    restart(w) {
      world = w;
      effects = new Effects();
      cameras = [createCamera(), createCamera()];
      time = 0;
    },
    dispose() {
      disposed = true;
      uncount();
      // A map-sized canvas must not wait for the garbage collector.
      layer.canvas.width = layer.canvas.height = 0;
      canvas.width = canvas.height = 0;
      canvas.style.width = originalStyle.width;
      canvas.style.height = originalStyle.height;
      canvas.style.imageRendering = originalStyle.imageRendering;
    },
  };
}
