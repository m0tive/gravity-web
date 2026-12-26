/** Moving the menu cursor: the arrow keys, or W and S. */
export function menuStep(code: string): -1 | 0 | 1 {
  if (code === 'ArrowUp' || code === 'KeyW') return -1;
  return code === 'ArrowDown' || code === 'KeyS' ? 1 : 0;
}

/** The next place in a list of `count`, wrapping at both ends. From nowhere (-1), an end. */
export function moveCursor(index: number, count: number, step: -1 | 1): number {
  if (count <= 0) return -1;
  if (index < 0) return step > 0 ? 0 : count - 1;
  return (index + step + count) % count;
}
