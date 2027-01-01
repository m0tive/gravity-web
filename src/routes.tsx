import { Navigate, type RouteObject } from 'react-router';
import Crash from './pages/Crash.tsx';
import GamePage from './pages/GamePage.tsx';
import Home from './pages/Home.tsx';
import Maps from './pages/Maps.tsx';

type Online = typeof import('./pages/online/index.ts');

/** A route of the online pages, which are fetched when first opened. */
const online = (path: string, page: keyof Online): RouteObject => ({
  path,
  lazy: async () => ({ Component: (await import('./pages/online/index.ts'))[page] }),
  hydrateFallbackElement: <main className="screen" />,
});

/** A page that throws says so, and offers the log. */
function pages(list: RouteObject[]): RouteObject[] {
  return list.map((route) => ({ ...route, errorElement: <Crash /> }));
}

/** App routes. Served with a hash router, so GitHub Pages only ever sees index.html. */
export const routes: RouteObject[] = pages([
  { path: '/', element: <Home /> },
  { path: '/maps', element: <Maps /> },
  { path: '/play/:levelId', element: <GamePage /> },
  // There is no page of its own for playing together: the title screen has the ways in.
  { path: '/online', element: <Navigate to="/" replace /> },
  online('/online/host/:players', 'HostPage'),
  online('/online/host/:players/map', 'MapPage'),
  online('/online/match', 'MatchPage'),
  online('/join', 'CodeEntry'),
  online('/join/:code', 'JoinPage'),
  online('/check', 'CheckPage'),
  // Where the first prototype lived.
  // The connection test: thrown away with `net/netlab/`.
  {
    path: '/netlab/:code?',
    lazy: async () => ({
      Component: (await import('./pages/online/netlab/LabPage.tsx')).default,
    }),
  },
  { path: '/game', element: <Navigate to="/maps" replace /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);
