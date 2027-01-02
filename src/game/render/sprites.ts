/** Everything prerendered once: ships, turrets, pods, arrows, and the theme's decorations. */
import { C, playerColour } from './palette.ts';
import { HEADINGS, SHIP_REACH } from '../shipShape.ts';
import { shipPixels } from './shipArt.ts';
import type { Theme } from './themes.ts';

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

/**
 * The first ship of a team is as before: player 1 white and grey with cyan trim, player 2 orange.
 * The second is its team's colour with stripes across the hull.
 */
function shipColours(player: number): Record<'nose' | 'edge' | 'body' | 'stripe', string> {
  const tones = playerColour(player);
  const first =
    player % 2 === 0
      ? { nose: tones.main, edge: C.white, body: C.silver }
      : { nose: C.white, edge: tones.light, body: tones.main };
  if (player < 2) return { ...first, stripe: first.body };
  const stripe = player % 2 === 0 ? C.white : C.yellow;
  return { nose: C.white, edge: tones.main, body: tones.dark, stripe };
}

function shipSprites(player: number, flash: boolean): HTMLCanvasElement[] {
  const colour = shipColours(player);
  return Array.from({ length: HEADINGS }, (_, i) => {
    const size = SHIP_REACH * 2 + 1;
    const { canvas, ctx } = canvasOf(size, size);
    const pixels = shipPixels(i);
    const angle = (i / HEADINGS) * Math.PI * 2;
    // A black edge above and beside sets the hull off from ground; none below, under the feet.
    ctx.fillStyle = C.black;
    for (const p of pixels) {
      ctx.fillRect(SHIP_REACH + p.dx - 1, SHIP_REACH + p.dy, 3, 1);
      ctx.fillRect(SHIP_REACH + p.dx, SHIP_REACH + p.dy - 1, 1, 1);
    }
    for (const p of pixels) {
      // A cyan canopy in the middle of player 1's hull.
      const canopy = player === 0 && Math.abs(p.dx) + Math.abs(p.dy) <= 1;
      // Bands two pixels deep, measured along the ship so that they turn with it.
      const along = p.dx * Math.sin(angle) - p.dy * Math.cos(angle);
      const striped = p.tone !== 'nose' && Math.floor((along + 8) / 2) % 2 === 0;
      const paint = striped && player >= 2 ? colour.stripe : colour[p.tone];
      ctx.fillStyle = flash ? C.white : canopy ? playerColour(player).main : paint;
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

/** A swivel on a blue block, standing on the bottom edge; turned to match its wall. */
const TURRET = [
  '.................',
  '.................',
  '.................',
  '.................',
  '.................',
  '.................',
  '......kkkkk......',
  '.....kwwssgk.....',
  '....kwwsssggk....',
  '....kwssrrggk....',
  '....kssssgggk....',
  '.iiiiiiiiiiiiiii.',
  '.iaaaaaaaaaaaabn.',
  '.iabbiibbbiibbbn.',
  '.iabbbbbbbbbbbbn.',
  '.nnnnnnnnnnnnnnn.',
  '.................',
];
export const TURRET_SIZE = TURRET.length;

/** A crate with a lit core: two frames, so that it blinks. Outlined to stand out, except where it stands. */
const POD = [
  'kkkkkkkkkkkk',
  'kwwwwwwwwwwk',
  'kwccccccccgk',
  'kwcddddddcgk',
  'kwcddwwddcgk',
  'kwcdwwwwdcgk',
  'kwcdwwwwdcgk',
  'kwcddwwddcgk',
  'kwcddddddcgk',
  'kwccccccccgk',
  'kggggggggggk',
  'kggggggggggk',
];
export const POD_SIZE = POD.length;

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
  heavyPods: [HTMLCanvasElement, HTMLCanvasElement];
  plant: HTMLCanvasElement;
  drips: HTMLCanvasElement[];
}

export function createSprites(players: number, theme: Theme): Sprites {
  const ships = Array.from({ length: players }, (_, p) => [
    shipSprites(p, false),
    shipSprites(p, true),
  ]);
  const key = {
    k: C.black,
    w: C.white,
    s: C.silver,
    g: C.grey,
    r: C.red,
    i: C.ice,
    a: C.azure,
    b: C.blue,
    n: C.navy,
  };
  const upright = fromArt(TURRET, key);
  const turrets = [0, 1, 2, 3].map((turns) => turned(upright, turns));
  const pod = (core: string, light: string = C.cyan, dark: string = C.cyanDark) =>
    // The frame's white and the core share a letter in the art; only the core blinks.
    fromArt(
      POD.map((row, y) =>
        y > 3 && y < 8 ? row.slice(0, 3) + row.slice(3, 9).replace(/w/g, 'x') + row.slice(9) : row,
      ),
      { k: C.black, w: C.white, g: C.silver, c: light, d: dark, x: core },
    );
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
    heavyPods: [pod(C.white, C.orange, C.orangeDark), pod(C.yellow, C.orange, C.orangeDark)],
    plant: fromArt(theme.plant, { g: C.green, G: C.greenDark, t: C.orangeDark, w: C.white }),
    drips: theme.drips.map((art) =>
      fromArt(art, { d: theme.dark, m: theme.main, l: theme.light, r: theme.rim }),
    ),
  };
}
