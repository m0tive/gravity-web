import type { Mode } from '../types.ts';
import { classifyKey, KeyState } from './keys.ts';
import type { FocusKind } from './keys.ts';
import type { InputSource } from './source.ts';

function focusKind(target: EventTarget | null): FocusKind {
  if (!(target instanceof HTMLElement)) return 'none';
  if (target.isContentEditable || target.closest('input, textarea, select')) return 'field';
  if (target.closest('button, a[href], summary, [role="button"]')) return 'control';
  return 'none';
}

export function createKeyboard(mode: Mode, onPause: () => void): InputSource {
  const keys = new KeyState();

  const onKeyDown = (e: KeyboardEvent) => {
    const action = classifyKey(mode, {
      code: e.code,
      modified: e.ctrlKey || e.metaKey || e.altKey,
      repeat: e.repeat,
      focus: focusKind(e.target),
    });
    if (action.preventDefault) e.preventDefault();
    // A repeat is not a new press: it must not revive a key cleared by blur or latch a tap.
    if (action.hold && !e.repeat) keys.down(e.code);
    if (action.pause) {
      keys.clearTaps();
      onPause();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    // macOS swallows the keyup of keys released while Command is down.
    if (e.key === 'Meta') keys.clear();
    else keys.up(e.code);
  };
  const release = () => keys.clear();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);

  return {
    read: (player) => keys.read(mode, player),
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
      keys.clear();
    },
  };
}
