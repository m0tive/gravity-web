import { renderToStaticMarkup } from 'react-dom/server';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from './routes.tsx';

/** The markup of a page as it first shows, with its route's code loaded. */
async function page(path: string): Promise<string> {
  const handler = createStaticHandler(routes);
  const context = await handler.query(new Request(`http://test${path}`));
  if (context instanceof Response) throw new Error(`redirected from ${path}`);
  const router = createStaticRouter(handler.dataRoutes, context);
  return renderToStaticMarkup(<StaticRouterProvider router={router} context={context} />);
}

const NOTE = 'see your internet address';

describe('online routes', () => {
  it('leads there from the maps', async () => {
    expect(await page('/maps')).toContain('Play together');
  });

  it('offers a game for two, and no teams yet', async () => {
    const html = await page('/online');
    expect(html).toContain('Start a game');
    expect(html).toContain('Join with a code');
    expect(html).toContain(NOTE);
    expect(html).not.toContain('2 against 2');
  });

  it('links to the check of this phone', async () => {
    expect(await page('/online')).toContain('Check this phone');
    expect(await page('/check')).toContain('Playing the test matches');
  });

  it('connects nothing when opened by address: it asks first', async () => {
    for (const [path, button] of [
      ['/online/host/2', 'Start'],
      ['/join/k7tqm', 'Join'],
    ] as const) {
      const html = await page(path);
      expect(html).toContain(NOTE);
      expect(html).toContain(`>${button}</button>`);
    }
    expect(await page('/join/k7tqm')).toContain('K7TQM');
  });

  it('asks for the code, and again for one that cannot be', async () => {
    expect(await page('/join')).toContain('aria-label="Game code"');
    expect(await page('/join/nope')).toContain('A code is 5 letters and numbers');
  });
});
