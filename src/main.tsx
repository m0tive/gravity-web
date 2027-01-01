import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router';
import { installLog } from './log/page.ts';
import { trackHistory } from './pages/history.ts';
import { watchHands } from './pages/quiet.ts';
import { installPixelFont } from './pages/pixelFont.ts';
import { routes } from './routes.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

installPixelFont();

const router = createHashRouter(routes);
trackHistory(router);
watchHands();

createRoot(root, installLog(router)).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
