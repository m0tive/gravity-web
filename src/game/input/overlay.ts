/** What both touch schemes share: the overlay element and the pointer rules. */

export function el(parent: HTMLElement, className: string, text?: string): HTMLDivElement {
  const div = document.createElement('div');
  div.className = className;
  if (text) div.textContent = text;
  parent.appendChild(div);
  return div;
}

export interface Overlay {
  root: HTMLDivElement;
  /** Inset from the screen edges by the safe area; takes no pointers itself. */
  safe: HTMLDivElement;
  dispose: () => void;
}

export interface PointerHandlers {
  /** Return false to ignore this pointer. */
  down(e: PointerEvent): boolean;
  /** Only for pointers that `down` accepted. */
  move(e: PointerEvent): void;
  lift(id: number): void;
}

/**
 * Builds the overlay in `host` and follows each accepted pointer until it is released, cancelled
 * or loses capture, or the window loses focus.
 */
export function createOverlay(host: HTMLElement, handlers: PointerHandlers): Overlay {
  const movedHost = getComputedStyle(host).position === 'static';
  if (movedHost) host.style.position = 'relative';

  const root = el(host, 'gw-touch');
  const safe = el(root, 'gw-touch__safe');
  /** Pointer id to the element that captured it. */
  const captured = new Map<number, HTMLElement>();

  const lift = (e: PointerEvent) => {
    if (captured.delete(e.pointerId)) handlers.lift(e.pointerId);
  };

  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (!handlers.down(e)) return;
    const target = e.target as HTMLElement;
    captured.set(e.pointerId, target);
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; its release event follows.
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (captured.has(e.pointerId)) handlers.move(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    root.addEventListener(type, lift);
  }
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  const releaseAll = () => {
    const held = [...captured];
    captured.clear();
    for (const [id, target] of held) {
      handlers.lift(id);
      if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
    }
  };
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);

  return {
    root,
    safe,
    dispose() {
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', releaseAll);
      releaseAll();
      root.remove();
      if (movedHost) host.style.position = '';
    },
  };
}
