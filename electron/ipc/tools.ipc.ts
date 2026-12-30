import { BrowserWindow, dialog, globalShortcut, ipcMain } from 'electron';
import {
  destroyCheatsheetWindow,
  getCheatsheetWindow,
  hideCheatsheetWindow,
  toggleCheatsheetWindow,
} from '../overlay/cheatsheetWindow';
import { ClientLogWatcher, type SessionTrackerState } from '../tracker/clientLogWatcher';
import {
  applySafePoe2Settings,
  clearPoe2ShaderCache,
  inspectPerformanceEnvironment,
  restorePoe2ConfigBackup,
  type PerformanceEnvironment,
} from '../system/poe2Performance';
import type { IpcResult } from '../../src/types';

let watcher: ClientLogWatcher | null = null;
let currentShortcut = 'F6';
let shortcutRegistered = false;

function broadcastTracker(state: SessionTrackerState): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('tracker:update', state);
    }
  }
}

function registerCheatsheetShortcut(accelerator: string): boolean {
  try {
    if (shortcutRegistered && currentShortcut) {
      globalShortcut.unregister(currentShortcut);
      shortcutRegistered = false;
    }
    const ok = globalShortcut.register(accelerator, () => {
      toggleCheatsheetWindow();
    });
    if (ok) {
      currentShortcut = accelerator;
      shortcutRegistered = true;
    }
    return ok;
  } catch {
    return false;
  }
}

export function registerToolsIpcHandlers(): void {
  if (!watcher) {
    watcher = new ClientLogWatcher((state) => broadcastTracker(state));
  }

  registerCheatsheetShortcut(currentShortcut);

  ipcMain.handle('tracker:getState', (): IpcResult<SessionTrackerState> => {
    return { ok: true, data: watcher!.getState() };
  });

  ipcMain.handle('tracker:start', (): IpcResult<SessionTrackerState> => {
    return { ok: true, data: watcher!.start() };
  });

  ipcMain.handle('tracker:stop', (): IpcResult<SessionTrackerState> => {
    return { ok: true, data: watcher!.stop() };
  });

  ipcMain.handle('tracker:reset', (): IpcResult<SessionTrackerState> => {
    return { ok: true, data: watcher!.reset() };
  });

  ipcMain.handle('tracker:pickLogFile', async (): Promise<IpcResult<SessionTrackerState | null>> => {
    try {
      const res = await dialog.showOpenDialog({
        title: 'Selecciona Client.txt de Path of Exile 2',
        filters: [{ name: 'Log files', extensions: ['txt', 'log'] }],
        properties: ['openFile'],
      });
      if (res.canceled || res.filePaths.length === 0) {
        return { ok: true, data: null };
      }
      watcher!.setLogPath(res.filePaths[0]);
      return { ok: true, data: watcher!.getState() };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo abrir Client.txt',
      };
    }
  });

  ipcMain.handle(
    'cheatsheet:toggle',
    (): IpcResult<{ visible: boolean; shortcut: string; registered: boolean }> => {
      const visible = toggleCheatsheetWindow();
      return { ok: true, data: { visible, shortcut: currentShortcut, registered: shortcutRegistered } };
    }
  );

  ipcMain.handle('cheatsheet:hide', (): IpcResult<boolean> => {
    hideCheatsheetWindow();
    return { ok: true, data: true };
  });

  ipcMain.handle(
    'cheatsheet:getState',
    (): IpcResult<{ visible: boolean; shortcut: string; registered: boolean }> => {
      const win = getCheatsheetWindow();
      return {
        ok: true,
        data: {
          visible: Boolean(win?.isVisible()),
          shortcut: currentShortcut,
          registered: shortcutRegistered,
        },
      };
    }
  );

  ipcMain.handle(
    'cheatsheet:setShortcut',
    (_event, accelerator: string): IpcResult<{ shortcut: string; registered: boolean }> => {
      const cleaned = (accelerator || 'F6').trim();
      const ok = registerCheatsheetShortcut(cleaned);
      return {
        ok,
        data: { shortcut: currentShortcut, registered: shortcutRegistered },
        ...(ok ? {} : { error: `No se pudo registrar el atajo "${cleaned}".` }),
      };
    }
  );

  ipcMain.handle(
    'perf:detect',
    async (_event, customConfigPath?: string | null): Promise<IpcResult<PerformanceEnvironment>> => {
      try {
        const env = await inspectPerformanceEnvironment(customConfigPath);
        return { ok: true, data: env };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo detectar el hardware o la configuración.',
        };
      }
    }
  );

  ipcMain.handle('perf:pickConfig', async (): Promise<IpcResult<PerformanceEnvironment | null>> => {
    try {
      const res = await dialog.showOpenDialog({
        title: 'Selecciona poe2_production_Config.ini',
        filters: [{ name: 'Config INI', extensions: ['ini'] }],
        properties: ['openFile'],
      });
      if (res.canceled || res.filePaths.length === 0) {
        return { ok: true, data: null };
      }
      const env = await inspectPerformanceEnvironment(res.filePaths[0]);
      return { ok: true, data: env };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo abrir poe2_production_Config.ini',
      };
    }
  });

  ipcMain.handle(
    'perf:applySettings',
    async (
      _event,
      params: { configPath: string; settings: Record<string, string> }
    ): Promise<IpcResult<{ updatedKeys: string[]; env: PerformanceEnvironment }>> => {
      try {
        const { updatedKeys } = applySafePoe2Settings(params.configPath, params.settings);
        const env = await inspectPerformanceEnvironment(params.configPath);
        return { ok: true, data: { updatedKeys, env } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo aplicar la configuración.',
        };
      }
    }
  );

  ipcMain.handle(
    'perf:restoreBackup',
    async (_event, configPath: string): Promise<IpcResult<PerformanceEnvironment>> => {
      try {
        restorePoe2ConfigBackup(configPath);
        const env = await inspectPerformanceEnvironment(configPath);
        return { ok: true, data: env };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo restaurar la copia de seguridad.',
        };
      }
    }
  );

  ipcMain.handle(
    'perf:clearShaderCache',
    async (_event, configPath?: string | null): Promise<IpcResult<{ freedMb: number; removedDirs: string[]; skippedLocked: number; env: PerformanceEnvironment }>> => {
      try {
        const cleared = clearPoe2ShaderCache();
        const env = await inspectPerformanceEnvironment(configPath);
        return { ok: true, data: { ...cleared, env } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo limpiar la caché de shaders.',
        };
      }
    }
  );
}

export function cleanupTools(): void {
  if (watcher) {
    watcher.stop();
  }
  if (shortcutRegistered && currentShortcut) {
    try {
      globalShortcut.unregister(currentShortcut);
    } catch {
      // ignore
    }
    shortcutRegistered = false;
  }
  destroyCheatsheetWindow();
}
