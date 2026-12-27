/**
 * The guard on a menu that appears under busy thumbs: it takes nothing until the hands have been
 * off for a while. No React here.
 */

/** No finger or key may have been down for this long. */
export const QUIET_MS = 700;
/** And the menu must have been up for this long. */
export const SHOWN_MS = 600;
/** How often to look again while something is held. */
const HELD_MS = 100;

/** How much longer the menu stays shut; 0 once it may open. */
export function shutFor(now: number, shownAt: number, held: boolean, lastAt: number): number {
  const wait = Math.max(shownAt + SHOWN_MS - now, lastAt + QUIET_MS - now, 0);
  return held ? Math.max(wait, HELD_MS) : wait;
}

let fingers = 0;
const buttons = new Set<number>();
const keys = new Set<string>();
/** When anything last went down or up. */
let lastAt = -Infinity;
let watching = false;

const stamp = () => {
  lastAt = performance.now();
};

function touch(event: TouchEvent): void {
  // The browser's own count, so that one missed lift cannot leave the menu shut for good.
  fingers = event.touches.length;
  stamp();
}

function touchStart(event: TouchEvent): void {
  touch(event);
  // A lift is told to where the finger went down, which may be off the page by then.
  for (const type of ['touchend', 'touchcancel'] as const) {
    event.target?.addEventListener(type, touch as EventListener, { once: true, passive: true });
  }
}

/** Call as early as possible: a finger already down when a menu appears must be known of. */
export function watchHands(): void {
  if (watching) return;
  watching = true;
  const options = { capture: true, passive: true };
  window.addEventListener('touchstart', touchStart, options);
  window.addEventListener('touchend', touch, options);
  window.addEventListener('touchcancel', touch, options);
  const pointer = (event: PointerEvent) => {
    // Fingers are counted above.
    if (event.pointerType === 'touch') return;
    if (event.type === 'pointerdown') buttons.add(event.pointerId);
    else buttons.delete(event.pointerId);
    stamp();
  };
  window.addEventListener('pointerdown', pointer, options);
  window.addEventListener('pointerup', pointer, options);
  window.addEventListener('pointercancel', pointer, options);
  const key = (event: KeyboardEvent) => {
    if (event.type === 'keydown') keys.add(event.code);
    // A Mac tells of no other key let go while Command was down.
    else if (event.key === 'Meta') keys.clear();
    else keys.delete(event.code);
    stamp();
  };
  window.addEventListener('keydown', key, true);
  window.addEventListener('keyup', key, true);
  // What is let go of while we are not looking is never heard of.
  const forget = () => {
    keys.clear();
    buttons.clear();
  };
  window.addEventListener('blur', forget);
  document.addEventListener('visibilitychange', () => {
    forget();
    fingers = 0;
  });
}

/** Calls `open` once the menu shown now may take presses. Returns the undo. */
export function whenQuiet(open: () => void): () => void {
  watchHands();
  const shownAt = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  const look = () => {
    const held = fingers > 0 || buttons.size > 0 || keys.size > 0;
    const wait = shutFor(performance.now(), shownAt, held, lastAt);
    if (wait > 0) timer = setTimeout(look, wait);
    else open();
  };
  timer = setTimeout(look, SHOWN_MS);
  return () => clearTimeout(timer);
}
