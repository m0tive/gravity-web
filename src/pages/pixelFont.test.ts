import { describe, expect, it } from 'vitest';
import { blocks, buildFont, GLYPHS } from './pixelFont.ts';

const NEEDED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;!?\'"-+/()%·';

describe('the pixel font', () => {
  it('has every character the pages use', () => {
    expect([...NEEDED].filter((c) => !(c in GLYPHS))).toEqual([]);
  });

  it('keeps each glyph to 7 or 9 rows of five pixels', () => {
    for (const [char, rows] of Object.entries(GLYPHS)) {
      expect(rows, char).toMatch(/^([0-9a-v]{7}|[0-9a-v]{9})$/);
    }
  });

  it('joins pixels into rectangles that cover exactly the set bits', () => {
    for (const [char, rows] of Object.entries(GLYPHS)) {
      const drawn = Array.from({ length: rows.length }, () => 0);
      for (const b of blocks(rows)) {
        for (let y = b.y; y < b.y + b.h; y++) {
          for (let x = b.x; x < b.x + b.w; x++) drawn[y]! |= 16 >> x;
        }
      }
      expect(drawn, char).toEqual([...rows].map((d) => parseInt(d, 32)));
    }
  });

  it('builds a TrueType file whose tables lie inside it and sum correctly', () => {
    const view = new DataView(buildFont());
    expect(view.getUint32(0)).toBe(0x00010000);
    const tables = view.getUint16(4);
    for (let i = 0; i < tables; i++) {
      const record = 12 + i * 16;
      const at = view.getUint32(record + 8);
      expect(at % 4).toBe(0);
      expect(at + view.getUint32(record + 12)).toBeLessThanOrEqual(view.byteLength);
    }
    let sum = 0;
    for (let at = 0; at < view.byteLength; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
    expect(sum).toBe(0xb1b0afba);
  });
});
