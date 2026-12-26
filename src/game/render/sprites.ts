/** Everything prerendered once: ships, turrets, pods, arrows. */
import { LANDING } from '../config.ts';
import { playerColour } from './palette.ts';
import { inPolygon, rasterize, type Shape } from './raster.ts';

export const ROTATIONS = 64;
const OUTLINE = '#07050f';

export function rotationIndex(angle: number): number {
  const i = Math.round((angle / (Math.PI * 2)) * ROTATIONS) % ROTATIONS;
  return i < 0 ? i + ROTATIONS : i;
}

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  return { canvas, ctx };
}

function toCanvas(pixels: (string | null)[], size: number): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(size, size);
  pixels.forEach((colour, k) => {
    if (colour === null) return;
    ctx.fillStyle = colour;
    ctx.fillRect(k % size, Math.floor(k / size), 1, 1);
  });
  return canvas;
}

function rotations(shape: Shape, size: number, outline: string | null): HTMLCanvasElement[] {
  return Array.from({ length: ROTATIONS }, (_, i) =>
    toCanvas(rasterize(shape, (i / ROTATIONS) * Math.PI * 2, size, outline), size),
  );
}

const HULL: [number, number][] = [
  [0, -9.5],
  [2.6, -4.5],
  [6.6, 0],
  [6.2, 2],
  [2.2, 1.4],
  [-2.2, 1.4],
  [-6.2, 2],
  [-6.6, 0],
  [-2.6, -4.5],
];

export const SHIP_SIZE = 23;
export const LEG_COLOUR = '#c6cbe0';

/** A strut and a foot on each side; the feet reach the bottom of the collision circle. */
function isLeg(x: number, y: number): boolean {
  const ax = Math.abs(x);
  const half = LANDING.legSpan / 2;
  if (y > 5.4 && y <= 6.5) return ax >= half - 1.4 && ax <= half + 1.4;
  return y > 0.5 && y <= 5.4 && Math.abs(ax - (3 + (y - 0.5) * 0.58)) <= 0.6;
}

function shipShape(player: number, flash: boolean, legs: boolean): Shape {
  const colour = playerColour(player);
  return (x, y) => {
    if (!inPolygon(x, y, HULL)) {
      // Engine nozzle, then the legs.
      if (Math.abs(x) <= 1.3 && y > 1 && y <= 3.4) return '#8a90b4';
      return legs && isLeg(x, y) ? (flash ? '#ffffff' : LEG_COLOUR) : null;
    }
    if (flash) return '#ffffff';
    if (x * x + (y + 2.5) * (y + 2.5) <= 3) return y < -2.5 ? '#ffffff' : '#5b4bb0';
    if (y < -5.5) return '#ffffff';
    if (Math.abs(x) > 4.3 && y > -1) return colour.light;
    return x < -0.5 ? colour.light : x > 1.4 ? colour.dark : colour.main;
  };
}

export const TURRET_SIZE = 21;

/** Base and dome, "up" pointing away from the wall. */
const turretShape: Shape = (x, y) => {
  if (y > 3 && y <= 7 && Math.abs(x) <= 8.2 - (7 - y) * 0.4) {
    return y <= 4.2 ? '#c6cbe0' : Math.abs(x % 4) < 1 ? '#3a3d58' : '#6b7092';
  }
  const d = x * x + (y - 3) * (y - 3);
  if (y <= 3 && d <= 44) {
    if (d <= 4) return '#ff3b6b';
    return x + y < -2 ? '#eef0ff' : x + y > 5 ? '#6b7092' : '#a9aecb';
  }
  return null;
};

export const POD_SIZE = 13;

const podShape: Shape = (x, y) => {
  const inside = Math.abs(x) <= 4 && Math.abs(y) <= 5 && Math.abs(x) + Math.abs(y) <= 7.5;
  if (!inside) return null;
  if (Math.abs(y) > 3) return Math.abs(x) < 1 ? '#c6cbe0' : '#6b7092';
  if (x < -1.5) return '#ffffff';
  if (x > 1.5) return '#2fb8d8';
  return y === 0 ? '#ffffff' : '#9ff6ff';
};

export const ARROW_SIZE = 13;

const arrowShape: Shape = (x, y) =>
  inPolygon(x, y, [
    [0, -5],
    [4.6, 3],
    [0, 1.6],
    [-4.6, 3],
  ])
    ? '#ffffff'
    : null;

export interface Sprites {
  /** Without legs for a landed ship, whose legs are drawn to meet the ground. */
  ship(player: number, angle: number, flash: boolean, legs: boolean): HTMLCanvasElement;
  turret(angle: number): HTMLCanvasElement;
  arrow(colour: string, angle: number): HTMLCanvasElement;
  pod: HTMLCanvasElement;
}

export function createSprites(players: number): Sprites {
  const ships = Array.from({ length: players }, (_, p) =>
    [false, true].map((flash) =>
      [false, true].map((legs) => rotations(shipShape(p, flash, legs), SHIP_SIZE, OUTLINE)),
    ),
  );
  const turrets = rotations(turretShape, TURRET_SIZE, OUTLINE);
  const arrows = new Map<string, HTMLCanvasElement[]>();
  return {
    ship: (player, angle, flash, legs) =>
      ships[player]![flash ? 1 : 0]![legs ? 1 : 0]![rotationIndex(angle)]!,
    turret: (angle) => turrets[rotationIndex(angle)]!,
    arrow: (colour, angle) => {
      let set = arrows.get(colour);
      if (!set) {
        set = rotations((x, y) => arrowShape(x, y) && colour, ARROW_SIZE, OUTLINE);
        arrows.set(colour, set);
      }
      return set[rotationIndex(angle)]!;
    },
    pod: toCanvas(rasterize(podShape, 0, POD_SIZE, OUTLINE), POD_SIZE),
  };
}
