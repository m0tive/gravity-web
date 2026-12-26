import { useEffect, useState } from 'react';
import { prefersTouch } from '../game/input/index.ts';

/** True on a touch device, or once the screen has been touched. */
export function useTouchInUse(): boolean {
  const [touch, setTouch] = useState(prefersTouch);
  useEffect(() => {
    const onTouch = () => setTouch(true);
    window.addEventListener('touchstart', onTouch, { once: true, passive: true });
    return () => window.removeEventListener('touchstart', onTouch);
  }, []);
  return touch;
}
