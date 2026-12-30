/** Handing the join link on: the phone's share sheet where there is one, else the clipboard. */

/** 'refused': neither worked, so show the link selected for the player to copy. */
export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'refused';

export interface ShareDeps {
  share?: (data: { title: string; url: string }) => Promise<void>;
  copy?: (text: string) => Promise<void>;
}

function browserDeps(): ShareDeps {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  return {
    share: nav && 'share' in nav ? (data) => nav.share(data) : undefined,
    copy: nav?.clipboard ? (text) => nav.clipboard.writeText(text) : undefined,
  };
}

export async function copyLink(url: string, deps = browserDeps()): Promise<'copied' | 'refused'> {
  if (!deps.copy) return 'refused';
  try {
    await deps.copy(url);
    return 'copied';
  } catch {
    return 'refused';
  }
}

export async function shareLink(url: string, deps = browserDeps()): Promise<ShareResult> {
  if (deps.share) {
    try {
      await deps.share({ title: 'Join my game', url });
      return 'shared';
    } catch (error) {
      // Closing the sheet is not a fault.
      if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
    }
  }
  return copyLink(url, deps);
}
