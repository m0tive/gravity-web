/** A join link as a QR code, to draw as inline SVG. Always black on white: some scanners need it. */
import { encode } from 'uqr';

/** The white margin the QR standard asks for, in modules. */
export const QR_QUIET_ZONE = 4;
export const QR_DARK = '#000';
export const QR_LIGHT = '#fff';

export interface QrSvg {
  /** Side of the square viewBox, in modules, margin included. Fill it with QR_LIGHT first. */
  size: number;
  /** The dark modules as one path, merged into horizontal runs. */
  path: string;
}

export function qrSvg(text: string): QrSvg {
  const { data } = encode(text, { ecc: 'M', border: 0 });
  const n = data.length;
  let path = '';
  data.forEach((row, y) => {
    for (let x = 0; x < n; x++) {
      if (!row[x]) continue;
      const start = x;
      while (row[x + 1]) x++;
      const wide = x + 1 - start;
      path += `M${start + QR_QUIET_ZONE} ${y + QR_QUIET_ZONE}h${wide}v1h${-wide}z`;
    }
  });
  return { size: n + QR_QUIET_ZONE * 2, path };
}
