import { describe, expect, it, vi } from 'vitest';
import { shareText, type ShareEnv } from './share.ts';

const no = (name = 'NotAllowedError') =>
  vi.fn(() => Promise.reject(Object.assign(new Error('refused'), { name })));
const yes = () => vi.fn<(data: unknown) => Promise<void>>(() => Promise.resolve());

function env(parts: Partial<ShareEnv['navigator']>, more: Omit<ShareEnv, 'navigator'> = {}) {
  return { navigator: parts, ...more };
}

describe('sharing the log', () => {
  it('shares a .txt file where the browser can', async () => {
    const share = yes();
    expect(await shareText('log', env({ share, canShare: () => true }))).toBe('shared');
    const [data] = share.mock.calls[0] as [ShareData];
    expect(data.files![0]!.name).toBe('gravity-web-log.txt');
    expect(data.files![0]!.type).toBe('text/plain');
  });

  it('shares the text where files cannot be shared, or are refused', async () => {
    const share = yes();
    expect(await shareText('log', env({ share, canShare: () => false }))).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Gravity Web log', text: 'log' });
    const picky = vi.fn((data: ShareData) =>
      data.files ? Promise.reject(new TypeError('no files')) : Promise.resolve(),
    );
    expect(await shareText('log', env({ share: picky, canShare: () => true }))).toBe('shared');
    expect(picky).toHaveBeenCalledTimes(2);
  });

  it('takes a closed share sheet as an answer', async () => {
    const share = no('AbortError');
    const writeText = yes();
    const how = await shareText(
      'log',
      env({ share, canShare: () => true, clipboard: { writeText } }),
    );
    expect(how).toBe('cancelled');
    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies when sharing is refused', async () => {
    const writeText = yes();
    expect(await shareText('log', env({ share: no(), clipboard: { writeText } }))).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('log');
  });

  it('copies the old way when the clipboard is refused', async () => {
    const copy = vi.fn(() => true);
    const how = await shareText('log', env({ clipboard: { writeText: no() } }, { copy }));
    expect(how).toBe('copied');
  });

  it('saves a file when nothing can be copied', async () => {
    const download = vi.fn();
    const how = await shareText(
      'log',
      env({ share: no(), clipboard: { writeText: no() } }, { copy: () => false, download }),
    );
    expect(how).toBe('saved');
    expect(download).toHaveBeenCalledWith('gravity-web-log.txt', 'log');
  });

  it('shows the text when everything is refused', async () => {
    const refuse = () => {
      throw new Error('refused');
    };
    const how = await shareText(
      'log',
      env(
        { share: no(), canShare: refuse, clipboard: { writeText: no() } },
        { copy: refuse, download: refuse },
      ),
    );
    expect(how).toBe('show');
    expect(await shareText('log', env({}))).toBe('show');
  });
});
