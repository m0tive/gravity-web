/** True on phones and tablets; false on a laptop that merely has a touch screen. */
export function prefersTouch(): boolean {
  if (window.matchMedia('(pointer: coarse)').matches) return true;
  return navigator.maxTouchPoints > 0 && !window.matchMedia('(pointer: fine)').matches;
}
