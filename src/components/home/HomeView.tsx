import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Code2,
  Database,
  FolderOpen,
  Gamepad2,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { parsePob2XmlToBuild } from '@/core/parser/pob2BuildParser';
import { useBuildStore } from '@/store/useBuildStore';
import { Pob2ImportModal } from './Pob2ImportModal';

const ALLOWED_EXTENSIONS = ['.build', '.json', '.xml'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function hasAllowedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HomeView() {
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [showPob2Modal, setShowPob2Modal] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadedFile, setLoadedFile] = useState<{ name: string; sizeBytes: number } | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const importBuildFromJson = useBuildStore((state) => state.importBuildFromJson);
  const loadSampleBuild = useBuildStore((state) => state.loadSampleBuild);
  const loadSavedBuild = useBuildStore((state) => state.loadSavedBuild);
  const deleteSavedBuild = useBuildStore((state) => state.deleteSavedBuild);
  const setActiveSection = useBuildStore((state) => state.setActiveSection);
  const savedBuilds = useBuildStore((state) => state.savedBuilds);
  const currentBuild = useBuildStore((state) => state.currentBuild);
  const isLoading = useBuildStore((state) => state.isLoading);
  const storeError = useBuildStore((state) => state.error);
  const clearMessages = useBuildStore((state) => state.clearMessages);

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

  const processBuildFile = async (file: File) => {
    setLocalError(null);
    clearMessages();

    if (!hasAllowedExtension(file.name)) {
      setLoadedFile(null);
      setLocalError(
        `Formato no soportado ("${file.name}"). Usa un archivo .build, .json o .xml (PoB2).`
      );
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setLoadedFile(null);
      setLocalError(
        `El archivo "${file.name}" es demasiado grande (${formatFileSize(file.size)}). Máximo: 10 MB.`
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

      if (file.name.toLowerCase().endsWith('.xml') || rawText.trim().startsWith('<PathOfBuilding')) {
        const build = parsePob2XmlToBuild(rawText, file.name);
        setLoadedFile({ name: file.name, sizeBytes: file.size });
        const ok = await importBuildFromJson(JSON.stringify(build));
        if (!ok) setLoadedFile(null);
        return;
      }

      JSON.parse(rawText);
      setLoadedFile({ name: file.name, sizeBytes: file.size });
      setJsonInput(rawText);
      const ok = await importBuildFromJson(rawText);
      if (!ok) {
        setLoadedFile(null);
      }
    } catch (err) {
      setLoadedFile(null);
      const detail = err instanceof Error ? err.message : 'sintaxis JSON inválida';
      setLocalError(`No se pudo importar "${file.name}": ${detail}`);
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes('Files')) return;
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
    if (dragDepthRef.current > 0) dragDepthRef.current -= 1;
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];
    if (file) void processBuildFile(file);
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void processBuildFile(file);
  };

  const handlePasteImport = async () => {
    setLocalError(null);
    clearMessages();
    await importBuildFromJson(jsonInput);
  };

  const activeError = localError ?? storeError;

  return (
    <div className="flex min-h-screen w-screen flex-col bg-poe-bg text-zinc-100">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-12">
        {/* Back button when user already has an active build */}
        {currentBuild && (
          <div className="mb-6 flex justify-start">
            <button
              type="button"
              onClick={() => setActiveSection('character')}
              className="inline-flex items-center gap-2 rounded-lg border border-poe-border bg-poe-panel px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-poe-gold/50 hover:text-poe-goldBright"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a {currentBuild.name}
            </button>
          </div>
        )}

        {/* Header / Brand */}
        <div className="mb-10 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-poe-gold/45 bg-poe-gold/10 text-poe-gold shadow-[0_0_40px_rgba(200,170,110,0.12)]">
            <Shield className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-poe-goldBright">
            PoE2 Optimizer
          </h1>
          <p className="mt-2 max-w-lg text-sm text-zinc-400">
            Importa una build o abre una guardada anteriormente para analizar equipo, árbol de pasivas, gemas, crafteo y precios en vivo.
          </p>
        </div>

        {/* Two main actions */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Card 1: Import Build */}
          <section className="flex flex-col rounded-2xl border border-poe-border bg-poe-panel p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-poe-gold/35 bg-poe-gold/10 text-poe-goldBright">
                <Upload className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-zinc-100">
                  Importar build
                </h2>
                <p className="text-xs text-zinc-400">
                  Arrastra un <code className="text-zinc-300">.build</code> / <code className="text-zinc-300">.json</code> o pega el contenido
                </p>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".build,.json,.xml,application/json,application/xml,text/xml,text/plain"
              onChange={handleFileInputChange}
              className="hidden"
            />

            <div
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? 'border-poe-gold bg-poe-gold/10'
                  : 'border-poe-border bg-poe-bg/60 hover:border-poe-gold/50'
              }`}
            >
              <UploadCloud
                className={`h-9 w-9 ${isDragging ? 'text-poe-goldBright' : 'text-poe-gold/80'}`}
              />
              <p className="mt-3 text-sm font-medium text-zinc-100">
                {loadedFile
                  ? loadedFile.name
                  : 'Suelta aquí tu archivo .build, .json o .xml (PoB2)'}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {loadedFile
                  ? `${formatFileSize(loadedFile.sizeBytes)} · Importando...`
                  : 'Se abrirá automáticamente al cargarlo'}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Seleccionar archivo
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-panel px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {showPasteBox ? 'Ocultar JSON' : 'Pegar JSON'}
                </button>
              </div>

              <button
                type="button"
                disabled={isLoading}
                onClick={() => setShowPob2Modal(true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-200 transition hover:border-sky-400 hover:bg-sky-500/20 disabled:opacity-50"
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                Importar desde Path of Building 2
              </button>
            </div>

            {showPasteBox && (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="home-json-input"
                    className="text-[11px] font-medium text-zinc-400"
                  >
                    Pega el JSON de tu build
                  </label>
                  {jsonInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setJsonInput('');
                        setLocalError(null);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-300"
                    >
                      <X className="h-3 w-3" />
                      Limpiar
                    </button>
                  )}
                </div>
                <textarea
                  id="home-json-input"
                  rows={5}
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  spellCheck={false}
                  placeholder='{ "name": "...", "equipment": { ... } }'
                  className="w-full resize-y rounded-lg border border-poe-border bg-poe-bg p-3 font-mono text-xs text-zinc-200 placeholder-zinc-600 focus:border-poe-gold/60 focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isLoading || !jsonInput.trim()}
                    onClick={() => void handlePasteImport()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-4 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {isLoading ? 'Importando...' : 'Importar y abrir'}
                  </button>
                </div>
              </div>
            )}

            {activeError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{activeError}</span>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-poe-border/70 pt-3">
              <span className="text-[11px] text-zinc-500">
                ¿Solo quieres probar la app?
              </span>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void loadSampleBuild()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-poe-goldBright transition hover:underline disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Cargar build de ejemplo
              </button>
            </div>
          </section>

          {/* Card 2: Load Saved Builds */}
          <section className="flex flex-col rounded-2xl border border-poe-border bg-poe-panel p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-300">
                  <Database className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-zinc-100">
                    Cargar build guardada
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Builds importadas anteriormente en tu equipo
                  </p>
                </div>
              </div>
              {savedBuilds.length > 0 && (
                <span className="rounded-full border border-poe-border bg-poe-bg px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                  {savedBuilds.length}
                </span>
              )}
            </div>

            <div className="mt-5 flex-1">
              {savedBuilds.length === 0 ? (
                <div className="flex h-full min-h-[190px] flex-col items-center justify-center rounded-xl border border-dashed border-poe-border bg-poe-bg/40 p-6 text-center">
                  <Database className="h-8 w-8 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-300">
                    Todavía no hay builds guardadas
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-zinc-500">
                    {window.poe2Api
                      ? 'Importa tu primer archivo .build o .json y se guardará automáticamente en SQLite.'
                      : 'Importa tu primer archivo .build o .json y se guardará automáticamente en este navegador (en escritorio usa SQLite).'}
                  </p>
                </div>
              ) : (
                <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                  {savedBuilds.map((entry) => {
                    const isCurrent = currentBuild?.id === entry.id;
                    return (
                      <div
                        key={entry.id}
                        className={`group flex items-center justify-between gap-2 rounded-xl border p-3.5 transition ${
                          isCurrent
                            ? 'border-poe-gold/55 bg-poe-gold/10'
                            : 'border-poe-border bg-poe-bg hover:border-poe-gold/45'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void loadSavedBuild(entry.id)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-zinc-100 group-hover:text-poe-goldBright">
                              {entry.name}
                            </div>
                            <div className="mt-0.5 text-xs text-zinc-400">
                              Nivel {entry.level} · {entry.ascendancy ?? entry.class}
                            </div>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-poe-goldBright" />
                        </button>

                        <button
                          type="button"
                          title="Eliminar build"
                          onClick={() => void deleteSavedBuild(entry.id)}
                          className="rounded-lg p-2 text-zinc-500 transition hover:bg-red-950/50 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <Pob2ImportModal
        open={showPob2Modal}
        onClose={() => setShowPob2Modal(false)}
      />
    </div>
  );
}
