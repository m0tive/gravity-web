import { describe, expect, it } from 'vitest';
import { hitZone } from './zones.ts';
import type { Box, Drawn } from './zones.ts';

const box = (left: number, top: number, w: number, h: number): Box => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
});

// A 320 x 568 screen, the narrowest we lay out for.
const drawn: Drawn = {
  left: box(8, 446, 77, 108),
  right: box(91, 446, 77, 108),
  fire: box(184, 354, 128, 70),
  both: box(184, 428, 128, 34),
  burn: box(184, 466, 128, 88),
  bomb: box(120, 370, 56, 56),
};
const at = (x: number, y: number) => hitZone(x, y, drawn);

describe('hitZone', () => {
  it('finds each control in its middle', () => {
    for (const [name, b] of Object.entries<Box>({ ...drawn })) {
      expect(at((b.left + b.right) / 2, (b.top + b.bottom) / 2)).toBe(name);
    }
  });

  it('reaches to the screen edges and a little above', () => {
    expect(at(0, 567)).toBe('left');
    expect(at(40, 430)).toBe('left');
    expect(at(319, 567)).toBe('burn');
    expect(at(319, 340)).toBe('fire');
  });

  it('has no dead gap between the arrows, or between the pieces of the pad', () => {
    expect(at(87, 500)).toBe('left');
    expect(at(89, 500)).toBe('right');
    for (let y = 354; y < 568; y++) expect(at(250, y)).not.toBeNull();
    expect(at(250, 424)).toBe('both');
    expect(at(250, 466)).toBe('both');
  });

  it('splits the space between the thumbs', () => {
    expect(at(175, 500)).toBe('right');
    expect(at(177, 500)).toBe('burn');
  });

  it('is nothing out in the cave', () => {
    expect(at(40, 200)).toBeNull();
    expect(at(250, 200)).toBeNull();
  });
});
