export type ButtonName = 'fire' | 'bomb';

/** A square button: its centre and half its side. */
export interface Square {
  name: ButtonName;
  x: number;
  y: number;
  r: number;
}

/** A thumb is blunt: it may land this far outside a button and still press it. */
export const BUTTON_SLOP = 14;

/** The button under (x, y): the one whose edge is nearest, within the slop. */
export function hitButton(x: number, y: number, squares: readonly Square[]): ButtonName | null {
  let best: ButtonName | null = null;
  let bestGap: number = BUTTON_SLOP;
  for (const c of squares) {
    const gap = Math.hypot(
      Math.max(0, Math.abs(x - c.x) - c.r),
      Math.max(0, Math.abs(y - c.y) - c.r),
    );
    if (gap <= bestGap) {
      best = c.name;
      bestGap = gap;
    }
  }
  return best;
}

/** Which button each finger is on, with the same tap latch as the keyboard. */
export class ButtonState<T extends string = ButtonName> {
  private readonly fingers = new Map<number, T | null>();
  private readonly tapped = new Set<T>();

  /** A finger landed or moved. */
  set(id: number, button: T | null): void {
    const before = this.fingers.get(id) ?? null;
    if (button && button !== before && !this.isDown(button)) this.tapped.add(button);
    this.fingers.set(id, button);
  }

  has(id: number): boolean {
    return this.fingers.has(id);
  }

  lift(id: number): void {
    this.fingers.delete(id);
  }

  isDown(button: T): boolean {
    for (const b of this.fingers.values()) if (b === button) return true;
    return false;
  }

  /** Held now, or tapped since the last take. */
  take(button: T): boolean {
    const tapped = this.tapped.delete(button);
    return this.isDown(button) || tapped;
  }

  ids(): number[] {
    return [...this.fingers.keys()];
  }

  clear(): void {
    this.fingers.clear();
    this.tapped.clear();
  }
}
