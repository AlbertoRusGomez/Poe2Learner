import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { clearAiKey, loadAiSettings, saveAiSettings } from '@/core/ai/aiService';
import type { AiProvider, AiSettingsPublic } from '@/types';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  GEMINI_MODEL_OPTIONS,
  GROQ_MODEL_OPTIONS,
} from '@/types/ai';

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSettingsUpdated: (settings: AiSettingsPublic) => void;
}

export function AiSettingsModal({
  open,
  onClose,
  onSettingsUpdated,
}: AiSettingsModalProps) {
  const [settings, setSettings] = useState<AiSettingsPublic | null>(null);
  const [defaultProvider, setDefaultProvider] = useState<AiProvider>('groq');
  const [groqModel, setGroqModel] = useState(DEFAULT_GROQ_MODEL);
  const [geminiModel, setGeminiModel] = useState(DEFAULT_GEMINI_MODEL);
  const [groqApiKey, setGroqApiKey] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    void loadAiSettings().then((loaded) => {
      setSettings(loaded);
      setDefaultProvider(loaded.defaultProvider);
      setGroqModel(loaded.groqModel);
      setGeminiModel(loaded.geminiModel);
    });
  }, [open]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await saveAiSettings({
        defaultProvider,
        groqModel,
        geminiModel,
        groqApiKey: groqApiKey.trim() || undefined,
        geminiApiKey: geminiApiKey.trim() || undefined,
      });
      setSettings(updated);
      setGroqApiKey('');
      setGeminiApiKey('');
      onSettingsUpdated(updated);
      setFeedback({ kind: 'ok', text: 'Ajustes de IA guardados correctamente.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron guardar los ajustes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (provider: AiProvider) => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await clearAiKey(provider);
      setSettings(updated);
      onSettingsUpdated(updated);
      setFeedback({
        kind: 'ok',
        text: `API key de ${provider === 'gemini' ? 'Google AI Studio' : 'Groq'} eliminada.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Error al eliminar la clave.',
      });
    } finally {
      setSaving(false);
    }
  };

  const isElectronEncrypted = settings?.storageMode === 'safeStorage';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-poe-gold/40 bg-poe-panel shadow-2xl">
        <div className="flex items-center justify-between border-b border-poe-border bg-poe-bg/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-poe-goldBright" />
            <div>
              <h3
                id="ai-settings-title"
                className="text-sm font-semibold uppercase tracking-wider text-poe-goldBright"
              >
                Ajustes de IA — Proveedores y API Keys
              </h3>
              <p className="text-[11px] text-zinc-400">
                Configura Groq (por defecto) o tu API Key de Google AI Studio (Gemini).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes de IA"
            className="rounded-md border border-poe-border bg-poe-bg p-1.5 text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
          {/* Storage mode badge */}
          <div
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${
              isElectronEncrypted
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
          >
            {isElectronEncrypted ? (
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              {isElectronEncrypted
                ? 'Las claves se cifran en local con Electron safeStorage (SQLite) y las peticiones salen únicamente desde el proceso principal.'
                : 'Modo navegador (Vite): las claves se guardan únicamente en localStorage de este navegador. En la app Electron se cifran con safeStorage.'}
            </span>
          </div>

          {/* Default provider selector */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Proveedor activo por defecto
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setDefaultProvider('groq')}
                className={`rounded-lg border p-3 text-left transition ${
                  defaultProvider === 'groq'
                    ? 'border-poe-gold bg-poe-gold/15 text-zinc-100'
                    : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Groq (Por defecto)</span>
                  {settings?.hasGroqKey && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      Key activa
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Muy rápido y con tier gratuito (Llama 3.3 70B).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setDefaultProvider('gemini')}
                className={`rounded-lg border p-3 text-left transition ${
                  defaultProvider === 'gemini'
                    ? 'border-sky-400/70 bg-sky-500/15 text-zinc-100'
                    : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Google AI Studio (Gemini)</span>
                  {settings?.hasGeminiKey && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                      Key activa
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Ventana de contexto amplia ideal para árboles grandes y gemas.
                </p>
              </button>
            </div>
          </div>

          {/* Google AI Studio Section */}
          <div className="space-y-3 rounded-lg border border-sky-500/25 bg-poe-bg/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-sky-300">
                  Google AI Studio API Key (Gemini)
                </h4>
                {settings?.hasGeminiKey && (
                  <p className="mt-0.5 font-mono text-[10px] text-emerald-300">
                    Guardada: {settings.geminiKeyHint ?? '••••••••'}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:underline"
                >
                  Obtener key
                  <ExternalLink className="h-3 w-3" />
                </a>
                {settings?.hasGeminiKey && (
                  <button
                    type="button"
                    onClick={() => void handleClearKey('gemini')}
                    className="inline-flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                    Borrar
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="ai-gemini-key"
                  className="mb-1 block text-[10px] uppercase tracking-wider text-zinc-500"
                >
                  Nueva API Key (dejar vacío para conservar la actual)
                </label>
                <div className="relative">
                  <input
                    id="ai-gemini-key"
                    type={showGeminiKey ? 'text' : 'password'}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder="AIza..."
                    autoComplete="off"
                    className="w-full rounded-lg border border-poe-border bg-poe-panel px-3 py-2 pr-9 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((v) => !v)}
                    aria-label={showGeminiKey ? 'Ocultar key de Gemini' : 'Mostrar key de Gemini'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                  >
                    {showGeminiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ai-gemini-model"
                  className="mb-1 block text-[10px] uppercase tracking-wider text-zinc-500"
                >
                  Modelo Gemini
                </label>
                <select
                  id="ai-gemini-model"
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="w-full rounded-lg border border-poe-border bg-poe-panel px-2.5 py-2 text-xs text-zinc-100 focus:border-sky-400 focus:outline-none"
                >
                  {GEMINI_MODEL_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Groq Section */}
          <div className="space-y-3 rounded-lg border border-poe-gold/25 bg-poe-bg/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-semibold text-poe-goldBright">
                  Groq API Key (Por defecto)
                </h4>
                {settings?.hasGroqKey && (
                  <p className="mt-0.5 font-mono text-[10px] text-emerald-300">
                    Guardada: {settings.groqKeyHint ?? '••••••••'}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-poe-goldBright hover:underline"
                >
                  Obtener key
                  <ExternalLink className="h-3 w-3" />
                </a>
                {settings?.hasGroqKey && (
                  <button
                    type="button"
                    onClick={() => void handleClearKey('groq')}
                    className="inline-flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                    Borrar
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="ai-groq-key"
                  className="mb-1 block text-[10px] uppercase tracking-wider text-zinc-500"
                >
                  Nueva API Key (dejar vacío para conservar la actual)
                </label>
                <div className="relative">
                  <input
                    id="ai-groq-key"
                    type={showGroqKey ? 'text' : 'password'}
                    value={groqApiKey}
                    onChange={(e) => setGroqApiKey(e.target.value)}
                    placeholder="gsk_..."
                    autoComplete="off"
                    className="w-full rounded-lg border border-poe-border bg-poe-panel px-3 py-2 pr-9 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-poe-gold focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGroqKey((v) => !v)}
                    aria-label={showGroqKey ? 'Ocultar key de Groq' : 'Mostrar key de Groq'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                  >
                    {showGroqKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ai-groq-model"
                  className="mb-1 block text-[10px] uppercase tracking-wider text-zinc-500"
                >
                  Modelo Groq
                </label>
                <select
                  id="ai-groq-model"
                  value={groqModel}
                  onChange={(e) => setGroqModel(e.target.value)}
                  className="w-full rounded-lg border border-poe-border bg-poe-panel px-2.5 py-2 text-xs text-zinc-100 focus:border-poe-gold focus:outline-none"
                >
                  {GROQ_MODEL_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                feedback.kind === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              {feedback.kind === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-poe-border bg-poe-bg/80 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-poe-border bg-poe-panel px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-lg bg-poe-gold px-4 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar ajustes'}
          </button>
        </div>
      </div>
    </div>
  );
}
