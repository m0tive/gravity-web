import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router';
import { installLog } from './log/page.ts';
import { DEBUG } from './pages/debug.ts';
import { trackHistory } from './pages/history.ts';
import { watchHands } from './pages/quiet.ts';
import { installPixelFont } from './pages/pixelFont.ts';
import { routes } from './routes.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

installPixelFont();

// A console on the phone, only when asked for. It needs inline styles and `eval`, which the built
// page's Content-Security-Policy refuses (scripts/csp.ts), so it comes up only where there is none.
if (DEBUG && !document.querySelector('meta[http-equiv="Content-Security-Policy"]')) {
  void import('eruda').then((eruda) => eruda.default.init());
}

const router = createHashRouter(routes);
trackHistory(router);
watchHands();

createRoot(root, installLog(router)).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
