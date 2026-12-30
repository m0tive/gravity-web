/** What builds up in a page: how many of each thing are live, and were made since it loaded. */
const live = new Map<string, number>();
const made = new Map<string, number>();

/** Count one more. Call the result when it is disposed of; calling it again does nothing. */
export function count(name: string): () => void {
  live.set(name, (live.get(name) ?? 0) + 1);
  made.set(name, (made.get(name) ?? 0) + 1);
  let gone = false;
  return () => {
    if (gone) return;
    gone = true;
    live.set(name, live.get(name)! - 1);
  };
}

/** `rooms: '1/4'` is one live of four made. */
export const counts = (): Record<string, string> =>
  Object.fromEntries([...made].map(([name, of]) => [name, `${live.get(name)}/${of}`]));

/** For the log at a moment worth weighing: heap, what is live, and the canvases on the page. */
export function usage() {
  // Chrome only.
  const memory = (globalThis.performance as { memory?: { usedJSHeapSize: number } } | undefined)
    ?.memory;
  const canvases = globalThis.document?.querySelectorAll('canvas');
  return {
    ...(memory && { heapMB: Math.round(memory.usedJSHeapSize / 1e5) / 10 }),
    live: counts(),
    ...(canvases?.length && {
      canvas: [...canvases].map((c) => `${c.width}x${c.height}`).join(' '),
    }),
  };
}
