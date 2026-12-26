import { NO_INPUT } from '../types.ts';
import type { Mode, ShipInput } from '../types.ts';

export interface Binding {
  left: readonly string[];
  right: readonly string[];
  thrust: readonly string[];
  fire: readonly string[];
  bomb: readonly string[];
}

/** By `KeyboardEvent.code`, one binding per player. See DESIGN.md §5. */
export const BINDINGS: Record<Mode, readonly Binding[]> = {
  solo: [
    {
      left: ['KeyA', 'ArrowLeft'],
      right: ['KeyD', 'ArrowRight'],
      thrust: ['KeyW', 'ArrowUp'],
      fire: ['Space'],
      bomb: ['KeyS', 'ArrowDown', 'ShiftLeft', 'ShiftRight'],
    },
  ],
  duel: [
    {
      left: ['KeyA'],
      right: ['KeyD'],
      thrust: ['KeyW'],
      fire: ['Space', 'KeyF'],
      bomb: ['KeyS'],
    },
    {
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
      thrust: ['ArrowUp'],
      fire: ['Enter', 'NumpadEnter', 'Slash'],
      bomb: ['ArrowDown'],
    },
  ],
};

export const PAUSE_CODES: readonly string[] = ['Escape', 'KeyP'];

export function isBound(mode: Mode, code: string): boolean {
  return BINDINGS[mode].some((b) =>
    Object.values<readonly string[]>({ ...b }).some((codes) => codes.includes(code)),
  );
}

/** What has focus: something you type in, something Enter or Space presses, or neither. */
export type FocusKind = 'field' | 'control' | 'none';

export interface KeyPress {
  code: string;
  modified: boolean;
  repeat: boolean;
  focus: FocusKind;
}

export interface KeyAction {
  /** Count the key as held. */
  hold: boolean;
  preventDefault: boolean;
  pause: boolean;
}

const IGNORE: KeyAction = { hold: false, preventDefault: false, pause: false };

/** Decides what a keydown means, leaving browser shortcuts, forms and menu buttons alone. */
export function classifyKey(mode: Mode, key: KeyPress): KeyAction {
  const { code, modified, repeat, focus } = key;
  if (modified) return IGNORE;
  if (PAUSE_CODES.includes(code)) {
    const pause = !repeat && (focus !== 'field' || code === 'Escape');
    return { hold: false, preventDefault: pause, pause };
  }
  if (focus === 'field' || !isBound(mode, code)) return IGNORE;
  if (focus === 'control' && ['Space', 'Enter', 'NumpadEnter'].includes(code)) return IGNORE;
  return { hold: true, preventDefault: true, pause: false };
}

/** Held keys, plus a latch so that a tap shorter than a sim step is still read once. */
export class KeyState {
  private readonly held = new Set<string>();
  private readonly tapped = new Set<string>();

  down(code: string): void {
    if (!this.held.has(code)) this.tapped.add(code);
    this.held.add(code);
  }

  up(code: string): void {
    this.held.delete(code);
  }

  clearTaps(): void {
    this.tapped.clear();
  }

  clear(): void {
    this.held.clear();
    this.tapped.clear();
  }

  read(mode: Mode, player: number): ShipInput {
    const b = BINDINGS[mode][player];
    if (!b) return { ...NO_INPUT };
    const held = (codes: readonly string[]) => codes.some((c) => this.held.has(c));
    const heldOrTapped = (codes: readonly string[]) => {
      let on = held(codes);
      for (const c of codes) if (this.tapped.delete(c)) on = true;
      return on;
    };
    return {
      turn: Number(held(b.right)) - Number(held(b.left)),
      heading: null,
      thrust: held(b.thrust),
      fire: heldOrTapped(b.fire),
      bomb: heldOrTapped(b.bomb),
    };
  }
}
