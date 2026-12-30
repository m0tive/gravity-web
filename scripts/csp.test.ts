import { build } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POLICY } from './csp.ts';

async function builtPage(): Promise<string> {
  const result = await build({ logLevel: 'silent', build: { write: false } });
  const outputs = [result].flat().flatMap((r) => ('output' in r ? r.output : []));
  const page = outputs.find((file) => file.fileName === 'index.html');
  if (page?.type !== 'asset') throw new Error('the build made no index.html');
  return String(page.source);
}

describe('the built page', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('holds the policy, ahead of anything that loads', async () => {
    const page = await builtPage();
    const policy = page.indexOf(`content="${POLICY}"`);
    expect(policy).toBeGreaterThan(-1);
    expect(policy).toBeLessThan(page.search(/<(script|link)\b/));
  }, 60_000);

  it('can be built without it', async () => {
    vi.stubEnv('CSP', 'off');
    expect(await builtPage()).not.toContain('Content-Security-Policy');
  }, 60_000);
});
