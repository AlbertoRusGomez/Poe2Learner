import { app, BrowserWindow, screen } from 'electron';
import path from 'path';

const WIDTH = 370;
const HEIGHT = 430;

let cheatsheetWindow: BrowserWindow | null = null;

function resolveUrl(): { isDev: boolean; url: string } {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    return { isDev: true, url: `${devServerUrl.replace(/\/$/, '')}/#/cheatsheet` };
  }
  return {
    isDev: false,
    url: path.join(app.getAppPath(), 'dist', 'index.html'),
  };
}

export function getCheatsheetWindow(): BrowserWindow | null {
  if (cheatsheetWindow && !cheatsheetWindow.isDestroyed()) {
    return cheatsheetWindow;
  }
  return null;
}

export function ensureCheatsheetWindow(): BrowserWindow {
  const existing = getCheatsheetWindow();
  if (existing) return existing;

  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width } = display.workArea;

  cheatsheetWindow = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    x: x + width - WIDTH - 20,
    y: y + 115,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    focusable: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  cheatsheetWindow.setAlwaysOnTop(true, 'screen-saver');

  const target = resolveUrl();
  if (target.isDev) {
    void cheatsheetWindow.loadURL(target.url);
  } else {
    void cheatsheetWindow.loadFile(target.url, { hash: '/cheatsheet' });
  }

  cheatsheetWindow.on('closed', () => {
    cheatsheetWindow = null;
  });

  return cheatsheetWindow;
}

export function toggleCheatsheetWindow(): boolean {
  const win = ensureCheatsheetWindow();
  if (win.isVisible()) {
    win.hide();
    return false;
  }
  win.setAlwaysOnTop(true, 'screen-saver');
  win.show();
  win.focus();
  return true;
}

export function hideCheatsheetWindow(): void {
  const win = getCheatsheetWindow();
  if (win && win.isVisible()) win.hide();
}

export function destroyCheatsheetWindow(): void {
  const win = getCheatsheetWindow();
  if (win) {
    win.destroy();
    cheatsheetWindow = null;
  }
}
