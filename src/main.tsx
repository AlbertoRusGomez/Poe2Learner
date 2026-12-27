import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { OverlayBadgeWindow } from './components/price-overlay/OverlayBadgeWindow';
import './index.css';

const isOverlayRoute = window.location.hash === '#/overlay';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isOverlayRoute ? <OverlayBadgeWindow /> : <App />}</StrictMode>
);
