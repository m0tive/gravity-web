import { Navigate, type RouteObject } from 'react-router';
import { LEVELS } from './game/levels/index.ts';
import GamePage from './pages/GamePage.tsx';
import Home from './pages/Home.tsx';

const first = LEVELS.find((level) => level.mode === 'solo');

/** App routes. Served with a hash router, so GitHub Pages only ever sees index.html. */
export const routes: RouteObject[] = [
  { path: '/', element: <Home /> },
  { path: '/play/:levelId', element: <GamePage /> },
  // Where the first prototype lived.
  { path: '/game', element: <Navigate to={first ? `/play/${first.id}` : '/'} replace /> },
  { path: '*', element: <Navigate to="/" replace /> },
];
