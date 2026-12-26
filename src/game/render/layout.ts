/** How the canvas is sized and split. Pure, so it can be tested without a DOM. */
import { VIEW, VIEW_SHORT_SIDE } from '../config.ts';
import type { Mode, Rect } from '../types.ts';

/** World pixels between the two duel views. */
export const DIVIDER = 2;

/**
 * A play area at least this much wider than high counts as wide. A small phone held upright has a
 * nearly square one, between the gauges and the touch controls.
 */
const WIDE = 1.2;

/** Device pixels per world pixel for a single view. */
function soloScale(deviceW: number, deviceH: number): number {
  if (deviceW < deviceH * WIDE) return Math.round(deviceW / VIEW.uprightWidth);
  return Math.floor(Math.min(deviceW / VIEW.wideWidth, deviceH / VIEW.minHeight));
}

export interface Layout {
  /** Device pixels per world pixel, a whole number. */
  scale: number;
  /** Canvas backing store, in world pixels. */
  width: number;
  height: number;
  /** CSS size of the canvas: exactly `width * scale / dpr`, so pixels stay square. */
  cssWidth: number;
  cssHeight: number;
  /** One rectangle per view, in canvas pixels. */
  views: Rect[];
  divider: Rect | null;
}

export function computeLayout(cssW: number, cssH: number, dpr: number, mode: Mode): Layout {
  const ratio = dpr > 0 ? dpr : 1;
  const deviceW = Math.max(1, Math.round(cssW * ratio));
  const deviceH = Math.max(1, Math.round(cssH * ratio));
  const sideBySide = deviceW >= deviceH;
  const duelSide = sideBySide ? Math.min(deviceW / 2, deviceH) : Math.min(deviceW, deviceH / 2);
  const wanted =
    mode === 'duel' ? Math.round(duelSide / VIEW_SHORT_SIDE) : soloScale(deviceW, deviceH);
  const scale = Math.max(1, wanted);
  const width = Math.ceil(deviceW / scale);
  const height = Math.ceil(deviceH / scale);
  const views: Rect[] = [];
  let divider: Rect | null = null;
  if (mode === 'solo') {
    views.push({ x: 0, y: 0, w: width, h: height });
  } else if (sideBySide) {
    const first = Math.floor((width - DIVIDER) / 2);
    views.push({ x: 0, y: 0, w: first, h: height });
    views.push({ x: first + DIVIDER, y: 0, w: width - first - DIVIDER, h: height });
    divider = { x: first, y: 0, w: DIVIDER, h: height };
  } else {
    const first = Math.floor((height - DIVIDER) / 2);
    views.push({ x: 0, y: 0, w: width, h: first });
    views.push({ x: 0, y: first + DIVIDER, w: width, h: height - first - DIVIDER });
    divider = { x: 0, y: first, w: width, h: DIVIDER };
  }
  return {
    scale,
    width,
    height,
    cssWidth: (width * scale) / ratio,
    cssHeight: (height * scale) / ratio,
    views,
    divider,
  };
}
