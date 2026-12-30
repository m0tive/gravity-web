/** Keeps the screen on, where the browser can. Returns the way to let go. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let done = false;
  const take = () => {
    if (done || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
    navigator.wakeLock.request('screen').then(
      (taken) => {
        if (done) void taken.release().catch(() => {});
        else lock = taken;
      },
      () => {},
    );
  };
  // The browser drops the lock when the page is hidden.
  document.addEventListener('visibilitychange', take);
  take();
  return () => {
    done = true;
    document.removeEventListener('visibilitychange', take);
    void lock?.release().catch(() => {});
    lock = null;
  };
}
