import { C, playerColour } from '../../game/render/palette.ts';
import { shipPixels } from '../../game/render/shipArt.ts';

/** The seat's ship, nose up, painted as in game/render/sprites.ts: second ships are striped. */
export default function ShipIcon({ seat }: { seat: number }) {
  const tones = playerColour(seat);
  const left = seat % 2 === 0;
  const colour =
    seat < 2
      ? left
        ? { nose: tones.main, edge: C.white, body: C.silver }
        : { nose: C.white, edge: tones.light, body: tones.main }
      : { nose: C.white, edge: tones.main, body: tones.dark };
  const stripe = left ? C.white : C.yellow;
  return (
    <svg className="ship" viewBox="-8 -8 17 17" shapeRendering="crispEdges" aria-hidden="true">
      {shipPixels(0).map((p) => {
        const striped = seat >= 2 && p.tone !== 'nose' && Math.floor((8 - p.dy) / 2) % 2 === 0;
        const canopy = seat === 0 && Math.abs(p.dx) + Math.abs(p.dy) <= 1;
        return (
          <rect
            key={`${p.dx},${p.dy}`}
            x={p.dx}
            y={p.dy}
            width="1"
            height="1"
            fill={canopy ? tones.main : striped ? stripe : colour[p.tone]}
          />
        );
      })}
    </svg>
  );
}
