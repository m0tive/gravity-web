/** Everything prerendered once: ships, turrets, pods, arrows, plants. */
import { C, playerColour } from './palette.ts';
import { HEADINGS, SHIP_REACH, shipPixels } from './shipArt.ts';

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  return { canvas, ctx };
}

/** A sprite from character art: each letter is a colour in `key`, anything else is clear. */
function fromArt(rows: readonly string[], key: Record<string, string>): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(rows[0]!.length, rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const colour = key[row[x]!];
      if (!colour) continue;
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return canvas;
}

function shipSprites(player: number, flash: boolean): HTMLCanvasElement[] {
  const tones = playerColour(player);
  const colour = { nose: C.white, edge: tones.light, body: tones.main };
  return Array.from({ length: HEADINGS }, (_, i) => {
    const size = SHIP_REACH * 2 + 1;
    const { canvas, ctx } = canvasOf(size, size);
    for (const p of shipPixels(i)) {
      ctx.fillStyle = flash ? C.white : colour[p.tone];
      ctx.fillRect(SHIP_REACH + p.dx, SHIP_REACH + p.dy, 1, 1);
    }
    return canvas;
  });
}

/** A square sprite turned clockwise by quarter turns, pixel for pixel. */
function turned(image: HTMLCanvasElement, turns: number): HTMLCanvasElement {
  const size = image.width;
  const { canvas, ctx } = canvasOf(size, size);
  ctx.imageSmoothingEnabled = false;
  ctx.translate(size / 2, size / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(image, -size / 2, -size / 2);
  return canvas;
}

/** A squat gun base standing on the bottom edge; turned to match its wall. */
const TURRET = [
  '.................',
  '.................',
  '.................',
  '.................',
  '.................',
  '.................',
  '.................',
  '......ssss.......',
  '.....ssssgg......',
  '....sssssggg.....',
  '....sssrrggg.....',
  '....sssrrggg.....',
  '..ssssssssssss...',
  '..gggggggggggg...',
  '..gddgddgddgdg...',
  '.gggggggggggggg..',
  '.................',
];
export const TURRET_SIZE = TURRET.length;

/** A square canister with a lit core: two frames, so that it blinks. */
const POD = [
  'ssssssssss',
  'sccccccccs',
  'scddddddcs',
  'scddwwddcs',
  'scdwwwwdcs',
  'scdwwwwdcs',
  'scddwwddcs',
  'scddddddcs',
  'sccccccccs',
  'gggggggggg',
];
export const POD_SIZE = POD.length;

const PLANT = ['..g....', 'g.g..g.', 'g.g.g..', '.ggg.g.', '..ggg..', '...g...'];

export const ARROW_SIZE = 9;

/** Arrowheads pointing up and up-right; quarter turns give the other six. */
const ARROWS = [
  [
    '.........',
    '.........',
    '....a....',
    '...aaa...',
    '..aaaaa..',
    '.aaaaaaa.',
    '.........',
    '.........',
    '.........',
  ],
  [
    '.........',
    '.........',
    '..aaaaa..',
    '...aaaa..',
    '....aaa..',
    '.....aa..',
    '......a..',
    '.........',
    '.........',
  ],
];

function arrowSprites(colour: string): HTMLCanvasElement[] {
  return Array.from({ length: 8 }, (_, i) =>
    turned(fromArt(ARROWS[i % 2]!, { a: colour }), Math.floor(i / 2)),
  );
}

export interface Sprites {
  ship(player: number, heading: number, flash: boolean): HTMLCanvasElement;
  /** `angle` points away from the wall, in quarter turns. */
  turret(angle: number): HTMLCanvasElement;
  arrow(colour: string, angle: number): HTMLCanvasElement;
  pods: [HTMLCanvasElement, HTMLCanvasElement];
  plant: HTMLCanvasElement;
}

export function createSprites(players: number): Sprites {
  const ships = Array.from({ length: players }, (_, p) => [
    shipSprites(p, false),
    shipSprites(p, true),
  ]);
  const key = { s: C.silver, g: C.grey, d: C.slate, r: C.red };
  const upright = fromArt(TURRET, key);
  const turrets = [0, 1, 2, 3].map((turns) => turned(upright, turns));
  const pod = (core: string) =>
    fromArt(POD, { s: C.silver, g: C.grey, c: C.cyan, d: C.cyanDark, w: core });
  const arrows = new Map<string, HTMLCanvasElement[]>();
  const turn = (angle: number, of: number) =>
    ((Math.round((angle / (Math.PI * 2)) * of) % of) + of) % of;
  return {
    ship: (player, heading, flash) => ships[player]![flash ? 1 : 0]![heading]!,
    turret: (angle) => turrets[turn(angle, 4)]!,
    arrow: (colour, angle) => {
      let set = arrows.get(colour);
      if (!set) arrows.set(colour, (set = arrowSprites(colour)));
      return set[turn(angle, 8)]!;
    },
    pods: [pod(C.white), pod(C.cyan)],
    plant: fromArt(PLANT, { g: C.green }),
  };
}
