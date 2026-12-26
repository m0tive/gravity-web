/** The logo, drawn from blocks 7 high so that it needs no font or image file. */
const GLYPHS: Record<string, readonly string[]> = {
  G: ['01110', '11011', '11000', '11011', '11001', '11011', '01110'],
  R: ['11110', '11011', '11011', '11110', '11100', '11010', '11011'],
  A: ['01110', '11011', '11011', '11111', '11011', '11011', '11011'],
  V: ['11011', '11011', '11011', '11011', '11011', '01110', '00100'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  Y: ['11011', '11011', '11011', '01110', '00100', '00100', '00100'],
  // Wider than the rest, or it reads as a U.
  W: ['1100011', '1100011', '1100011', '1101011', '1101011', '1111111', '0110110'],
  E: ['11111', '11000', '11000', '11110', '11000', '11000', '11111'],
  B: ['11110', '11011', '11011', '11110', '11011', '11011', '11110'],
};

function path(word: string, only?: number): string {
  let left = 0;
  return [...word]
    .flatMap((letter) => {
      const rows = GLYPHS[letter] ?? [];
      const start = left;
      // A block of space between letters.
      left += (rows[0]?.length ?? 0) + 1;
      return rows.flatMap((row, y) =>
        [...row].map((on, x) =>
          on === '1' && (only ?? y) === y ? `M${start + x} ${y}h1v1h-1z` : '',
        ),
      );
    })
    .join('');
}

/** A flat colour for each row of blocks, light at the top. */
const STRIPES = ['#ffdd99', '#ffdd22', '#ffdd22', '#ee8822', '#ee8822', '#ee6611', '#ee6611'];

const WORDS = [
  { text: 'GRAVITY', x: 0, y: 0 },
  // Centred under the longer word: (41 - 19) / 2.
  { text: 'WEB', x: 11, y: 8 },
].map(({ text, x, y }) => ({
  x,
  y,
  d: path(text),
  rows: STRIPES.map((_, row) => path(text, row)),
}));

export default function Title() {
  return (
    <h1 className="title">
      <svg viewBox="0 0 42 16" role="img" aria-label="Gravity Web" shapeRendering="crispEdges">
        {WORDS.map((word) => (
          <g key={word.y} transform={`translate(${word.x} ${word.y})`}>
            <path d={word.d} transform="translate(0.45 0.45)" fill="#883311" />
            {STRIPES.map((fill, row) => (
              <path key={row} d={word.rows[row]} fill={fill} />
            ))}
          </g>
        ))}
      </svg>
    </h1>
  );
}
