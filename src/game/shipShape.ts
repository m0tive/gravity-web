/**
 * The ship's outline, drawn by hand: five headings from straight up to 45 degrees, on a grid
 * centred on the ship. The other twenty-seven are mirror images and quarter turns, so every one
 * stays crisp. A triangle with a notch in its base; the two rear corners are the legs.
 *
 * The renderer draws these pixels and the sim digs them out of soft ground, so that the print a
 * ship leaves is the ship on screen.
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

/**
 * The pixel column a ship at `x` is drawn in. A ship exactly between two, as one pushed flat
 * against a wall is, takes the one nearer the map's left or right edge: mirrored ships then leave
 * mirrored prints.
 */
export const columnOf = (x: number, mapWidth: number): number =>
  2 * x < mapWidth ? Math.floor(x) : Math.ceil(x) - 1;

export function headingIndex(angle: number): number {
  const turned = (angle / (Math.PI * 2)) * HEADINGS;
  // A half rounds away from zero both ways, so that mirrored angles get mirrored headings.
  const i = (Math.sign(turned) * Math.round(Math.abs(turned))) % HEADINGS;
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

/** `cells` of every heading, worked out once. */
export const SHAPES: readonly (readonly (readonly [number, number])[])[] = Array.from(
  { length: HEADINGS },
  (_, i) => cells(i),
);
