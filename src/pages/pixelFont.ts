/**
 * Our own 5 by 7 bitmap font, turned into a TrueType font in memory. Text stays real text, and
 * nothing is fetched, so it also works in a sandboxed frame.
 *
 * Each glyph is its rows from the top, one base-32 digit a row, 16 being the leftmost of the five
 * pixels. Seven rows stand on the baseline; two more, where given, hang below it.
 */
export const GLYPHS: Readonly<Record<string, string>> = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg',
  G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv',
  M: 'hrllhhh', N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih',
  S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh',
  Y: 'hhha444', Z: 'v1248gv',
  a: '00e1fhf', b: 'ggmphhu', c: '00egghe', d: '11djhhf', e: '00ehvge', f: '698s888',
  g: '00fhhhf1e', h: 'ggmphhh', i: '40c444e', j: '2062222ic', k: 'ggikoki', l: 'c44444e',
  m: '00qllll', n: '00mphhh', o: '00ehhhe', p: '00uhhhugg', q: '00fhhhf11', r: '00mpggg',
  s: '00fge1u', t: '88s8896', u: '00hhhjd', v: '00hhha4', w: '00hhlla', x: '00ha4ah',
  y: '00hhhhf1e', z: '00v248v',
  '0': '6999996', '1': '4c4444e', '2': 'eh1248v', '3': 'v2421he', '4': '26aiv22',
  '5': 'vgu11he', '6': '68guhhe', '7': 'v124888', '8': 'ehhehhe', '9': 'ehhf12c',
  ' ': '0000000', '.': '00000cc', ',': '00000cc48', ':': '0cc0cc0', ';': '00cc0cc48',
  '!': '4444404', '?': 'eh12404', "'": '4480000', '"': 'aaa0000', '-': '000v000',
  '+': '044v440', '/': '01248g0', '(': '2488842', ')': '8422248', '%': 'op248j3',
  '·': '000cc00', '&': 'cik8lid', _: '000000v', '=': '00v0v00', '<': '248g842',
  '>': '8421248', '#': 'aavavaa', '[': 'e88888e', ']': 'e22222e',
}; // prettier-ignore

export const FONT_NAME = 'GravityPixel';

/** Font units per pixel. An em is ten pixels, so sizes in tens of pixels are whole multiples. */
const PIXEL = 100;
const ADVANCE = 6 * PIXEL;
const ASCENT = 8 * PIXEL;
const DESCENT = 2 * PIXEL;

export interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A glyph as rectangles in pixels, y down from the top of a capital. */
export function blocks(rows: string): Block[] {
  const done: Block[] = [];
  let open: Block[] = [];
  [...rows, '0'].forEach((digit, y) => {
    const bits = parseInt(digit, 32);
    const next: Block[] = [];
    for (let x = 0; x < 5; x++) {
      if (!(bits & (16 >> x))) continue;
      let w = 1;
      while (x + w < 5 && bits & (16 >> (x + w))) w++;
      const above = open.find((b) => b.x === x && b.w === w);
      if (above) above.h++;
      next.push(above ?? { x, y, w, h: 1 });
      x += w;
    }
    done.push(...open.filter((b) => !next.includes(b)));
    open = next;
  });
  return done;
}

/** Big-endian bytes, as font files want them. */
class Bytes {
  readonly data: number[] = [];
  u8(...values: number[]): this {
    for (const v of values) this.data.push(v & 255);
    return this;
  }
  u16(...values: number[]): this {
    for (const v of values) this.u8(v >> 8, v);
    return this;
  }
  u32(...values: number[]): this {
    for (const v of values) this.u16(v >>> 16, v & 0xffff);
    return this;
  }
  pad(): this {
    while (this.data.length % 4) this.data.push(0);
    return this;
  }
}

/** One outline: the box first, then every corner as a step from the one before. */
function outline(shapes: readonly Block[]): number[] {
  if (!shapes.length) return [];
  const rects = shapes.map((b) => ({
    left: b.x * PIXEL,
    right: (b.x + b.w) * PIXEL,
    top: (7 - b.y) * PIXEL,
    bottom: (7 - b.y - b.h) * PIXEL,
  }));
  const out = new Bytes().u16(
    rects.length,
    Math.min(...rects.map((r) => r.left)),
    Math.min(...rects.map((r) => r.bottom)),
    Math.max(...rects.map((r) => r.right)),
    Math.max(...rects.map((r) => r.top)),
  );
  rects.forEach((_, i) => out.u16(i * 4 + 3));
  out.u16(0); // No hinting instructions.
  rects.forEach(() => out.u8(1, 1, 1, 1));
  // Clockwise, which is the outside of a shape.
  const corners = rects.flatMap((r) => [
    [r.left, r.bottom],
    [r.left, r.top],
    [r.right, r.top],
    [r.right, r.bottom],
  ]);
  for (const axis of [0, 1]) {
    let last = 0;
    for (const corner of corners) {
      out.u16(corner[axis]! - last);
      last = corner[axis]!;
    }
  }
  return out.pad().data;
}

/** The whole font file. */
export function buildFont(): ArrayBuffer {
  const chars = Object.keys(GLYPHS).sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
  const codes = chars.map((c) => c.charCodeAt(0));
  // Glyph 0 stands for anything missing.
  const shapes = [blocks('vhhhhhv'), ...chars.map((c) => blocks(GLYPHS[c]!))];
  const count = shapes.length;

  const glyf = new Bytes();
  const loca = new Bytes().u32(0);
  const hmtx = new Bytes();
  for (const shape of shapes) {
    for (const byte of outline(shape)) glyf.u8(byte);
    loca.u32(glyf.data.length);
    hmtx.u16(ADVANCE, shape.length ? Math.min(...shape.map((b) => b.x)) * PIXEL : 0);
  }

  // Character to glyph: runs of consecutive codes, then the closing segment the format asks for.
  const runs: { start: number; end: number; glyph: number }[] = [];
  codes.forEach((code, i) => {
    const run = runs.at(-1);
    if (run && code === run.end + 1) run.end = code;
    else runs.push({ start: code, end: code, glyph: i + 1 });
  });
  runs.push({ start: 0xffff, end: 0xffff, glyph: 0 });
  const segments = runs.length;
  const power = 2 ** Math.floor(Math.log2(segments));
  const cmap = new Bytes().u16(0, 1, 3, 1).u32(12);
  cmap.u16(4, 16 + segments * 8, 0, segments * 2, power * 2, Math.log2(power));
  cmap.u16((segments - power) * 2);
  cmap.u16(...runs.map((r) => r.end), 0);
  cmap.u16(...runs.map((r) => r.start));
  cmap.u16(...runs.map((r) => (r.glyph ? r.glyph - r.start : 1)));
  cmap.u16(...runs.map(() => 0));

  const head = new Bytes().u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5);
  head.u16(0x000b, 10 * PIXEL).u32(0, 0, 0, 0);
  head.u16(0, -DESCENT, 5 * PIXEL, 7 * PIXEL, 0, 8, 2, 1, 0);

  const hhea = new Bytes().u32(0x00010000);
  hhea.u16(ASCENT, -DESCENT, 0, ADVANCE, 0, PIXEL, 5 * PIXEL, 1, 0, 0, 0, 0, 0, 0, 0, count);

  const most = Math.max(...shapes.map((s) => s.length));
  const maxp = new Bytes().u32(0x00010000).u16(count, most * 4, most, 0, 0, 2);
  maxp.u16(0, 0, 0, 0, 0, 0, 0, 0);

  const os2 = new Bytes().u16(4, ADVANCE, 400, 5, 0);
  os2.u16(500, 500, 0, 0, 500, 500, 0, 500, PIXEL, 3 * PIXEL, 0);
  os2.u8(2, 0, 0, 9, 0, 0, 0, 0, 0, 0).u32(1, 0, 0, 0).u8(32, 32, 32, 32);
  os2.u16(0x0040, codes[0]!, codes.at(-1)!, ASCENT, -DESCENT, 0, ASCENT, DESCENT);
  os2.u32(1, 0).u16(5 * PIXEL, 7 * PIXEL, 0, 32, 0);

  const names = [
    [1, FONT_NAME],
    [2, 'Regular'],
    [4, FONT_NAME],
    [6, FONT_NAME],
  ] as const;
  const name = new Bytes().u16(0, names.length, 6 + names.length * 12);
  let offset = 0;
  for (const [id, text] of names) {
    name.u16(3, 1, 0x0409, id, text.length * 2, offset);
    offset += text.length * 2;
  }
  for (const [, text] of names) name.u16(...[...text].map((c) => c.charCodeAt(0)));

  const post = new Bytes().u32(0x00030000, 0).u16(-PIXEL, PIXEL).u32(1, 0, 0, 0, 0);

  // The directory lists tables in this (ASCII) order.
  const tables = Object.entries({
    'OS/2': os2,
    cmap,
    glyf,
    head,
    hhea,
    hmtx,
    loca,
    maxp,
    name,
    post,
  });
  const file = new Bytes().u32(0x00010000).u16(tables.length, 128, 3, tables.length * 16 - 128);
  let at = 12 + tables.length * 16;
  let headAt = 0;
  for (const [tag, table] of tables) {
    const length = table.data.length;
    table.pad();
    file.u8(...[...tag].map((c) => c.charCodeAt(0))).u32(checksum(table.data), at, length);
    if (tag === 'head') headAt = at;
    at += table.data.length;
  }
  for (const [, table] of tables) for (const byte of table.data) file.u8(byte);

  const data = Uint8Array.from(file.data);
  new DataView(data.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(file.data)) >>> 0);
  return data.buffer;
}

function checksum(bytes: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) sum = (sum + (bytes[i]! << (24 - 8 * (i % 4)))) >>> 0;
  return sum;
}

/** Make the font available to CSS as `GravityPixel`. Where that fails, monospace stands in. */
export function installPixelFont(): void {
  if (typeof FontFace === 'undefined') return;
  document.fonts.add(new FontFace(FONT_NAME, buildFont()));
}
