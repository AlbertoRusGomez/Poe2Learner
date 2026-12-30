import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { OverlayBadgeWindow } from './components/price-overlay/OverlayBadgeWindow';
import { CheatsheetOverlayWindow } from './components/tools/CheatsheetOverlayWindow';
import './index.css';

const hash = window.location.hash;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {hash === '#/overlay' ? (
      <OverlayBadgeWindow />
    ) : hash === '#/cheatsheet' ? (
      <CheatsheetOverlayWindow />
    ) : (
      <App />
    )}
  </StrictMode>
);
