/** Where to put a pointer to something outside a view. */

export interface Arrow {
  x: number;
  y: number;
  /** 0 is up, clockwise, like the sim. */
  angle: number;
}

/** `tx, ty` are view coordinates. Null while the target is inside the view. */
export function placeArrow(
  viewW: number,
  viewH: number,
  tx: number,
  ty: number,
  inset: number,
): Arrow | null {
  if (tx >= 0 && ty >= 0 && tx < viewW && ty < viewH) return null;
  const cx = viewW / 2;
  const cy = viewH / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  const halfW = Math.max(1, cx - inset);
  const halfH = Math.max(1, cy - inset);
  const reach = Math.min(
    dx === 0 ? Infinity : halfW / Math.abs(dx),
    dy === 0 ? Infinity : halfH / Math.abs(dy),
  );
  return {
    x: Math.round(cx + dx * reach),
    y: Math.round(cy + dy * reach),
    angle: Math.atan2(dx, -dy),
  };
}
