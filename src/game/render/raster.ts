/**
 * Hard-edged pixel sprites from vector shapes: every pixel centre is tested against the shape at
 * the wanted angle, so there is no antialiasing to smear at low resolution.
 */

/** Colour of a point in sprite space (nose up, origin at the centre), or null outside. */
export type Shape = (x: number, y: number) => string | null;

export function inPolygon(x: number, y: number, points: readonly (readonly [number, number])[]) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!;
    const [xj, yj] = points[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** `size` should be odd; the middle pixel is the origin. Returns row-major colours. */
export function rasterize(
  shape: Shape,
  angle: number,
  size: number,
  outline: string | null,
): (string | null)[] {
  const half = (size - 1) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const pixels: (string | null)[] = [];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const dx = i - half;
      const dy = j - half;
      pixels.push(shape(dx * cos + dy * sin, -dx * sin + dy * cos));
    }
  }
  if (outline === null) return pixels;
  return pixels.map((colour, k) => {
    if (colour !== null) return colour;
    const i = k % size;
    const near =
      (i > 0 && pixels[k - 1]) ||
      (i < size - 1 && pixels[k + 1]) ||
      pixels[k - size] ||
      pixels[k + size];
    return near ? outline : null;
  });
}
