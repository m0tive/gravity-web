import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router';
import { installLog } from './log/page.ts';
import { DEBUG } from './pages/debug.ts';
import { installPixelFont } from './pages/pixelFont.ts';
import { routes } from './routes.tsx';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

installPixelFont();

// A console on the phone, only when asked for.
if (DEBUG) void import('eruda').then((eruda) => eruda.default.init());

const router = createHashRouter(routes);

createRoot(root, installLog(router)).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
