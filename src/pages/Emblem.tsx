import { EMBLEM_SIZE, emblemPath, type Shade } from './emblemArt.ts';

const SHADES: readonly Shade[] = ['planet', 'band', 'orbit', 'ship'];
const PATHS = SHADES.map((shade) => ({ shade, d: emblemPath(shade) }));

export default function Emblem() {
  return (
    <svg
      className="emblem"
      viewBox={`0 0 ${EMBLEM_SIZE} ${EMBLEM_SIZE}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {PATHS.map(({ shade, d }) => (
        <path key={shade} className={`emblem-${shade}`} d={d} />
      ))}
    </svg>
  );
}
