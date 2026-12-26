/** Night-violet sky with copper bars, stars and far-off rock. All prerendered and tiled. */
import { valueNoise, hash } from './noise.ts';
import { canvasOf } from './sprites.ts';

const COPPER_PERIOD = 420;
const STARS = 256;
const FAR = 384;

function copperStrip(): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(1, COPPER_PERIOD);
  for (let y = 0; y < COPPER_PERIOD; y++) {
    const t = 0.5 + 0.5 * Math.cos((y / COPPER_PERIOD) * Math.PI * 2);
    ctx.fillStyle = `rgb(${11 + Math.round(t * 9)},${8 + Math.round(t * 3)},${22 + Math.round(t * 16)})`;
    ctx.fillRect(0, y, 1, 1);
  }
  const bars: [number, [number, number, number]][] = [
    [40, [110, 50, 160]],
    [170, [150, 70, 70]],
    [300, [40, 90, 140]],
  ];
  for (const [top, [r, g, b]] of bars) {
    for (let k = 0; k < 24; k += 2) {
      const strength = Math.sin(((k + 1) / 25) * Math.PI) ** 2;
      ctx.fillStyle = `rgba(${r},${g},${b},${(0.42 * strength).toFixed(3)})`;
      ctx.fillRect(0, top + k, 1, 1);
      ctx.fillStyle = `rgba(${r},${g},${b},${(0.2 * strength).toFixed(3)})`;
      ctx.fillRect(0, top + k + 1, 1, 1);
    }
  }
  return canvas;
}

function starTile(): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(STARS, STARS);
  const colours = ['#3d3566', '#6a5f9c', '#a79ddb', '#e5e5e5'];
  for (let i = 0; i < 110; i++) {
    const r = hash(i, 3, 21);
    ctx.fillStyle = colours[r < 0.5 ? 0 : r < 0.8 ? 1 : r < 0.95 ? 2 : 3]!;
    ctx.fillRect(Math.floor(hash(i, 1, 21) * STARS), Math.floor(hash(i, 2, 21) * STARS), 1, 1);
  }
  return canvas;
}

/** Floating masses of rock, tileable, barely brighter than the sky. */
function farTile(): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(FAR, FAR);
  const solid = (x: number, y: number) => {
    const u = (x + FAR) % FAR;
    const v = (y + FAR) % FAR;
    const big = valueNoise((u * 4) / FAR, (v * 4) / FAR, 32, 4);
    const mid = valueNoise((u * 12) / FAR, (v * 12) / FAR, 33, 12);
    const fine = valueNoise((u * 48) / FAR, (v * 48) / FAR, 34, 48);
    return big * 0.62 + mid * 0.28 + fine * 0.1 > 0.6;
  };
  for (let y = 0; y < FAR; y++) {
    for (let x = 0; x < FAR; x++) {
      if (!solid(x, y)) continue;
      ctx.fillStyle = !solid(x, y - 1) ? '#2a2046' : !solid(x, y - 3) ? '#1d1634' : '#171129';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

export interface Background {
  draw(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    camX: number,
    camY: number,
  ): void;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

export function createBackground(): Background {
  const copper = copperStrip();
  const stars = starTile();
  const far = farTile();

  function tile(
    ctx: CanvasRenderingContext2D,
    image: HTMLCanvasElement,
    size: number,
    x: number,
    y: number,
    w: number,
    h: number,
    scrollX: number,
    scrollY: number,
  ) {
    for (let ty = y - mod(scrollY, size); ty < y + h; ty += size) {
      for (let tx = x - mod(scrollX, size); tx < x + w; tx += size) ctx.drawImage(image, tx, ty);
    }
  }

  return {
    draw(ctx, x, y, w, h, camX, camY) {
      const shift = mod(Math.round(camY * 0.3), COPPER_PERIOD);
      for (let ty = y - shift; ty < y + h; ty += COPPER_PERIOD) {
        ctx.drawImage(copper, 0, 0, 1, COPPER_PERIOD, x, ty, w, COPPER_PERIOD);
      }
      tile(ctx, stars, STARS, x, y, w, h, Math.round(camX * 0.12), Math.round(camY * 0.12));
      tile(ctx, far, FAR, x, y, w, h, Math.round(camX * 0.4), Math.round(camY * 0.4));
    },
  };
}
