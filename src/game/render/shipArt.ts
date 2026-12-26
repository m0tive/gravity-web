/**
 * The ship, drawn by hand: five headings from straight up to 45 degrees, on a grid centred on the
 * ship. The other twenty-seven are mirror images and quarter turns, so every one stays crisp.
 * A triangle with a notch in its base; the two rear corners are the legs.
 */

export const HEADINGS = 32;
/** Pixels from the centre to the edge of the grid. */
export const SHIP_REACH = 8;

// prettier-ignore
const DRAWN: readonly (readonly string[])[] = [
  // 0 degrees
  [
    '.................',
    '........#........',
    '........#........',
    '.......###.......',
    '.......###.......',
    '......#####......',
    '......#####......',
    '.....#######.....',
    '.....#######.....',
    '....#########....',
    '....#########....',
    '...###########...',
    '...####...####...',
    '..####.....####..',
    '..###.......###..',
    '.................',
    '.................',
  ],
  // 11.25 degrees
  [
    '.................',
    '.........#.......',
    '.........#.......',
    '........###......',
    '.......####......',
    '.......####......',
    '......#####......',
    '.....#######.....',
    '....########.....',
    '....########.....',
    '...#########.....',
    '..###########....',
    '.#####..#####....',
    '.###......###....',
    '...........###...',
    '............##...',
    '.................',
  ],
  // 22.5 degrees
  [
    '.................',
    '...........#.....',
    '..........##.....',
    '.........###.....',
    '........####.....',
    '.......#####.....',
    '......######.....',
    '.....#######.....',
    '....########.....',
    '...#########.....',
    '..##########.....',
    '.####..#####.....',
    '........####.....',
    '.........###.....',
    '..........##.....',
    '...........#.....',
    '.................',
  ],
  // 33.75 degrees
  [
    '.................',
    '............#....',
    '...........##....',
    '..........###....',
    '.........####....',
    '.......#####.....',
    '.....#######.....',
    '....########.....',
    '..##########.....',
    '.###########.....',
    '.###..######.....',
    '.......#####.....',
    '........####.....',
    '........####.....',
    '.........###.....',
    '.........##......',
    '.................',
  ],
  // 45 degrees
  [
    '.................',
    '.................',
    '..............#..',
    '............##...',
    '..........####...',
    '........#####....',
    '......#######....',
    '...#########.....',
    '.###########.....',
    '...########......',
    '.....######......',
    '......####.......',
    '.......###.......',
    '.......###.......',
    '........#........',
    '........#........',
    '.................',
  ],
];

export interface ShipPixel {
  dx: number;
  dy: number;
  /** 'nose' is the tip, 'edge' the light outline, 'body' the flat inside. */
  tone: 'nose' | 'edge' | 'body';
}

export function headingIndex(angle: number): number {
  const i = Math.round((angle / (Math.PI * 2)) * HEADINGS) % HEADINGS;
  return i < 0 ? i + HEADINGS : i;
}

/** The covered cells at a heading, as offsets from the ship's centre. */
function cells(index: number): [number, number][] {
  const quarter = HEADINGS / 4;
  const turns = Math.floor(index / quarter);
  const step = index % quarter;
  const mirrored = step > quarter / 2;
  const art = DRAWN[mirrored ? quarter - step : step]!;
  const out: [number, number][] = [];
  art.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== '#') continue;
      let dx = i - SHIP_REACH;
      let dy = j - SHIP_REACH;
      // Mirror about the up-right diagonal, then turn clockwise a quarter at a time.
      if (mirrored) [dx, dy] = [-dy, -dx];
      for (let t = 0; t < turns; t++) [dx, dy] = [-dy, dx];
      // Negating zero gives -0, which is not wanted.
      out.push([dx + 0, dy + 0]);
    }
  });
  return out;
}

export function shipPixels(index: number): ShipPixel[] {
  const list = cells(index);
  const covered = new Set(list.map(([x, y]) => `${x},${y}`));
  const has = (x: number, y: number) => covered.has(`${x},${y}`);
  const a = (index / HEADINGS) * Math.PI * 2;
  const along = ([x, y]: [number, number]) => x * Math.sin(a) - y * Math.cos(a);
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
