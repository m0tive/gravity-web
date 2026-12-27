import { renderToStaticMarkup } from 'react-dom/server';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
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

describe('the menus', () => {
  it('has the ways to play on the title screen, then the options', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    const html = await page('/');
    const order = [
      'Single player',
      'Host game',
      'Join game',
      'Sound',
      'GitHub',
      '<span aria-live="polite">Share log',
    ];
    const places = order.map((words) => html.indexOf(words.startsWith('<') ? words : `>${words}`));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(html).toContain('href="/online/host/2"');
    expect(html).toContain('href="/join"');
    expect(html).not.toContain('2 against 2');
    vi.unstubAllGlobals();
  });

  it('lists only solo maps under single player', async () => {
    const html = await page('/maps');
    expect(html).not.toContain('Play together');
    expect(html).not.toContain('Dust Up');
  });

  it('has no page between the title and the game: the old address goes home', () => {
    const old = routes.find((route) => route.path === '/online');
    expect(old?.element).toMatchObject({ props: { to: '/', replace: true } });
  });
});

describe('online routes', () => {
  it('links to the check of this phone from the code page', async () => {
    expect(await page('/join')).toContain('Check this phone');
    expect(await page('/check')).toContain('Playing the test matches');
  });

  it('connects nothing when opened by address: it asks first', async () => {
    for (const [path, button] of [
      ['/online/host/2', 'Host game'],
      ['/join/k7tqm', 'Join'],
    ] as const) {
      const html = await page(path);
      expect(html).toContain(NOTE);
      expect(html).toContain(`>${button}</button>`);
    }
    expect(await page('/join/k7tqm')).toContain('K7TQM');
    expect(await page('/join')).toContain(NOTE);
  });

  it('asks for the code, and again for one that cannot be', async () => {
    expect(await page('/join')).toContain('aria-label="Game code"');
    expect(await page('/join/nope')).toContain('A code is 5 letters and numbers');
  });
});
