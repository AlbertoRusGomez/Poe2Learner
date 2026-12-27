import { ipcMain } from 'electron';
import { analyzeBuild } from '../../src/core/optimizer/buildAnalyzer';
import type { ActiveWeaponSet, BuildAnalysisSummary, CharacterBuild, IpcResult } from '../../src/types';

export function registerAnalysisIpcHandlers(): void {
  ipcMain.handle('analysis:ping', (): IpcResult<{ status: string; phase: number }> => {
    return {
      ok: true,
      data: {
        status: 'Optimizer engine ready (Phase 2)',
        phase: 2,
      },
    };
  });

  ipcMain.handle(
    'analysis:analyze',
    (
      _event,
      build: CharacterBuild,
      weaponSet: ActiveWeaponSet = 1
    ): IpcResult<BuildAnalysisSummary> => {
      try {
        const result = analyzeBuild(build, weaponSet);
        return { ok: true, data: result };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to analyze build',
        };
      }
    }
  );
}
