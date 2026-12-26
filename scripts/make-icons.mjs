/**
 * Draws the home screen icons from the game's own ship art, on black, into public/icons.
 * Run again after changing the ship: `node scripts/make-icons.mjs`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { C, playerColour } from '../src/game/render/palette.ts';
import { shipPixels } from '../src/game/render/shipArt.ts';

/** Name, size in pixels, and the share of it the ship's height takes. */
const ICONS = [
  ['icon-192', 192, 0.72],
  ['icon-512', 512, 0.72],
  // Android may cut a maskable icon to a circle 80% across.
  ['icon-maskable-512', 512, 0.52],
  ['apple-touch-icon', 180, 0.72],
];

/** Player 1's ship pointing up, coloured as in render/sprites.ts. */
const tones = playerColour(0);
const colour = { nose: tones.main, edge: C.white, body: C.silver };
const ship = shipPixels(0).map((p) => ({
  ...p,
  rgb: Buffer.from(
    (Math.abs(p.dx) + Math.abs(p.dy) <= 1 ? tones.main : colour[p.tone]).slice(1),
    'hex',
  ),
}));
const xs = ship.map((p) => p.dx);
const ys = ship.map((p) => p.dy);
const left = Math.min(...xs);
const top = Math.min(...ys);
const across = Math.max(...xs) - left + 1;
const down = Math.max(...ys) - top + 1;

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** An opaque 8-bit RGB PNG; `rows` start with their filter byte, 0 for none. */
function png(size, rows) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const folder = new URL('../public/icons/', import.meta.url);
mkdirSync(folder, { recursive: true });
for (const [name, size, share] of ICONS) {
  // A whole number of pixels to each of the ship's, so that they stay square and crisp.
  const scale = Math.floor((size * share) / down);
  const x0 = Math.floor((size - across * scale) / 2);
  const y0 = Math.floor((size - down * scale) / 2);
  const line = size * 3 + 1;
  const rows = Buffer.alloc(line * size);
  for (const p of ship) {
    for (let y = 0; y < scale; y++) {
      for (let x = 0; x < scale; x++) {
        const px = x0 + (p.dx - left) * scale + x;
        const py = y0 + (p.dy - top) * scale + y;
        p.rgb.copy(rows, py * line + 1 + px * 3);
      }
    }
  }
  writeFileSync(new URL(`${name}.png`, folder), png(size, rows));
}
