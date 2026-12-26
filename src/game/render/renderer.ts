import { LANDING, SHIP, TILE } from '../config.ts';
import type { Ship, Shot, World } from '../types.ts';
import { placeArrow } from './arrows.ts';
import { createBackground } from './background.ts';
import { createCamera, updateCamera, viewOrigin, type Camera } from './camera.ts';
import { Effects, HAZE, RAMPS } from './effects.ts';
import { computeLayout, type Layout } from './layout.ts';
import { hash, valueNoise } from './noise.ts';
import { padColour, playerColour } from './palette.ts';
import { MAX_PARTICLES } from './particles.ts';
import {
  ARROW_SIZE,
  canvasOf,
  createSprites,
  LEG_COLOUR,
  POD_SIZE,
  SHIP_SIZE,
  TURRET_SIZE,
} from './sprites.ts';
import { createTerrainLayer, isSolid } from './terrainLayer.ts';

export interface Renderer {
  resize(): void;
  /** Call after every sim step: reads `world.events` to spawn particles and shake. */
  onEvents(world: World): void;
  /** `alpha` 0..1 between the previous and current step; `frameDt` in seconds. */
  draw(world: World, alpha: number, frameDt: number): void;
  dispose(): void;
}

const ARROW_INSET = 14;
const OUTSIDE = 64;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpAngle(a: number, b: number, t: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

/** What lies beyond the map: it counts as rock, so it looks like dim rock. */
function outsideTile(): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(OUTSIDE, OUTSIDE);
  const colours = ['#0e111d', '#131827', '#181e31'];
  for (let y = 0; y < OUTSIDE; y++) {
    for (let x = 0; x < OUTSIDE; x++) {
      const n = valueNoise(x / 8, y / 8, 41, 8) * 0.8 + hash(x, y, 42) * 0.2;
      ctx.fillStyle = colours[n < 0.42 ? 0 : n < 0.62 ? 1 : 2]!;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

/** A pixelated halo: rings of falling strength. */
function glowSprite(radius: number, rgb: string): HTMLCanvasElement {
  const size = radius * 2 + 1;
  const { canvas, ctx } = canvasOf(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - radius, y - radius) / radius;
      if (d >= 1) continue;
      const step = Math.ceil((1 - d) * 4) / 4;
      ctx.fillStyle = `rgba(${rgb},${(step * step * 0.6).toFixed(3)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function pixelRing(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const steps = Math.max(8, Math.round(radius * 5));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ctx.fillRect(Math.round(x + Math.cos(a) * radius), Math.round(y + Math.sin(a) * radius), 1, 1);
  }
}

export function createRenderer(canvas: HTMLCanvasElement, world: World): Renderer {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('2D canvas not available');
  const ctx: CanvasRenderingContext2D = context;

  const { terrain, pads, mode, starts } = world.level;
  const layer = createTerrainLayer(terrain, pads);
  const sprites = createSprites(Math.max(1, world.ships.length));
  const background = createBackground();
  const outsidePattern = ctx.createPattern(outsideTile(), 'repeat')!;
  const podGlow = glowSprite(13, '90,240,255');
  const fireGlow = glowSprite(10, '255,150,60');
  const effects = new Effects();
  const cameras: Camera[] = [createCamera(), createCamera()];
  const solid = (x: number, y: number) => isSolid(terrain, x, y);

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const originalStyle = {
    width: canvas.style.width,
    height: canvas.style.height,
    imageRendering: canvas.style.imageRendering,
  };
  let layout: Layout;
  let time = 0;

  function resize() {
    // Back to the host's styling first, so that we measure the space we were given.
    canvas.style.width = originalStyle.width;
    canvas.style.height = originalStyle.height;
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    layout = computeLayout(cssW, cssH, window.devicePixelRatio || 1, mode);
    canvas.width = layout.width;
    canvas.height = layout.height;
    canvas.style.width = `${layout.cssWidth}px`;
    canvas.style.height = `${layout.cssHeight}px`;
    canvas.style.imageRendering = 'pixelated';
  }

  const shipX = (s: Ship, alpha: number) => lerp(s.prevX, s.x, alpha);
  const shipY = (s: Ship, alpha: number) => lerp(s.prevY, s.y, alpha);

  function drawPads() {
    const on = Math.floor(time * 2.2) % 2 === 0;
    for (const pad of pads) {
      const colour = padColour(pad.owner);
      const y = Math.round(pad.y);
      for (const [end, x] of [pad.x + 1, pad.x + pad.width - 3].entries()) {
        const lit = on === (end === 0);
        ctx.fillStyle = '#7c83a6';
        ctx.fillRect(x, y - 3, 2, 3);
        ctx.fillStyle = lit ? colour.light : colour.dark;
        ctx.fillRect(x, y - 5, 2, 2);
        if (lit) {
          ctx.globalAlpha = 0.3;
          ctx.fillStyle = colour.main;
          ctx.fillRect(x - 2, y - 6, 6, 4);
          ctx.fillRect(x - 1, y - 7, 4, 6);
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  function drawTurrets() {
    for (const turret of world.turrets) {
      if (turret.hp <= 0) continue;
      const x = Math.round(turret.x);
      const y = Math.round(turret.y);
      const half = (TURRET_SIZE - 1) / 2;
      // Barrel first, so that the dome covers its root.
      const ax = Math.sin(turret.aim);
      const ay = -Math.cos(turret.aim);
      const px = x + Math.round(Math.sin(turret.angle) * 1);
      const py = y - Math.round(Math.cos(turret.angle) * 1);
      ctx.fillStyle = '#07050f';
      for (let k = 4; k <= 11; k++) {
        ctx.fillRect(Math.round(px + ax * k) - 1, Math.round(py + ay * k) - 1, 4, 4);
      }
      ctx.fillStyle = '#c6cbe0';
      for (let k = 4; k <= 10; k++) {
        ctx.fillRect(Math.round(px + ax * k), Math.round(py + ay * k), 2, 2);
      }
      ctx.fillStyle = '#ff3b6b';
      ctx.fillRect(Math.round(px + ax * 11), Math.round(py + ay * 11), 2, 2);
      ctx.drawImage(sprites.turret(turret.angle), x - half, y - half);
    }
  }

  function drawPods() {
    const half = (POD_SIZE - 1) / 2;
    for (let i = 0; i < world.pods.length; i++) {
      const pod = world.pods[i]!;
      if (pod.state !== 'waiting') continue;
      const x = Math.round(pod.x);
      const y = Math.round(pod.y);
      const pulse = 0.5 + 0.5 * Math.sin(time * 3 + i * 1.7);
      ctx.globalAlpha = 0.45 + 0.55 * pulse;
      ctx.drawImage(podGlow, x - 13, y - 13);
      ctx.globalAlpha = 1;
      ctx.drawImage(sprites.pod, x - half, y - half);
    }
  }

  function drawShot(shot: Shot, alpha: number) {
    const x = Math.round(lerp(shot.prevX, shot.x, alpha));
    const y = Math.round(lerp(shot.prevY, shot.y, alpha));
    const speed = Math.hypot(shot.vx, shot.vy) || 1;
    const ux = shot.vx / speed;
    const uy = shot.vy / speed;
    if (shot.kind === 'bullet') {
      const colour = playerColour(shot.owner);
      ctx.fillStyle = colour.dark;
      ctx.fillRect(Math.round(x - ux * 5), Math.round(y - uy * 5), 1, 1);
      ctx.fillStyle = colour.main;
      ctx.fillRect(Math.round(x - ux * 3) - 1, Math.round(y - uy * 3) - 1, 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    } else if (shot.kind === 'turret') {
      ctx.fillStyle = '#7a1440';
      ctx.fillRect(Math.round(x - ux * 4) - 1, Math.round(y - uy * 4) - 1, 2, 2);
      ctx.fillStyle = '#ff3b6b';
      ctx.fillRect(x - 2, y - 1, 4, 2);
      ctx.fillRect(x - 1, y - 2, 2, 4);
      ctx.fillStyle = '#ffe0ea';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    } else {
      ctx.fillStyle = '#07050f';
      ctx.fillRect(x - 3, y - 2, 7, 5);
      ctx.fillRect(x - 2, y - 3, 5, 7);
      ctx.fillStyle = '#a9aecb';
      ctx.fillRect(x - 2, y - 1, 5, 3);
      ctx.fillRect(x - 1, y - 2, 3, 5);
      ctx.fillStyle = playerColour(shot.owner).main;
      ctx.fillRect(x - 2, y, 5, 1);
      ctx.fillStyle = Math.floor(time * 10) % 2 ? '#ff3b6b' : '#ffffff';
      ctx.fillRect(x, y - 1, 1, 1);
    }
  }

  /** Legs of a landed ship: each reaches down to the ground actually under it. */
  function drawStandingLegs(x: number, y: number, angle: number) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const side of [-1, 1]) {
      const hipX = x + Math.round(side * 3 * cos - sin);
      const hipY = y + Math.round(side * 3 * sin + cos);
      const footX = x + Math.round((side * LANDING.legSpan * cos) / 2);
      let ground = y + 3;
      while (ground < y + SHIP.radius + 5 && !solid(footX, ground + 0.5)) ground++;
      const footY = ground - 1;
      const steps = Math.max(Math.abs(footX - hipX), Math.abs(footY - hipY), 1);
      for (const [colour, shift] of [
        ['#07050f', side],
        [LEG_COLOUR, 0],
      ] as const) {
        ctx.fillStyle = colour;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          ctx.fillRect(
            Math.round(lerp(hipX, footX, t)) + shift,
            Math.round(lerp(hipY, footY, t)),
            1,
            1,
          );
        }
      }
      ctx.fillRect(footX - 1, footY, 3, 1);
    }
  }

  function drawShip(ship: Ship, alpha: number) {
    if (!ship.alive) return;
    const x = Math.round(shipX(ship, alpha));
    const y = Math.round(shipY(ship, alpha));
    const blink = ship.grace > 0 && Math.floor(time * 12) % 2 === 0;
    const angle = lerpAngle(ship.prevAngle, ship.angle, alpha);
    const fx = Math.sin(angle);
    const fy = -Math.cos(angle);

    // Pods on board are slung beside the hull, clear of the flame, whatever way the ship points.
    for (let i = 0; i < ship.cargo; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const px = x + side * (10 + Math.floor(i / 2) * 6);
      const py = y + 2;
      ctx.fillStyle = '#6b7092';
      ctx.fillRect(Math.min(px, x + side * 6), py, Math.abs(px - x) - 6, 1);
      ctx.fillStyle = '#07050f';
      ctx.fillRect(px - 3, py - 3, 6, 7);
      ctx.fillStyle = '#9ff6ff';
      ctx.fillRect(px - 2, py - 2, 4, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 1, py - 1, 1, 3);
    }

    if (ship.thrusting) {
      const length = 5 + Math.random() * 5;
      ctx.globalAlpha = 0.5;
      ctx.drawImage(fireGlow, x - Math.round(fx * 10) - 10, y - Math.round(fy * 10) - 10);
      ctx.globalAlpha = 1;
      for (let k = 0; k < length; k++) {
        const t = k / length;
        const size = t < 0.3 ? 3 : t < 0.7 ? 2 : 1;
        ctx.fillStyle =
          t < 0.25 ? '#ffffff' : t < 0.5 ? '#ffe58a' : t < 0.75 ? '#ffa23c' : '#d9482a';
        ctx.fillRect(
          Math.round(x - fx * (6 + k) - size / 2),
          Math.round(y - fy * (6 + k) - size / 2),
          size,
          size,
        );
      }
    }

    const half = (SHIP_SIZE - 1) / 2;
    const flash = effects.flash[ship.player]! > 0;
    ctx.globalAlpha = blink ? 0.3 : 1;
    if (ship.landed) drawStandingLegs(x, y, angle);
    ctx.drawImage(sprites.ship(ship.player, angle, flash, !ship.landed), x - half, y - half);
    ctx.globalAlpha = 1;
    if (ship.grace > 0) {
      ctx.fillStyle = playerColour(ship.player).main;
      ctx.globalAlpha = blink ? 0.7 : 0.35;
      pixelRing(ctx, x, y, 12);
      ctx.globalAlpha = 1;
    }
  }

  function drawParticles() {
    const p = effects.particles;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const life = p.life[i]!;
      if (life <= 0) continue;
      const colours = RAMPS[p.ramp[i]!]!;
      const age = 1 - life / p.span[i]!;
      ctx.fillStyle = colours[Math.min(colours.length - 1, Math.floor(age * colours.length))]!;
      const size = p.size[i]!;
      const px = Math.round(p.x[i]! - size / 2);
      const py = Math.round(p.y[i]! - size / 2);
      if (HAZE.includes(p.ramp[i]!)) {
        // A rounded puff that thins out.
        ctx.globalAlpha = 0.6 * (1 - age);
        ctx.fillRect(px + 1, py, Math.max(1, size - 2), size);
        ctx.fillRect(px, py + 1, size, Math.max(1, size - 2));
        ctx.globalAlpha = 1;
      } else {
        ctx.fillRect(px, py, size, size);
      }
    }
    for (const r of effects.rings) {
      if (r.age >= r.span) continue;
      const t = r.age / r.span;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = r.colour;
      pixelRing(ctx, r.x, r.y, r.radius * (0.25 + 0.75 * Math.sqrt(t)));
      ctx.globalAlpha = 1;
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

  function drawArrows(ship: Ship, camX: number, camY: number, index: number) {
    const view = layout.views[index]!;
    const point = (x: number, y: number, colour: string) =>
      pointAt(camX, camY, view.w, view.h, view.x, view.y, x, y, colour);
    if (mode === 'duel') {
      for (const other of world.ships) {
        if (other !== ship && other.alive) point(other.x, other.y, playerColour(other.player).main);
      }
      return;
    }
    for (const pod of world.pods) if (pod.state === 'waiting') point(pod.x, pod.y, '#9ff6ff');
    if (ship.cargo > 0) {
      const home = pads.find((p) => p.owner === ship.player);
      if (home) point(home.x + home.width / 2, home.y + TILE / 2, padColour(home.owner).main);
    }
  }

  function drawView(index: number, alpha: number, dt: number) {
    const view = layout.views[index]!;
    const ship = world.ships[index] ?? world.ships[0];
    if (!ship) return;
    const cam = cameras[index]!;
    updateCamera(
      cam,
      {
        x: shipX(ship, alpha),
        y: shipY(ship, alpha),
        vx: ship.vx,
        vy: ship.vy,
        alive: ship.alive,
        respawns: ship.lives > 0 && world.status === 'playing',
      },
      starts[ship.player] ?? ship,
      view.w,
      view.h,
      dt,
      motion.matches,
    );
    let camX = viewOrigin(cam.baseX, cam.offsetX, view.w, terrain.width);
    let camY = viewOrigin(cam.baseY, cam.offsetY, view.h, terrain.height);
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
    background.draw(ctx, view.x, view.y, view.w, view.h, camX, camY);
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

    drawPads();
    drawTurrets();
    drawPods();
    for (const s of world.ships) drawShip(s, alpha);
    for (const shot of world.shots) drawShot(shot, alpha);
    drawParticles();
    ctx.restore();

    drawArrows(ship, camX, camY, index);
  }

  resize();

  return {
    resize,
    onEvents(w) {
      effects.step(w);
    },
    draw(w, alpha, frameDt) {
      world = w;
      const dt = Math.min(0.05, Math.max(0, frameDt));
      time += dt;
      layer.update();
      effects.update(dt, solid);
      ctx.imageSmoothingEnabled = false;
      for (let i = 0; i < layout.views.length; i++) drawView(i, alpha, dt);
      const divider = layout.divider;
      if (divider) {
        ctx.fillStyle = '#c37ffa';
        ctx.fillRect(divider.x, divider.y, divider.w, divider.h);
      }
    },
    dispose() {
      canvas.style.width = originalStyle.width;
      canvas.style.height = originalStyle.height;
      canvas.style.imageRendering = originalStyle.imageRendering;
    },
  };
}
