import {
  AlertTriangle,
  Code2,
  Download,
  FolderOpen,
  Gamepad2,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  decodePob2CodeInBrowser,
  parsePob2XmlToBuild,
} from '@/core/parser/pob2BuildParser';
import { useBuildStore } from '@/store/useBuildStore';
import type { Pob2LocalBuildEntry } from '@/types';

interface Pob2ImportModalProps {
  open: boolean;
  onClose: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function Pob2ImportModal({ open, onClose }: Pob2ImportModalProps) {
  const importBuildFromJson = useBuildStore((state) => state.importBuildFromJson);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isElectron = Boolean(window.poe2Api?.pob2?.listLocalBuilds);
  const [localBuilds, setLocalBuilds] = useState<Pob2LocalBuildEntry[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const scanLocalBuilds = async () => {
    const pob2 = window.poe2Api?.pob2;
    if (!pob2?.listLocalBuilds) return;
    setLoadingList(true);
    setError(null);
    try {
      const res = await pob2.listLocalBuilds();
      if (!res.ok) {
        setError(res.error ?? 'No se pudieron escanear las carpetas locales.');
        return;
      }
      setLocalBuilds(res.data ?? []);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatusMsg(null);
    if (isElectron) {
      void scanLocalBuilds();
    }
  }, [open, isElectron]);

  if (!open) return null;

  const handleImportLocalEntry = async (entry: Pob2LocalBuildEntry) => {
    const pob2 = window.poe2Api?.pob2;
    if (!pob2?.readBuildFile) return;

    setImportingKey(entry.filePath);
    setError(null);
    setStatusMsg(`Importando "${entry.name}"...`);
    try {
      const res = await pob2.readBuildFile(entry.filePath);
      if (!res.ok || !res.data) {
        setError(res.error ?? `No se pudo leer "${entry.name}".`);
        setStatusMsg(null);
        return;
      }

      if (entry.source === 'game_planner') {
        const ok = await importBuildFromJson(res.data.content);
        if (ok) onClose();
        return;
      }

      const build = parsePob2XmlToBuild(res.data.content, res.data.name);
      const ok = await importBuildFromJson(JSON.stringify(build));
      if (ok) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error importando la build.');
      setStatusMsg(null);
    } finally {
      setImportingKey(null);
    }
  };

  const handleImportCode = async () => {
    const raw = codeInput.trim();
    if (!raw) return;

    setImportingKey('code');
    setError(null);
    setStatusMsg('Decodificando código de PoB2...');
    try {
      let xml: string;
      const pob2 = window.poe2Api?.pob2;
      if (pob2?.decodeCode) {
        const res = await pob2.decodeCode(raw);
        if (!res.ok || !res.data) {
          throw new Error(res.error ?? 'No se pudo decodificar el código de PoB2.');
        }
        xml = res.data;
      } else {
        xml = await decodePob2CodeInBrowser(raw);
      }

      const build = parsePob2XmlToBuild(xml, 'PoB2 Build');
      const ok = await importBuildFromJson(JSON.stringify(build));
      if (ok) {
        setCodeInput('');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error importando código de PoB2.');
      setStatusMsg(null);
    } finally {
      setImportingKey(null);
    }
  };

  const handleXmlFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportingKey('file');
    setError(null);
    setStatusMsg(`Leyendo "${file.name}"...`);
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      const build = parsePob2XmlToBuild(text, file.name);
      const ok = await importBuildFromJson(JSON.stringify(build));
      if (ok) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo XML de PoB2.');
      setStatusMsg(null);
    } finally {
      setImportingKey(null);
    }
  };

  const pob2Builds = localBuilds.filter((b) => b.source === 'pob2');
  const plannerBuilds = localBuilds.filter((b) => b.source === 'game_planner');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pob2-import-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-poe-gold/35 bg-poe-panel shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-poe-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300">
              <Gamepad2 className="h-4 w-4" />
            </div>
            <div>
              <h3
                id="pob2-import-modal-title"
                className="text-sm font-semibold text-zinc-100"
              >
                Importar desde Path of Building 2 / BuildPlanner
              </h3>
              <p className="text-[11px] text-zinc-400">
                Lee tus builds guardadas en PC, códigos de exportación o archivos <code className="text-zinc-300">.xml</code>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-poe-bg hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Quick workflow hint — ultra simple, no manual PoB2 config needed */}
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 px-3.5 py-2.5 text-[11px] leading-relaxed text-zinc-300">
            <strong className="text-sky-300">Así de simple:</strong> en{' '}
            <strong>Path of Building (PoE2)</strong> importa tu personaje con{' '}
            <strong>Steam</strong> y guárdalo. <strong>No hace falta</strong> configurar{' '}
            <em>Main Skill</em> ni tocar ningún ajuste: nuestra app detecta la habilidad principal y calcula el DPS automáticamente.
          </div>

          {/* 1. Local builds auto-discovered (Desktop Electron) */}
          {isElectron && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-poe-gold">
                  Builds detectadas en tu PC ({localBuilds.length})
                </span>
                <button
                  type="button"
                  disabled={loadingList}
                  onClick={() => void scanLocalBuilds()}
                  className="inline-flex items-center gap-1 rounded-md border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingList ? 'animate-spin' : ''}`} />
                  Reescanear
                </button>
              </div>

              {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-poe-border bg-poe-bg py-7 text-zinc-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Buscando en Documents\Path of Building (PoE2)\Builds...
                </div>
              ) : localBuilds.length === 0 ? (
                <div className="rounded-xl border border-dashed border-poe-border bg-poe-bg/60 px-4 py-6 text-center text-[11px] text-zinc-500">
                  No se encontraron archivos <code className="text-zinc-300">.xml</code> en{' '}
                  <code className="text-zinc-300">Documents\Path of Building (PoE2)\Builds</code>{' '}
                  ni <code className="text-zinc-300">.build</code> en{' '}
                  <code className="text-zinc-300">Documents\My Games\Path of Exile 2\BuildPlanner</code>.
                  Puedes pegar el código o seleccionar el archivo abajo.
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {[...pob2Builds, ...plannerBuilds].map((entry) => (
                    <div
                      key={entry.filePath}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-poe-border bg-poe-bg px-3.5 py-2.5 transition hover:border-poe-gold/45"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-semibold text-zinc-100">
                            {entry.name}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-px text-[9px] font-semibold uppercase ${
                              entry.source === 'pob2'
                                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                                : 'border-poe-gold/40 bg-poe-gold/15 text-poe-goldBright'
                            }`}
                          >
                            {entry.source === 'pob2' ? 'PoB2 XML' : 'BuildPlanner'}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-zinc-500">
                          {entry.folder} · {formatFileSize(entry.sizeBytes)} ·{' '}
                          {new Date(entry.modifiedAt).toLocaleString()}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(importingKey)}
                        onClick={() => void handleImportLocalEntry(entry)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-poe-gold px-3 py-1.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:opacity-45"
                      >
                        {importingKey === entry.filePath ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Importar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. Paste PoB2 share/export code */}
          <div className="space-y-2 border-t border-poe-border/70 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="pob2-code-input"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-200"
              >
                <Code2 className="h-3.5 w-3.5 text-sky-300" />
                Pegar código de exportación de PoB2
              </label>

              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xml,application/xml,text/xml"
                  onChange={(e) => void handleXmlFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={Boolean(importingKey)}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-200 hover:border-poe-gold/50 disabled:opacity-45"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-poe-goldBright" />
                  Abrir archivo .xml
                </button>
              </div>
            </div>

            <textarea
              id="pob2-code-input"
              rows={3}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              spellCheck={false}
              placeholder="eNr..."
              className="w-full resize-y rounded-lg border border-poe-border bg-poe-bg p-3 font-mono text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:border-sky-400 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={Boolean(importingKey) || !codeInput.trim()}
                onClick={() => void handleImportCode()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {importingKey === 'code' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {importingKey === 'code' ? 'Importando...' : 'Importar código PoB2'}
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
              {statusMsg}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
