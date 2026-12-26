import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import { getFullscreen } from '../storage.ts';
import { choose, offer, subscribe } from './fullscreen.ts';
import HomeScreenNote from './HomeScreenNote.tsx';
import type { Action } from './Overlay.tsx';

interface FullscreenMenu {
  /** The menu line, where there is one. */
  action: Action | null;
  /** The iPhone note, while it is open. */
  note: ReactNode;
}

export function useFullscreen(): FullscreenMenu {
  const kind = useSyncExternalStore(subscribe, offer);
  const chosen = useSyncExternalStore(subscribe, getFullscreen);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  let action: Action | null = null;
  if (kind === 'switch') {
    action = { label: `Full screen: ${chosen ? 'on' : 'off'}`, run: () => choose(!chosen) };
  } else if (kind === 'home-screen') {
    action = { label: 'Full screen', run: () => setOpen(true) };
  }
  return { action, note: open ? <HomeScreenNote onBack={close} /> : null };
}
