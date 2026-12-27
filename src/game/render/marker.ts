/** "YOU" over your own ship, with a pointer under it: in world pixels, five high. */
import { C } from './palette.ts';

/** Rows of three pixels, 4 being the leftmost. */
const LETTERS = [
  [5, 5, 2, 2, 2],
  [7, 5, 5, 5, 7],
  [5, 5, 5, 5, 7],
];

export function drawYou(ctx: CanvasRenderingContext2D, x: number, y: number, colour: string) {
  const left = x - 11;
  const top = y - 26;
  ctx.fillStyle = C.black;
  ctx.fillRect(left - 2, top - 2, 26, 14);
  ctx.fillStyle = C.white;
  LETTERS.forEach((rows, i) => {
    rows.forEach((bits, row) => {
      for (let col = 0; col < 3; col++) {
        if (bits & (4 >> col)) ctx.fillRect(left + i * 8 + col * 2, top + row * 2, 2, 2);
      }
    });
  });
  ctx.fillStyle = colour;
  for (let i = 0; i < 4; i++) ctx.fillRect(x - 3 + i, top + 13 + i, 7 - 2 * i, 1);
}
