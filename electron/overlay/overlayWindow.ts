import { app, BrowserWindow, screen } from 'electron';
import path from 'path';
import type {
  OverlayPositionMode,
  OverlayStatePayload,
  ParsedPoE2Item,
} from '../../src/types/priceOverlay';

const OVERLAY_WIDTH = 340;
const OVERLAY_HEIGHT = 92;

let overlayWindow: BrowserWindow | null = null;
let lastPayload: OverlayStatePayload | null = null;

function resolveOverlayUrl(): { isDev: boolean; url: string } {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    return { isDev: true, url: `${devServerUrl.replace(/\/$/, '')}/#/overlay` };
  }
  return {
    isDev: false,
    url: path.join(app.getAppPath(), 'dist', 'index.html'),
  };
}

export function getOverlayWindow(): BrowserWindow | null {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    return overlayWindow;
  }
  return null;
}

export function ensureOverlayWindow(autoShow = true): BrowserWindow {
  const existing = getOverlayWindow();
  if (existing) {
    existing.setAlwaysOnTop(true, 'screen-saver');
    if (autoShow) {
      existing.showInactive();
      existing.moveTop();
    }
    return existing;
  }

  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y } = clampOverlayPosition(
    cursor.x - OVERLAY_WIDTH / 2,
    cursor.y + 36,
    display.workArea
  );

  overlayWindow = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Allow clicks to pass straight through to Path of Exile 2
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  if (typeof overlayWindow.setVisibleOnAllWorkspaces === 'function') {
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  const target = resolveOverlayUrl();
  if (target.isDev) {
    console.log(`[PriceOverlay] Loading overlay URL: ${target.url}`);
    let triedFallback = false;
    overlayWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
      console.error(`[PriceOverlay] did-fail-load (${code}) ${desc} -> ${url}`);
      if (!triedFallback && overlayWindow && !overlayWindow.isDestroyed()) {
        triedFallback = true;
        const altUrl = url.includes('127.0.0.1')
          ? url.replace('127.0.0.1', 'localhost')
          : url.replace('localhost', '127.0.0.1');
        if (altUrl !== url) {
          void overlayWindow.loadURL(altUrl);
        }
      }
    });
    overlayWindow.loadURL(target.url).catch((err) => {
      console.error('[PriceOverlay] loadURL rejected:', err);
    });
  } else {
    console.log(`[PriceOverlay] Loading overlay file: ${target.url}`);
    void overlayWindow.loadFile(target.url, { hash: '/overlay' });
  }

  const syncPayload = () => {
    if (overlayWindow && !overlayWindow.isDestroyed() && lastPayload) {
      overlayWindow.webContents.send('overlay:update', lastPayload);
    }
  };

  overlayWindow.once('ready-to-show', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
      if (autoShow) {
        overlayWindow.showInactive();
        overlayWindow.moveTop();
      }
      syncPayload();
    }
  });

  overlayWindow.webContents.on('did-finish-load', syncPayload);

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });

  return overlayWindow;
}

function clampOverlayPosition(
  rawX: number,
  rawY: number,
  area: { x: number; y: number; width: number; height: number }
): { x: number; y: number } {
  const x = Math.round(
    Math.max(area.x + 8, Math.min(area.x + area.width - OVERLAY_WIDTH - 8, rawX))
  );
  const y = Math.round(
    Math.max(area.y + 8, Math.min(area.y + area.height - OVERLAY_HEIGHT - 8, rawY))
  );
  return { x, y };
}

export function positionOverlayNearCursor(
  offsetY = 0,
  options?: {
    item?: ParsedPoE2Item | null;
    mode?: OverlayPositionMode;
    offsetX?: number;
  }
): { x: number; y: number } {
  const win = ensureOverlayWindow(true);
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const area = display.workArea;
  const scale = Math.max(0.75, Math.min(2.0, display.size.height / 1080));
  const offsetX = options?.offsetX ?? 0;

  // Always anchor in PoE2's top-right corner (just left of the close X button)
  const rawX = area.x + area.width - OVERLAY_WIDTH - Math.round(52 * scale) + offsetX;
  const rawY = area.y + Math.round(8 * scale) + offsetY;

  const pos = clampOverlayPosition(rawX, rawY, area);
  win.setPosition(pos.x, pos.y, false);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.showInactive();
  win.moveTop();
  return pos;
}

/**
 * Positions the compact price pill deterministically in the upper-right corner
 * of PoE2's tooltip (top-left of Inventory panel for equipped gear; above slot for inventory).
 */
export async function detectAndPositionOverlayForItem(params: {
  item: ParsedPoE2Item;
  mode: OverlayPositionMode;
  offsetX: number;
  offsetY: number;
  shouldStillShow?: () => boolean;
}): Promise<null> {
  if (params.shouldStillShow && !params.shouldStillShow()) {
    hideOverlayWindow();
    return null;
  }

  positionOverlayNearCursor(params.offsetY, {
    item: params.item,
    mode: params.mode,
    offsetX: params.offsetX,
  });
  return null;
}

export function broadcastOverlayState(payload: OverlayStatePayload): void {
  lastPayload = payload;
  const win = getOverlayWindow();
  if (win && !win.webContents.isLoading()) {
    win.webContents.send('overlay:update', payload);
  }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && w !== win) {
      w.webContents.send('overlay:update', payload);
    }
  }
}

export function hideOverlayWindow(): void {
  const win = getOverlayWindow();
  if (win) {
    win.hide();
  }
}

export function destroyOverlayWindow(): void {
  const win = getOverlayWindow();
  if (win) {
    win.destroy();
    overlayWindow = null;
  }
}
