/**
 * The last few touches, coarsely: down, up or cancel, how many fingers, and on which control. Held
 * in memory only; they go out with the heartbeat and the other entries that matter.
 */
const KEPT = 8;

const recent: string[] = [];
const fingers = new Set<number>();

/** Those not yet handed over. */
export const takeTouches = (): string => recent.splice(0).join(', ');

/** The button or link by its words, or the touch control under the finger. Never what was typed. */
function control(event: PointerEvent): string {
  const target = event.target as Element | null;
  const item = target?.closest?.('button, a, input, textarea');
  if (item) {
    const label = item.getAttribute('aria-label') ?? item.textContent ?? '';
    return label.trim().slice(0, 24) || item.tagName.toLowerCase();
  }
  // The touch controls work out presses by place, so they are looked for by place.
  const { clientX: x, clientY: y } = event;
  const faces = ['.gw-touch__pad, .gw-touch__button', '.gw-touch__zone'].flatMap((of) => [
    ...document.querySelectorAll(of),
  ]);
  for (const face of faces) {
    const box = face.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    const name = /--([\w-]+)/.exec(face.getAttribute('class') ?? '')?.[1];
    return name ?? face.textContent ?? 'control';
  }
  return 'elsewhere';
}

export function watchTouches(): void {
  const seen = (what: 'down' | 'up' | 'cancel') => (event: PointerEvent) => {
    if (event.pointerType === 'mouse') return;
    if (what === 'down') fingers.add(event.pointerId);
    else fingers.delete(event.pointerId);
    const at = (performance.now() / 1000).toFixed(1);
    recent.push(`${at}s ${what} ${control(event)} (${fingers.size})`);
    if (recent.length > KEPT) recent.shift();
  };
  const options = { capture: true, passive: true };
  document.addEventListener('pointerdown', seen('down'), options);
  document.addEventListener('pointerup', seen('up'), options);
  document.addEventListener('pointercancel', seen('cancel'), options);
}
