/**
 * One camera per view. The view origin is `round(base) + round(offset)`: the base is the point the
 * ship is drawn at, so the ship never wobbles by a pixel against the screen.
 */

/** Seconds of velocity the camera looks ahead. Furthest when falling: the ground comes fast. */
const LOOK_SECONDS = 0.5;
const FALL_SECONDS = 0.8;
/** Look-ahead never exceeds these fractions of the view. */
const LOOK_LIMIT = 0.2;
const FALL_LIMIT = 0.25;
const LOOK_RATE = 2.5;
/** Time at the wreck, then time to glide to the pad. */
export const LINGER = 0.85;
export const GLIDE = 0.7;

export interface CameraTarget {
  /** Interpolated ship position. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
  /** Whether it will come back, at `home`. */
  respawns: boolean;
}

export interface Camera {
  lookX: number;
  lookY: number;
  /** Added to the base, decays after a respawn that the glide did not finish. */
  lagX: number;
  lagY: number;
  baseX: number;
  baseY: number;
  offsetX: number;
  offsetY: number;
  deadFor: number;
  wreckX: number;
  wreckY: number;
  started: boolean;
}

export function createCamera(): Camera {
  return {
    lookX: 0,
    lookY: 0,
    lagX: 0,
    lagY: 0,
    baseX: 0,
    baseY: 0,
    offsetX: 0,
    offsetY: 0,
    deadFor: 0,
    wreckX: 0,
    wreckY: 0,
    started: false,
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function updateCamera(
  cam: Camera,
  target: CameraTarget,
  home: { x: number; y: number },
  viewW: number,
  viewH: number,
  dt: number,
  reducedMotion: boolean,
): void {
  const ease = 1 - Math.exp(-LOOK_RATE * dt);
  const seconds = reducedMotion ? 0 : LOOK_SECONDS;
  const down = reducedMotion ? 0 : FALL_SECONDS;
  if (target.alive) {
    if (!cam.started) {
      cam.started = true;
    } else if (cam.deadFor > 0) {
      // Back to life: start from wherever the camera was.
      cam.lagX = cam.baseX + cam.lagX - target.x;
      cam.lagY = cam.baseY + cam.lagY - target.y;
      cam.lookX = 0;
      cam.lookY = 0;
    }
    cam.deadFor = 0;
    const wantX = clamp(target.vx * seconds, -viewW * LOOK_LIMIT, viewW * LOOK_LIMIT);
    const wantY = clamp(
      target.vy * (target.vy > 0 ? down : seconds),
      -viewH * LOOK_LIMIT,
      viewH * FALL_LIMIT,
    );
    cam.lookX += (wantX - cam.lookX) * ease;
    cam.lookY += (wantY - cam.lookY) * ease;
    const decay = Math.exp(-6 * dt);
    cam.lagX *= decay;
    cam.lagY *= decay;
    cam.baseX = target.x;
    cam.baseY = target.y;
  } else {
    if (cam.deadFor === 0) {
      cam.wreckX = cam.started ? cam.baseX + cam.lagX : target.x;
      cam.wreckY = cam.started ? cam.baseY + cam.lagY : target.y;
      cam.started = true;
      cam.lagX = 0;
      cam.lagY = 0;
    }
    cam.deadFor += dt || 1e-6;
    const t = target.respawns ? clamp((cam.deadFor - LINGER) / GLIDE, 0, 1) : 0;
    const s = t * t * (3 - 2 * t);
    cam.baseX = cam.wreckX + (home.x - cam.wreckX) * s;
    cam.baseY = cam.wreckY + (home.y - cam.wreckY) * s;
    cam.lookX *= 1 - ease;
    cam.lookY *= 1 - ease;
  }
  cam.offsetX = cam.lookX + cam.lagX;
  cam.offsetY = cam.lookY + cam.lagY;
}

/** The ship is drawn this share of the view above its middle: more ground in sight, fewer thumbs. */
const RAISE = 0.08;

export function raise(viewH: number): number {
  return viewH * RAISE;
}

/** Views no higher than this need no room; above it, a quarter of the extra, up to the limit. */
const ROOM_FROM = 220;
const ROOM_SHARE = 0.25;
const ROOM_LIMIT = 140;

/**
 * Room below the map, so that its floor can be lifted clear of anything lying over the foot of the
 * view: much in a tall view, little in a low one.
 */
export function bottomRoom(viewH: number): number {
  return clamp(Math.round((viewH - ROOM_FROM) * ROOM_SHARE), 0, ROOM_LIMIT);
}

/**
 * Left (or top) world coordinate of the view. `past` is room beyond the far end of the map: the map
 * and that room are clamped to, or centred when the view holds them both.
 */
export function viewOrigin(
  base: number,
  offset: number,
  view: number,
  map: number,
  past = 0,
): number {
  const extent = map + past;
  if (extent <= view) return Math.floor((extent - view) / 2);
  return clamp(Math.round(base) + Math.round(offset - view / 2), 0, extent - view);
}
