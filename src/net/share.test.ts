import { describe, expect, it, vi } from 'vitest';
import { copyLink, shareLink } from './share.ts';

const url = 'https://example.org/#/join/K7TQM';
const named = (name: string) => Object.assign(new Error(name), { name });

describe('sharing a link', () => {
  it('uses the share sheet, and treats closing it as fine', async () => {
    const copy = vi.fn(() => Promise.resolve());
    expect(await shareLink(url, { share: () => Promise.resolve(), copy })).toBe('shared');
    const share = () => Promise.reject(named('AbortError'));
    expect(await shareLink(url, { share, copy })).toBe('cancelled');
    expect(copy).not.toHaveBeenCalled();
  });

  it('copies when there is no sheet or it fails', async () => {
    const copy = vi.fn(() => Promise.resolve());
    expect(await shareLink(url, { copy })).toBe('copied');
    const share = () => Promise.reject(named('NotAllowedError'));
    expect(await shareLink(url, { share, copy })).toBe('copied');
    expect(copy).toHaveBeenLastCalledWith(url);
  });

  it('says when the clipboard refuses', async () => {
    const copy = () => Promise.reject(named('NotAllowedError'));
    expect(await shareLink(url, { copy })).toBe('refused');
    expect(await copyLink(url, {})).toBe('refused');
  });
});
