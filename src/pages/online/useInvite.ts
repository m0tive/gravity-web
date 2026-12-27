import { useState } from 'react';
import { joinLink } from '../../net/code.ts';
import { copyLink, shareLink, type ShareResult } from '../../net/share.ts';

/** Handing the link on: what to say after, and whether to show it for copying by hand. */
export function useInvite(code: string) {
  const link = joinLink(window.location.href, code);
  const [result, setResult] = useState<ShareResult | null>(null);
  return {
    link,
    copied: result === 'copied',
    refused: result === 'refused',
    share: () => void shareLink(link).then(setResult),
    copy: () => void copyLink(link).then(setResult),
  };
}
