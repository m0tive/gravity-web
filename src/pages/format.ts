/** mm:ss.t, rounding down so that a clock never shows a time not yet reached. */
export function clockText(seconds: number): string {
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-6);
  const min = Math.floor(tenths / 600);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${String(min).padStart(2, '0')}:${rest}`;
}

/** A gauge as a whole percentage, showing 1 rather than 0 while anything is left. */
export function percent(value: number, full: number): number {
  return Math.ceil(Math.min(1, Math.max(0, value / full)) * 100);
}
