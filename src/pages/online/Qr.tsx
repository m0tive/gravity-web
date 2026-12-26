import type { CSSProperties } from 'react';
import { QR_DARK, QR_LIGHT, qrSvg } from '../../net/qr.ts';

/** Never narrower than this on screen, and a whole number of pixels a module. */
const MIN_PX = 240;

export default function Qr({ link }: { link: string }) {
  const { size, path } = qrSvg(link);
  const px = size * Math.ceil(MIN_PX / size);
  return (
    <svg
      className="qr"
      // For wider screens to size by, in whole pixels a module.
      style={{ '--modules': size } as CSSProperties}
      width={px}
      height={px}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code of the link to join this game"
    >
      <rect width={size} height={size} fill={QR_LIGHT} />
      <path d={path} fill={QR_DARK} />
    </svg>
  );
}
