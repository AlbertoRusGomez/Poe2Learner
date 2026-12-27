import { ipcMain } from 'electron';
import fs from 'fs';
import type { CharacterBuild, IpcResult, SavedBuildSummary } from '../../src/types';
import { getDatabase, resolveDataFile } from '../db/database';

function wrapError<T>(err: unknown): IpcResult<T> {
  const message = err instanceof Error ? err.message : 'Unknown IPC error';
  return { ok: false, error: message };
}

export function registerBuildIpcHandlers(): void {
  ipcMain.handle('builds:list', (): IpcResult<SavedBuildSummary[]> => {
    try {
      const db = getDatabase();
      const rows = db
        .prepare(
          `SELECT id, name, class, ascendancy, level, updated_at as updatedAt
           FROM builds
           ORDER BY updated_at DESC`
        )
        .all() as SavedBuildSummary[];
      return { ok: true, data: rows };
    } catch (err) {
      return wrapError(err);
    }
  });

  ipcMain.handle('builds:get', (_event, id: string): IpcResult<CharacterBuild | null> => {
    try {
      if (typeof id !== 'string' || !id.trim()) {
        return { ok: false, error: 'Invalid build ID' };
      }
      const db = getDatabase();
      const row = db
        .prepare('SELECT data_json FROM builds WHERE id = ?')
        .get(id) as { data_json: string } | undefined;

      if (!row) {
        return { ok: true, data: null };
      }

      return { ok: true, data: JSON.parse(row.data_json) as CharacterBuild };
    } catch (err) {
      return wrapError(err);
    }
  });

  ipcMain.handle(
    'builds:save',
    (_event, build: CharacterBuild): IpcResult<SavedBuildSummary> => {
      try {
        if (!build || typeof build.id !== 'string' || typeof build.name !== 'string') {
          return { ok: false, error: 'Invalid build payload' };
        }
        const db = getDatabase();
        const now = new Date().toISOString();

        db.prepare(`
          INSERT INTO builds (id, name, class, ascendancy, level, data_json, created_at, updated_at)
          VALUES (@id, @name, @class, @ascendancy, @level, @dataJson, @now, @now)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            class = excluded.class,
            ascendancy = excluded.ascendancy,
            level = excluded.level,
            data_json = excluded.data_json,
            updated_at = excluded.updated_at
        `).run({
          id: build.id,
          name: build.name,
          class: build.class,
          ascendancy: build.ascendancy ?? null,
          level: build.level,
          dataJson: JSON.stringify(build),
          now,
        });

        return {
          ok: true,
          data: {
            id: build.id,
            name: build.name,
            class: build.class,
            ascendancy: build.ascendancy,
            level: build.level,
            updatedAt: now,
          },
        };
      } catch (err) {
        return wrapError(err);
      }
    }
  );

  ipcMain.handle('builds:delete', (_event, id: string): IpcResult<boolean> => {
    try {
      const db = getDatabase();
      const result = db.prepare('DELETE FROM builds WHERE id = ?').run(id);
      return { ok: true, data: result.changes > 0 };
    } catch (err) {
      return wrapError(err);
    }
  });

  ipcMain.handle('builds:loadSample', (): IpcResult<CharacterBuild> => {
    try {
      const samplePath = resolveDataFile('sample-build.json');
      const raw = fs.readFileSync(samplePath, 'utf-8');
      const parsed = JSON.parse(raw) as CharacterBuild;
      return { ok: true, data: parsed };
    } catch (err) {
      return wrapError(err);
    }
  });
}
