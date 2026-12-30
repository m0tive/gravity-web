/**
 * Hands the log to the player, by the best way this page is allowed. A sandboxed frame may refuse
 * any of them, so each failure falls to the next, down to showing the text to be copied by hand.
 */
export type Shared = 'shared' | 'cancelled' | 'copied' | 'saved' | 'show';

export interface ShareEnv {
  navigator: {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
    clipboard?: { writeText(text: string): Promise<void> };
  };
  /** The old way to copy, which some frames still allow. */
  copy?: (text: string) => boolean;
  /** Save as a file. Absent where the browser could refuse it without saying so. */
  download?: (name: string, text: string) => void;
}

export const FILE_NAME = 'gravity-web-log.txt';

/** The share sheet was opened and closed again, or is open already: the player's own doing. */
const cancelled = (error: unknown) => {
  const name = (error as { name?: string } | null)?.name;
  return name === 'AbortError' || name === 'InvalidStateError';
};

export async function shareText(text: string, env: ShareEnv): Promise<Shared> {
  const { navigator, copy, download } = env;
  if (navigator.share) {
    const file = () => new File([text], FILE_NAME, { type: 'text/plain' });
    const ways: (() => ShareData | null)[] = [
      () => {
        const data = { files: [file()] };
        return navigator.canShare?.(data) ? data : null;
      },
      () => ({ title: 'Gravity Web log', text }),
    ];
    for (const way of ways) {
      try {
        const data = way();
        if (!data) continue;
        await navigator.share(data);
        return 'shared';
      } catch (error) {
        if (cancelled(error)) return 'cancelled';
      }
    }
  }
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // Refused.
  }
  try {
    if (copy?.(text)) return 'copied';
  } catch {
    // Refused.
  }
  try {
    if (download) {
      download(FILE_NAME, text);
      return 'saved';
    }
  } catch {
    // Refused.
  }
  return 'show';
}

function copyByHand(text: string): boolean {
  const box = document.createElement('textarea');
  box.value = text;
  box.style.position = 'fixed';
  box.style.opacity = '0';
  document.body.append(box);
  const focused = document.activeElement as HTMLElement | null;
  box.select();
  // The one way left where the clipboard is refused to a frame.
  const done = document.execCommand('copy');
  box.remove();
  focused?.focus({ preventScroll: true });
  return done;
}

function save(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function browserShareEnv(): ShareEnv {
  let top = false;
  try {
    top = window.self === window.top;
  } catch {
    // In a frame that may not look up.
  }
  // A sandboxed frame, or Android's WebView, drops a download without a word: show the text there.
  const drops = !top || /; wv\)/.test(navigator.userAgent);
  return { navigator, copy: copyByHand, ...(!drops && { download: save }) };
}
