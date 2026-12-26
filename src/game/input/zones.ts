/** Hit testing for the 'buttons' touch scheme. Screen space: x right, y down. */

/** What one finger does. 'both' is the strip between BURN and FIRE. */
export type Zone = 'left' | 'right' | 'burn' | 'both' | 'fire' | 'bomb';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the controls are drawn. */
export interface Drawn {
  left: Box;
  right: Box;
  fire: Box;
  both: Box;
  burn: Box;
  bomb: Box;
}

/** How far beyond the drawing a thumb still counts. */
export const REACH = { side: 20, above: 24, bomb: 10, strip: 5 } as const;

/**
 * The zone under (x, y). Hit areas are larger than the drawing: they run to the screen's side and
 * bottom edges, and the gap between the two thumbs is split between them.
 */
export function hitZone(x: number, y: number, d: Drawn): Zone | null {
  const radius = (d.bomb.right - d.bomb.left) / 2;
  const fromBomb = Math.hypot(x - (d.bomb.left + radius), y - (d.bomb.top + radius));
  if (fromBomb <= radius + REACH.bomb) return 'bomb';

  const middle = (d.right.right + d.burn.left) / 2;
  if (x < Math.min(middle, d.right.right + REACH.side)) {
    if (y < d.left.top - REACH.above) return null;
    return x < (d.left.right + d.right.left) / 2 ? 'left' : 'right';
  }
  if (x < Math.max(middle, d.burn.left - REACH.side) || y < d.fire.top - REACH.above) return null;
  if (y < d.both.top - REACH.strip) return 'fire';
  return y <= d.both.bottom + REACH.strip ? 'both' : 'burn';
}
