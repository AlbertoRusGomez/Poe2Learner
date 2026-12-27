import { AlertCircle, CheckCircle2, Database } from 'lucide-react';
import { useBuildStore } from '@/store/useBuildStore';

export function StatusBar() {
  const dbCounts = useBuildStore((state) => state.dbCounts);
  const statusMessage = useBuildStore((state) => state.statusMessage);
  const error = useBuildStore((state) => state.error);
  const hasElectronBridge = Boolean(window.poe2Api);

  return (
    <footer className="flex items-center justify-between border-t border-poe-border bg-poe-panel px-5 py-2 text-xs text-zinc-400">
      <div className="flex min-w-0 items-center gap-2">
        {error ? (
          <span className="flex items-center gap-1.5 truncate text-red-400">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </span>
        ) : statusMessage ? (
          <span className="flex items-center gap-1.5 truncate text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {statusMessage}
          </span>
        ) : (
          <span className="text-zinc-500">PoE2 Build Optimizer · Fase 1 MVP</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-3 text-[11px] text-zinc-500">
        <span className="flex items-center gap-1.5">
          <Database className="h-3.5 w-3.5 text-poe-gold/80" />
          {hasElectronBridge && dbCounts
            ? `SQLite: ${dbCounts.builds} builds · ${dbCounts.baseItems} bases · ${dbCounts.affixes} affixes`
            : hasElectronBridge
              ? 'SQLite conectado'
              : 'Modo navegador (sin IPC SQLite)'}
        </span>
      </div>
    </footer>
  );
}
