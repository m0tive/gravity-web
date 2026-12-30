/** How the ship is coloured in: the outline of `shipShape.ts`, with its nose, edge and legs. */
import { HEADINGS, SHAPES } from '../shipShape.ts';

export interface ShipPixel {
  dx: number;
  dy: number;
  /** 'nose' is the tip, 'edge' the light outline, 'body' the flat inside. */
  tone: 'nose' | 'edge' | 'body';
}

export function shipPixels(index: number): ShipPixel[] {
  const list = SHAPES[index]!;
  const covered = new Set(list.map(([x, y]) => `${x},${y}`));
  const has = (x: number, y: number) => covered.has(`${x},${y}`);
  const a = (index / HEADINGS) * Math.PI * 2;
  const along = ([x, y]: readonly [number, number]) => x * Math.sin(a) - y * Math.cos(a);
  const tip = Math.max(...list.map(along));
  return list.map((cell) => {
    const [dx, dy] = cell;
    const inside = has(dx - 1, dy) && has(dx + 1, dy) && has(dx, dy - 1) && has(dx, dy + 1);
    const tone = along(cell) > tip - 2 ? 'nose' : inside ? 'body' : 'edge';
    return { dx, dy, tone };
  });
}

/** The two rear corners at a heading: the pixel furthest back on each side. */
export function shipFeet(index: number): [ShipPixel, ShipPixel] {
  const a = (index / HEADINGS) * Math.PI * 2;
  const fx = Math.sin(a);
  const fy = -Math.cos(a);
  const pixels = shipPixels(index);
  const corner = (side: number) => {
    const score = (p: ShipPixel) => side * (p.dx * -fy + p.dy * fx) - (p.dx * fx + p.dy * fy);
    return pixels.reduce((best, p) => (score(p) > score(best) ? p : best));
  };
  return [corner(-1), corner(1)];
}
