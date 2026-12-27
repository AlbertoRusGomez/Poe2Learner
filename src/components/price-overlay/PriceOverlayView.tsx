import { Coins, Eye, EyeOff, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  OverlaySettings,
  OverlayTradeStatus,
  SessionDropSummary,
  TradeLeagueOption,
} from '@/types';
import { DEFAULT_OVERLAY_SETTINGS, FALLBACK_POE2_LEAGUES } from '@/types/priceOverlay';

const STORAGE_SETTINGS_KEY = 'poe2.priceOverlay.settings.v1';

function loadBrowserOverlaySettings(): OverlaySettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      return {
        ...DEFAULT_OVERLAY_SETTINGS,
        ...(JSON.parse(raw) as Partial<OverlaySettings>),
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_OVERLAY_SETTINGS };
}

export function PriceOverlayView() {
  const isElectron = Boolean(window.poe2Api?.price);

  const [leagues, setLeagues] = useState<TradeLeagueOption[]>([...FALLBACK_POE2_LEAGUES]);
  const [settings, setSettings] = useState<OverlaySettings>(() =>
    isElectron ? { ...DEFAULT_OVERLAY_SETTINGS } : loadBrowserOverlaySettings()
  );
  const [customLeague, setCustomLeague] = useState('');
  const [sessionSummary, setSessionSummary] = useState<SessionDropSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const api = window.poe2Api;
    if (!api?.price) return;

    void Promise.all([api.price.getLeagues(), api.price.getSettings()]).then(
      ([leaguesRes, settingsRes]) => {
        const loadedLeagues =
          leaguesRes.ok && leaguesRes.data?.length
            ? leaguesRes.data
            : [...FALLBACK_POE2_LEAGUES];
        setLeagues(loadedLeagues);

        if (settingsRes.ok && settingsRes.data) {
          const current = settingsRes.data;
          const defaultLeague = current.league || loadedLeagues[0]?.id || 'Standard';
          setSettings({ ...current, league: defaultLeague });
        }
      }
    );

    const unsub = api.price.onOverlayUpdate((payload) => {
      setSettings(payload.settings);
      if (payload.sessionSummary) setSessionSummary(payload.sessionSummary);
    });

    void api.price.getOverlayState().then((res) => {
      if (res.ok && res.data?.sessionSummary) {
        setSessionSummary(res.data.sessionSummary);
      }
    });

    return () => {
      unsub();
    };
  }, []);

  const persistSettings = async (update: Partial<OverlaySettings>) => {
    const next: OverlaySettings = { ...settings, ...update };
    setSettings(next);

    const api = window.poe2Api;
    if (api?.price) {
      const res = await api.price.saveSettings(update);
      if (res.ok && res.data) setSettings(res.data);
    } else {
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(next));
    }
  };

  const handleToggleOverlay = async () => {
    const nextEnabled = !settings.enabled;
    setError(null);
    const api = window.poe2Api;
    if (api?.price) {
      const res = await api.price.setOverlayEnabled(nextEnabled);
      if (res.ok && res.data) {
        setSettings(res.data.settings);
      } else {
        setError(res.error ?? 'No se pudo cambiar el estado del overlay.');
      }
    } else {
      await persistSettings({ enabled: nextEnabled });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Master Overlay Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-poe-border bg-poe-panel p-5">
        <div>
          <div className="flex items-center gap-2 text-poe-goldBright">
            <Coins className="h-5 w-5" />
            <h2 className="text-base font-semibold">
              Price Overlay — NPC vs Mercado
            </h2>
          </div>
          <p className="mt-1 max-w-2xl text-xs text-zinc-400">
            Activa el overlay transparente para ver el nombre del objeto y su rango de precio en la esquina superior derecha de PoE2 (español e inglés). Desaparece solo al mover el ratón.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleToggleOverlay()}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition ${
            settings.enabled
              ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
              : 'border-poe-gold/60 bg-poe-gold text-zinc-950 hover:bg-poe-goldBright'
          }`}
        >
          {settings.enabled ? (
            <>
              <EyeOff className="h-4 w-4" />
              Desactivar Overlay
            </>
          ) : (
            <>
              <Eye className="h-4 w-4" />
              Activar Overlay
            </>
          )}
        </button>
      </div>

      {!isElectron && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          Modo navegador (<span className="font-mono">npm run dev</span>): ejecuta <span className="font-mono">npm run start</span> para abrir la aplicación de escritorio y activar el overlay transparente en vivo sobre PoE2.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Session Drop Summary (also shown compactly inside live overlay) */}
      {isElectron && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-poe-border bg-poe-panel px-5 py-4 text-xs">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Ítems tasados (sesión)
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-zinc-100">
                {sessionSummary?.itemCount ?? 0}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                Valor de mercado acumulado
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-emerald-300">
                ~{Math.round(sessionSummary?.totalExalted ?? 0).toLocaleString()} Ex
              </div>
            </div>
            {sessionSummary?.topDrop && (
              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Mejor drop
                </div>
                <div className="mt-0.5 font-semibold text-poe-goldBright">
                  {sessionSummary.topDrop.name}{' '}
                  <span className="font-mono text-zinc-300">
                    ({sessionSummary.topDrop.amount} {sessionSummary.topDrop.currency})
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              const api = window.poe2Api?.price;
              if (!api?.resetSession) return;
              void api.resetSession().then((res) => {
                if (res.ok && res.data?.sessionSummary) {
                  setSessionSummary(res.data.sessionSummary);
                }
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reiniciar sesión
          </button>
        </div>
      )}

      {/* Overlay Configuration */}
      <div className="space-y-5 rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-poe-gold">
            Configuración del Overlay
          </h3>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
              settings.enabled
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {settings.enabled ? 'ACTIVO' : 'DESACTIVADO'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="overlay-league-select"
              className="mb-1 block text-[11px] font-medium text-zinc-400"
            >
              Liga (por defecto la actual)
            </label>
            <select
              id="overlay-league-select"
              name="overlay-league-select"
              value={
                leagues.some((l) => l.id === settings.league)
                  ? settings.league
                  : '__custom__'
              }
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  void persistSettings({ league: e.target.value });
                }
              }}
              className="w-full rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs text-zinc-100 focus:border-poe-gold focus:outline-none"
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.text}
                </option>
              ))}
              <option value="__custom__">Otra liga personalizada…</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="overlay-status-select"
              className="mb-1 block text-[11px] font-medium text-zinc-400"
            >
              Modo de mercado (Trade2)
            </label>
            <select
              id="overlay-status-select"
              name="overlay-status-select"
              value={settings.status}
              onChange={(e) =>
                void persistSettings({
                  status: e.target.value as OverlayTradeStatus,
                })
              }
              className="w-full rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs text-zinc-100 focus:border-poe-gold focus:outline-none"
            >
              <option value="securable">Instant Buyout (securable)</option>
              <option value="any">Any (todos los listados)</option>
              <option value="available">Instant + In Person</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="overlay-custom-league"
              className="mb-1 block text-[11px] font-medium text-zinc-400"
            >
              Liga personalizada (opcional)
            </label>
            <div className="flex gap-1.5">
              <input
                id="overlay-custom-league"
                name="overlay-custom-league"
                type="text"
                value={customLeague}
                onChange={(e) => setCustomLeague(e.target.value)}
                placeholder="Ej. Conquerors of Wraeclast"
                className="flex-1 rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-poe-gold focus:outline-none"
              />
              <button
                type="button"
                disabled={!customLeague.trim()}
                onClick={() => {
                  void persistSettings({ league: customLeague.trim() });
                  setCustomLeague('');
                }}
                className="rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs text-zinc-200 hover:border-poe-gold disabled:opacity-40"
              >
                Usar
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="overlay-threshold-select"
              className="mb-1 block text-[11px] font-medium text-zinc-400"
            >
              Umbral mínimo para Mercado
            </label>
            <select
              id="overlay-threshold-select"
              name="overlay-threshold-select"
              value={settings.minMarketValueExalted}
              onChange={(e) =>
                void persistSettings({
                  minMarketValueExalted: Number(e.target.value),
                })
              }
              className="w-full rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs text-zinc-100 focus:border-poe-gold focus:outline-none"
            >
              <option value={1}>≥ 1 Exaltado (&lt; 1 Ex → NPC)</option>
              <option value={3}>≥ 3 Exaltados (&lt; 3 Ex → NPC)</option>
              <option value={5}>≥ 5 Exaltados (&lt; 5 Ex → NPC)</option>
              <option value={10}>≥ 10 Exaltados (&lt; 10 Ex → NPC)</option>
              <option value={2.2}>≥ 1 Caos (~2.2 Ex eq.)</option>
              <option value={11}>≥ 5 Caos (~11 Ex eq.)</option>
              <option value={65}>≥ 1 Divino (~65 Ex eq.)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-poe-border/70 pt-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="overlay-opacity-range"
              className="mb-1 block text-[11px] text-zinc-400"
            >
              Opacidad del overlay:{' '}
              <strong className="font-mono text-zinc-100">
                {Math.round(settings.opacity * 100)}%
              </strong>
            </label>
            <input
              id="overlay-opacity-range"
              name="overlay-opacity-range"
              type="range"
              min={0.55}
              max={1}
              step={0.05}
              value={settings.opacity}
              onChange={(e) =>
                void persistSettings({ opacity: Number(e.target.value) })
              }
              className="w-full accent-[#c8aa6e]"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div>
              <div className="text-xs font-medium text-zinc-200">
                Auto-Hover automático en PoE2
              </div>
              <div className="text-[10px] text-zinc-500">
                Muestra el precio al parar el ratón {settings.hoverDelayMs ?? 450} ms y se oculta al moverlo
              </div>
            </div>
            <input
              id="overlay-auto-hover"
              name="overlay-auto-hover"
              type="checkbox"
              checked={settings.autoHover ?? true}
              onChange={(e) =>
                void persistSettings({ autoHover: e.target.checked })
              }
              className="h-4 w-4 accent-[#c8aa6e]"
            />
          </div>

          <div>
            <label
              htmlFor="overlay-hover-delay"
              className="mb-1 block text-[11px] text-zinc-400"
            >
              Retardo Auto-Hover:{' '}
              <strong className="font-mono text-zinc-100">
                {settings.hoverDelayMs ?? 450} ms
              </strong>
            </label>
            <input
              id="overlay-hover-delay"
              name="overlay-hover-delay"
              type="range"
              min={180}
              max={700}
              step={20}
              value={settings.hoverDelayMs ?? 450}
              onChange={(e) =>
                void persistSettings({ hoverDelayMs: Number(e.target.value) })
              }
              className="w-full accent-[#c8aa6e]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="overlay-offset-x"
                className="mb-1 block text-[11px] text-zinc-400"
              >
                Ajuste X:{' '}
                <strong className="font-mono text-zinc-100">
                  {settings.offsetX ?? 0}px
                </strong>
              </label>
              <input
                id="overlay-offset-x"
                name="overlay-offset-x"
                type="range"
                min={-300}
                max={300}
                step={10}
                value={settings.offsetX ?? 0}
                onChange={(e) =>
                  void persistSettings({ offsetX: Number(e.target.value) })
                }
                className="w-full accent-[#c8aa6e]"
              />
            </div>

            <div>
              <label
                htmlFor="overlay-offset-y"
                className="mb-1 block text-[11px] text-zinc-400"
              >
                Ajuste Y:{' '}
                <strong className="font-mono text-zinc-100">
                  {settings.anchorOffsetY ?? 0}px
                </strong>
              </label>
              <input
                id="overlay-offset-y"
                name="overlay-offset-y"
                type="range"
                min={-150}
                max={150}
                step={5}
                value={settings.anchorOffsetY ?? 0}
                onChange={(e) =>
                  void persistSettings({ anchorOffsetY: Number(e.target.value) })
                }
                className="w-full accent-[#c8aa6e]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
