import { app, BrowserWindow, Menu, session, shell } from 'electron';
import path from 'path';
import { closeDatabase, getDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import { registerAiIpcHandlers } from './ipc/ai.ipc';
import { registerAnalysisIpcHandlers } from './ipc/analysis.ipc';
import { registerBuildIpcHandlers } from './ipc/build.ipc';
import { registerCraftingIpcHandlers } from './ipc/crafting.ipc';
import { registerDbIpcHandlers } from './ipc/db.ipc';
import { registerPob2IpcHandlers } from './ipc/pob2.ipc';
import { cleanupPriceOverlay, registerPriceIpcHandlers } from './ipc/price.ipc';
import { cleanupTools, registerToolsIpcHandlers } from './ipc/tools.ipc';

let mainWindow: BrowserWindow | null = null;
const isSmokeTest = process.argv.includes('--smoke-test');

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    show: !isSmokeTest,
    autoHideMenuBar: true,
    backgroundColor: '#0c0d10',
    title: 'PoE2 Build Optimizer & Crafting Guide',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isSmokeTest) {
    mainWindow.webContents.on('did-finish-load', () => {
      const db = getDatabase();
      const builds = (db.prepare('SELECT COUNT(*) as c FROM builds').get() as { c: number }).c;
      const bases = (db.prepare('SELECT COUNT(*) as c FROM base_items').get() as { c: number }).c;
      const affixes = (db.prepare('SELECT COUNT(*) as c FROM affixes').get() as { c: number }).c;
      console.log(`SMOKE_OK builds=${builds} base_items=${bases} affixes=${affixes}`);
      app.quit();
    });
    mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
      console.error(`SMOKE_FAIL code=${code} desc=${desc}`);
      app.exit(1);
    });
  }

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    console.log(`[Main] Loading dev server: ${devServerUrl}`);
    let triedFallback = false;
    mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
      console.error(`[Main] did-fail-load (${code}) ${desc} -> ${url}`);
      if (!triedFallback && mainWindow && !mainWindow.isDestroyed()) {
        triedFallback = true;
        const altUrl = url.includes('127.0.0.1')
          ? url.replace('127.0.0.1', 'localhost')
          : url.replace('localhost', '127.0.0.1');
        if (altUrl !== url) {
          console.log(`[Main] Retrying dev server via: ${altUrl}`);
          void mainWindow.loadURL(altUrl);
        }
      }
    });
    mainWindow.loadURL(devServerUrl).catch((err) => {
      console.error('[Main] loadURL rejected:', err);
    });
  } else {
    const indexPath = path.join(app.getAppPath(), 'dist', 'index.html');
    console.log(`[Main] Loading built file: ${indexPath}`);
    mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
      console.error(`[Main] did-fail-load (${code}) ${desc} -> ${url}`);
    });
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      console.error('[Main] render-process-gone:', details.reason, details.exitCode);
    });
    void mainWindow.loadFile(indexPath);
  }

  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 3) {
      console.error(`[Renderer] ${message} (${sourceId}:${line})`);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // Allow microphone access inside the renderer when the user clicks the AI chat voice button
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    if (permission === 'media') {
      const mediaTypes = 'mediaTypes' in details ? details.mediaTypes ?? [] : [];
      const audioOnly = mediaTypes.length === 0 || mediaTypes.every((t) => t === 'audio');
      callback(audioOnly);
      return;
    }
    callback(false);
  });
  getDatabase();
  seedDatabase();

  registerBuildIpcHandlers();
  registerAnalysisIpcHandlers();
  registerAiIpcHandlers();
  registerCraftingIpcHandlers();
  registerDbIpcHandlers();
  registerPob2IpcHandlers();
  registerPriceIpcHandlers();
  registerToolsIpcHandlers();

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  cleanupTools();
  cleanupPriceOverlay();
  closeDatabase();
});
