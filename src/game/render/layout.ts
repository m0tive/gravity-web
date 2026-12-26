/** How the canvas is sized and split. Pure, so it can be tested without a DOM. */
import { VIEW_SHORT_SIDE } from '../config.ts';
import type { Mode, Rect } from '../types.ts';

/** World pixels between the two duel views. */
export const DIVIDER = 2;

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
  let shortSide = Math.min(deviceW, deviceH);
  if (mode === 'duel') {
    shortSide = sideBySide ? Math.min(deviceW / 2, deviceH) : Math.min(deviceW, deviceH / 2);
  }
  const scale = Math.max(1, Math.round(shortSide / VIEW_SHORT_SIDE));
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
