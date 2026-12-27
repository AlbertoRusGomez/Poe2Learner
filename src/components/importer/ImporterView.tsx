import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Database,
  FileJson,
  FolderOpen,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { useBuildStore } from '@/store/useBuildStore';
import sampleBuild from '../../../data/sample-build.json';

const ALLOWED_EXTENSIONS = ['.build', '.json'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

interface LoadedFileInfo {
  name: string;
  sizeBytes: number;
}

function hasAllowedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ImporterView() {
  const [jsonInput, setJsonInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadedFile, setLoadedFile] = useState<LoadedFileInfo | null>(null);
  const [fileNotice, setFileNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const importBuildFromJson = useBuildStore((state) => state.importBuildFromJson);
  const loadSampleBuild = useBuildStore((state) => state.loadSampleBuild);
  const loadSavedBuild = useBuildStore((state) => state.loadSavedBuild);
  const deleteSavedBuild = useBuildStore((state) => state.deleteSavedBuild);
  const savedBuilds = useBuildStore((state) => state.savedBuilds);
  const currentBuild = useBuildStore((state) => state.currentBuild);
  const isLoading = useBuildStore((state) => state.isLoading);
  const storeError = useBuildStore((state) => state.error);
  const warnings = useBuildStore((state) => state.warnings);
  const clearMessages = useBuildStore((state) => state.clearMessages);

  // Prevent Electron/Chromium from navigating to a file dropped just outside the drop zone.
  useEffect(() => {
    const preventWindowDrop = (event: globalThis.DragEvent) => {
      event.preventDefault();
    };
    window.addEventListener('dragover', preventWindowDrop);
    window.addEventListener('drop', preventWindowDrop);
    return () => {
      window.removeEventListener('dragover', preventWindowDrop);
      window.removeEventListener('drop', preventWindowDrop);
    };
  }, []);

  const loadBuildFile = async (file: File) => {
    setLocalError(null);
    setFileNotice(null);
    clearMessages();

    if (!hasAllowedExtension(file.name)) {
      setLoadedFile(null);
      setLocalError(
        `Formato no soportado ("${file.name}"). Arrastra o selecciona un archivo .build o .json.`
      );
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setLoadedFile(null);
      setLocalError(
        `El archivo "${file.name}" es demasiado grande (${formatFileSize(file.size)}). Máximo permitido: 10 MB.`
      );
      return;
    }

    try {
      const rawText = (await file.text()).replace(/^\uFEFF/, '');
      if (!rawText.trim()) {
        setLoadedFile(null);
        setLocalError(`El archivo "${file.name}" está vacío.`);
        return;
      }

      setLoadedFile({ name: file.name, sizeBytes: file.size });

      try {
        const parsed = JSON.parse(rawText);
        setJsonInput(JSON.stringify(parsed, null, 2));
        setFileNotice(`Archivo "${file.name}" cargado. Pulsa "Importar Build" para guardarla.`);
      } catch (parseErr) {
        setJsonInput(rawText);
        const detail = parseErr instanceof Error ? parseErr.message : 'sintaxis inválida';
        setLocalError(
          `El archivo "${file.name}" no contiene JSON válido (${detail}).`
        );
      }
    } catch (readErr) {
      setLoadedFile(null);
      setLocalError(
        readErr instanceof Error
          ? `No se pudo leer "${file.name}": ${readErr.message}`
          : `No se pudo leer "${file.name}".`
      );
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes('Files')) {
      return;
    }
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer.types.includes('Files')) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragDepthRef.current > 0) {
      dragDepthRef.current -= 1;
    }
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const files = event.dataTransfer.files;
    if (!files || files.length === 0) {
      return;
    }

    const file = files[0];
    void loadBuildFile(file);
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    void loadBuildFile(file);
  };

  const handleImport = async () => {
    setLocalError(null);
    setFileNotice(null);
    clearMessages();
    await importBuildFromJson(jsonInput);
  };

  const handleFillSample = () => {
    setLocalError(null);
    setFileNotice(null);
    setLoadedFile(null);
    clearMessages();
    setJsonInput(JSON.stringify(sampleBuild, null, 2));
  };

  const handleFormatJson = () => {
    setLocalError(null);
    if (!jsonInput.trim()) {
      return;
    }
    try {
      const parsed = JSON.parse(jsonInput);
      setJsonInput(JSON.stringify(parsed, null, 2));
    } catch (err) {
      setLocalError(err instanceof Error ? `JSON inválido: ${err.message}` : 'JSON inválido');
    }
  };

  const handleClear = () => {
    setJsonInput('');
    setLocalError(null);
    setFileNotice(null);
    setLoadedFile(null);
    clearMessages();
  };

  const activeError = localError ?? storeError;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <section className="flex flex-col rounded-xl border border-poe-border bg-poe-panel p-5 lg:col-span-2">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileJson className="h-5 w-5 text-poe-gold" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                Importar Build
              </h2>
              <p className="text-xs text-zinc-400">
                Pega un JSON o arrastra un archivo <code className="text-zinc-300">.build</code> / <code className="text-zinc-300">.json</code> siguiendo el contrato <code className="text-zinc-300">CharacterBuild</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleFillSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
            >
              <Code2 className="h-3.5 w-3.5" />
              Rellenar con ejemplo
            </button>
            <button
              type="button"
              onClick={handleFormatJson}
              className="rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
            >
              Formatear
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-200"
            >
              Limpiar
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".build,.json,application/json,text/plain"
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="relative flex flex-1 flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-poe-border bg-poe-bg/60 px-3.5 py-2.5 text-xs transition hover:border-poe-gold/50">
            <div className="flex min-w-0 items-center gap-2 text-zinc-400">
              <UploadCloud className="h-4 w-4 shrink-0 text-poe-gold" />
              {loadedFile ? (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-zinc-100">
                    {loadedFile.name}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-zinc-500">
                    {formatFileSize(loadedFile.sizeBytes)}
                  </span>
                </div>
              ) : (
                <span>
                  Arrastra aquí un archivo <span className="font-mono text-zinc-200">.build</span> o <span className="font-mono text-zinc-200">.json</span> desde el explorador
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {loadedFile && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="Quitar archivo"
                  className="rounded p-1 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-poe-border bg-poe-panel px-2.5 py-1 font-medium text-zinc-200 transition hover:border-poe-gold/60 hover:text-poe-goldBright"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Examinar...
              </button>
            </div>
          </div>

          <textarea
            value={jsonInput}
            onChange={(e) => {
              setJsonInput(e.target.value);
              if (fileNotice) setFileNotice(null);
            }}
            placeholder='{\n  "id": "my-build",\n  "name": "Lyra_Stormweaver",\n  "class": "Sorceress",\n  "ascendancy": "Stormweaver",\n  "level": 89,\n  "equipment": { ... },\n  "computedStats": { ... }\n}'
            spellCheck={false}
            className="min-h-[340px] w-full flex-1 resize-y rounded-lg border border-poe-border bg-poe-bg p-4 font-mono text-xs leading-relaxed text-zinc-200 placeholder-zinc-600 focus:border-poe-gold/60 focus:outline-none"
          />

          {isDragging && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-poe-gold bg-poe-bg/90 text-center backdrop-blur-[2px]">
              <UploadCloud className="h-10 w-10 text-poe-goldBright" />
              <p className="mt-2 text-sm font-semibold text-zinc-100">
                Suelta tu archivo .build o .json aquí
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Se cargará en el editor para que puedas revisarlo e importarlo
              </p>
            </div>
          )}
        </div>

        {fileNotice && !activeError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{fileNotice}</span>
          </div>
        )}

        {activeError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{activeError}</span>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="mt-3 space-y-1 rounded-lg border border-amber-500/40 bg-amber-950/20 p-3 text-xs text-amber-200">
            {warnings.map((warning, idx) => (
              <div key={idx}>• {warning}</div>
            ))}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void loadSampleBuild()}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-poe-gold/40 bg-poe-gold/10 px-4 py-2 text-sm font-medium text-poe-goldBright transition hover:bg-poe-gold/20 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Cargar build de ejemplo
          </button>

          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={isLoading || !jsonInput.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-poe-gold px-5 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Upload className="h-4 w-4" />
            {isLoading ? 'Importando...' : 'Importar Build'}
          </button>
        </div>
      </section>

      <aside className="space-y-5">
        <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
          <div className="mb-3 flex items-center gap-2">
            <Database className="h-4 w-4 text-poe-gold" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Builds guardadas (SQLite)
            </h3>
          </div>

          {savedBuilds.length === 0 ? (
            <p className="rounded-lg border border-dashed border-poe-border p-4 text-xs text-zinc-500">
              {window.poe2Api
                ? 'No hay builds guardadas todavía en SQLite.'
                : 'Ejecuta la app en Electron para listar builds guardadas en SQLite.'}
            </p>
          ) : (
            <div className="space-y-2">
              {savedBuilds.map((entry) => {
                const isCurrent = currentBuild?.id === entry.id;
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border p-3 transition ${
                      isCurrent
                        ? 'border-poe-gold/50 bg-poe-gold/10'
                        : 'border-poe-border bg-poe-bg hover:border-zinc-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void loadSavedBuild(entry.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-sm font-medium text-zinc-100">
                        {entry.name}
                      </div>
                      <div className="text-xs text-zinc-400">
                        Lvl {entry.level} {entry.ascendancy ?? entry.class}
                      </div>
                    </button>

                    <button
                      type="button"
                      title="Eliminar build"
                      onClick={() => void deleteSavedBuild(entry.id)}
                      className="rounded p-1.5 text-zinc-500 transition hover:bg-red-950/50 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
          <h3 className="text-sm font-semibold text-zinc-100">
            Integraciones futuras
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            En la <span className="text-zinc-200">Fase 4</span> se añadirá importación directa desde código PoB2 y OAuth con la API oficial de Grinding Gear Games.
          </p>
        </div>
      </aside>
    </div>
  );
}
