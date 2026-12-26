import { Navigate, type RouteObject } from 'react-router';
import GamePage from './pages/GamePage.tsx';
import Home from './pages/Home.tsx';
import Maps from './pages/Maps.tsx';

/** App routes. Served with a hash router, so GitHub Pages only ever sees index.html. */
export const routes: RouteObject[] = [
  { path: '/', element: <Home /> },
  { path: '/maps', element: <Maps /> },
  { path: '/play/:levelId', element: <GamePage /> },
  // Where the first prototype lived.
  { path: '/game', element: <Navigate to="/maps" replace /> },
  { path: '*', element: <Navigate to="/" replace /> },
];
