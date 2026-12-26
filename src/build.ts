export const REPO = 'm0tive/gravity-web';

/** Injected by vite.config.ts. */
export const BUILD = { commit: __COMMIT__, builtAt: __BUILD_TIME__ };

/** "just now", "12 min ago", "3 h ago", "2 days ago". */
export function ageText(builtAt: Date, now: Date): string {
  const min = Math.floor((now.getTime() - builtAt.getTime()) / 60000);
  if (!Number.isFinite(min) || min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/** GitHub link for a commit, or null for local dev builds. */
export function commitUrl(commit: string): string | null {
  return /^[0-9a-f]{7,40}$/.test(commit) ? `https://github.com/${REPO}/commit/${commit}` : null;
}

/** "15 Dec, 00:41 (12 min ago)" in the viewer's locale and time zone. */
export function builtText(builtAtIso: string, now: Date = new Date()): string {
  const d = new Date(builtAtIso);
  if (Number.isNaN(d.getTime())) return builtAtIso;
  const when = d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${when} (${ageText(d, now)})`;
}
