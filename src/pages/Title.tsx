/** The logo, drawn from 5 by 7 blocks so that it needs no font or image file. */
const GLYPHS: Record<string, readonly string[]> = {
  G: ['01110', '11011', '11000', '11011', '11001', '11011', '01110'],
  R: ['11110', '11011', '11011', '11110', '11100', '11010', '11011'],
  A: ['01110', '11011', '11011', '11111', '11011', '11011', '11011'],
  V: ['11011', '11011', '11011', '11011', '11011', '01110', '00100'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  Y: ['11011', '11011', '11011', '01110', '00100', '00100', '00100'],
  W: ['11011', '11011', '11011', '11111', '11111', '11011', '10001'],
  E: ['11111', '11000', '11000', '11110', '11000', '11000', '11111'],
  B: ['11110', '11011', '11011', '11110', '11011', '11011', '11110'],
};

function path(word: string): string {
  return [...word]
    .flatMap((letter, index) =>
      (GLYPHS[letter] ?? []).flatMap((row, y) =>
        [...row].map((on, x) => (on === '1' ? `M${index * 6 + x} ${y}h1v1h-1z` : '')),
      ),
    )
    .join('');
}

const WORDS = [
  { d: path('GRAVITY'), x: 0, y: 0 },
  // Centred under the longer word: (41 - 17) / 2.
  { d: path('WEB'), x: 12, y: 8 },
];

export default function Title() {
  return (
    <h1 className="title">
      <svg viewBox="0 0 42 16" role="img" aria-label="Gravity Web" shapeRendering="crispEdges">
        <defs>
          <linearGradient id="copper" x1="0" y1="0" x2="0" y2="7" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffe0a8" />
            <stop offset="0.45" stopColor="#e78f59" />
            <stop offset="0.55" stopColor="#8a3f4a" />
            <stop offset="0.65" stopColor="#c37ffa" />
            <stop offset="1" stopColor="#e9ccff" />
          </linearGradient>
        </defs>
        {WORDS.map((word) => (
          <g key={word.y} transform={`translate(${word.x} ${word.y})`}>
            <path d={word.d} transform="translate(0.45 0.45)" fill="#4b2a6e" />
            <path d={word.d} fill="url(#copper)" />
          </g>
        ))}
      </svg>
    </h1>
  );
}
