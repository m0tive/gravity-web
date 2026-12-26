/** The faint picture behind the menus, as runs of pixels: a planet and a ship in orbit. */
export const EMBLEM_SIZE = 96;

export type Shade = 'planet' | 'band' | 'orbit' | 'ship';

/** What is at pixel (x, y), or null for black space. */
export function shadeAt(x: number, y: number): Shade | null {
  const mid = EMBLEM_SIZE / 2;
  const dx = x + 0.5 - mid;
  const dy = y + 0.5 - mid;
  // The orbit is an ellipse tipped to one side.
  const tilt = -0.42;
  const u = dx * Math.cos(tilt) + dy * Math.sin(tilt);
  const v = -dx * Math.sin(tilt) + dy * Math.cos(tilt);

  // The ship: a triangle on the orbit's right end, nose along the path, notched at the back.
  const along = -v;
  const across = u - 45;
  if (along <= 10 && along >= -5 && Math.abs(across) <= (10 - along) * 0.5) {
    if (!(along < -2 && Math.abs(across) < (-2 - along) * 1.2)) return 'ship';
  }

  const radius = Math.hypot(dx, dy);
  const ring = Math.abs(Math.hypot(u / 45, v / 15) - 1) * 15;
  // The near half of the orbit passes in front of the planet, the far half behind it.
  if (ring < 1 && (v > 0 || radius > 30)) return 'orbit';
  if (radius > 27) return null;
  return Math.floor((dy + dx * 0.25 + 64) / 7) % 3 === 0 ? 'band' : 'planet';
}

/** An SVG path covering every pixel of one shade. */
export function emblemPath(shade: Shade): string {
  let d = '';
  for (let y = 0; y < EMBLEM_SIZE; y++) {
    for (let x = 0; x < EMBLEM_SIZE; x++) {
      if (shadeAt(x, y) !== shade) continue;
      let w = 1;
      while (x + w < EMBLEM_SIZE && shadeAt(x + w, y) === shade) w++;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w - 1;
    }
  }
  return d;
}
