/** Voice cap and per-key rate limit. Pure: the caller supplies the time. */

export const MAX_VOICES = 24;

export interface Request {
  /** Rate limiting is per key. */
  key: string;
  minInterval: number;
  priority: number;
  /** Seconds the voice will sound. */
  duration: number;
}

export interface Admission {
  id: number;
  /** A voice to cut to make room, or null. */
  evict: number | null;
}

export interface Gate {
  /** Null if the voice should not be played. */
  admit(request: Request, now: number): Admission | null;
  reset(): void;
}

export function createGate(max: number = MAX_VOICES): Gate {
  let nextId = 0;
  let active: { id: number; end: number; priority: number }[] = [];
  const last = new Map<string, number>();

  return {
    admit(request, now) {
      const previous = last.get(request.key);
      if (previous !== undefined && now - previous < request.minInterval) return null;
      active = active.filter((v) => v.end > now);

      let evict: number | null = null;
      if (active.length >= max) {
        // The oldest of the least important ones; never one more important than the newcomer.
        let victim = 0;
        active.forEach((v, i) => {
          if (v.priority < active[victim]!.priority) victim = i;
        });
        const found = active[victim];
        if (!found || found.priority > request.priority) return null;
        evict = found.id;
        active.splice(victim, 1);
      }

      const id = nextId++;
      active.push({ id, end: now + request.duration, priority: request.priority });
      last.set(request.key, now);
      return { id, evict };
    },
    reset() {
      active = [];
      last.clear();
    },
  };
}
