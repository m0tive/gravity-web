import { describe, expect, it } from 'vitest';
import { GRAVITY, SHIP, TILE, TURRET } from '../config.ts';
import { Material } from '../types.ts';
import type { LevelSource } from '../types.ts';
import { compileLevel, validateLevel } from './compile.ts';

const rows = [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..........#',
  '#..===..To.#',
  '#++#########',
  '############',
];

function level(changes: Partial<LevelSource> = {}): LevelSource {
  return { id: 'test', name: 'Test', brief: '', mode: 'solo', seed: 1, rows, ...changes };
}

/** The test level with one tile replaced. */
function withTile(col: number, row: number, char: string): LevelSource {
  return level({
    rows: rows.map((line, r) =>
      r === row ? line.slice(0, col) + char + line.slice(col + 1) : line,
    ),
  });
}

describe('validateLevel', () => {
  it('accepts a good level', () => {
    expect(validateLevel(level())).toEqual([]);
  });

  it.each([
    ['unequal rows', level({ rows: [...rows.slice(0, -1), '###'] }), 'row 8: is 3 wide'],
    ['unknown character', withTile(2, 1, 'x'), "row 2, column 3: unknown character 'x'"],
    ['open border', withTile(0, 2, '.'), 'row 3, column 1: the outer border'],
    ['soft border', withTile(0, 2, '+'), "row 3, column 1: the outer border must be rock '#'"],
    ['short pad', withTile(5, 5, '.'), 'row 6, column 4: pad is shorter than 3'],
    ['blocked pad', withTile(4, 4, '#'), 'row 6, column 5: pad needs 2 empty tiles'],
    ['loose turret', withTile(8, 2, 'T'), 'row 3, column 9: turret has no rock or dirt'],
    ['no pods', withTile(9, 5, '.'), 'at least one pod'],
    [
      'no home pad',
      level({ rows: rows.map((r) => r.replaceAll('=', '.')) }),
      "home pad '=', found 0",
    ],
    ['duel without pads', level({ mode: 'duel' }), "exactly one pad '1', found 0"],
    ['no rows', level({ rows: [] }), 'no rows'],
  ])('reports %s', (_, source, message) => {
    expect(validateLevel(source).join('\n')).toContain(message);
  });

  it('takes a heavy pod for a pod', () => {
    const heavy = withTile(9, 5, 'O');
    expect(validateLevel(heavy)).toEqual([]);
    expect(compileLevel(heavy).pods).toEqual([{ ...compileLevel(level()).pods[0], heavy: true }]);
  });

  it('makes compileLevel throw the same message', () => {
    expect(() => compileLevel(withTile(2, 1, 'x'))).toThrow('row 2, column 3');
  });
});

describe('compileLevel', () => {
  const compiled = compileLevel(level());
  const cell = (x: number, y: number) => compiled.terrain.cells[y * compiled.terrain.width + x];

  it('places the pad, start, turret and pod', () => {
    expect(compiled.gravity).toBe(GRAVITY);
    expect(compiled.pads).toEqual([{ x: 48, y: 80, width: 48, owner: 0 }]);
    expect(compiled.starts).toEqual([{ x: 72, y: 80 - SHIP.radius }]);
    expect(compiled.turrets).toEqual([{ x: 136, y: 96 - TURRET.radius, angle: 0 }]);
    expect(compiled.pods).toEqual([{ x: 152, y: 90 }]);
  });

  it('tops pads with a slab of metal over the material below', () => {
    expect(cell(60, 80)).toBe(Material.Metal);
    expect(cell(60, 84)).toBe(Material.Metal);
    expect(cell(60, 85)).toBe(Material.Rock);
    expect(cell(60, 79)).toBe(Material.Empty);
    expect(cell(TILE * 2 + 8, TILE * 6 + 8)).toBe(Material.Dirt);
  });

  it('keeps rock square on the tile grid and rounds dirt off', () => {
    const { terrain } = compileLevel(
      level({
        rows: rows.map((r, i) => (i === 2 ? '#.##..++...#' : i === 3 ? '#.....++...#' : r)),
      }),
    );
    const at = (x: number, y: number) => terrain.cells[y * terrain.width + x];
    for (let y = 2 * TILE; y < 3 * TILE; y++) {
      for (let x = 2 * TILE; x < 4 * TILE; x++) expect(at(x, y)).toBe(Material.Rock);
      expect(at(4 * TILE, y)).toBe(Material.Empty);
    }
    // The corner of the dirt square is gone, its middle is not.
    expect(at(6 * TILE, 2 * TILE)).toBe(Material.Empty);
    expect(at(7 * TILE, 3 * TILE)).toBe(Material.Dirt);
  });

  it('defaults to the alien theme', () => {
    expect(compiled.theme).toBe('alien');
    expect(compileLevel(level({ theme: 'arctic' })).theme).toBe('arctic');
  });

  it('returns fresh, identical terrain each time, varying with the seed', () => {
    const again = compileLevel(level());
    expect(again.terrain.cells).not.toBe(compiled.terrain.cells);
    expect(again.terrain.cells).toEqual(compiled.terrain.cells);
    expect(compileLevel(level({ seed: 2 })).terrain.cells).not.toEqual(compiled.terrain.cells);
  });
});
