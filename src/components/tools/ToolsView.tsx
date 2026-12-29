import {
  Activity,
  Check,
  Clock,
  Coins,
  Copy,
  Eye,
  FolderOpen,
  Gauge,
  Layers,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Search,
  Skull,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  GEAR_REGEX_MODS,
  POE2_SEARCH_MAX_CHARS,
  WAYSTONE_DANGER_MODS,
  WAYSTONE_GOOD_MODS,
  buildGearRegex,
  buildWaystoneRegex,
  getRecommendedDangerModsForBuild,
  getRecommendedGearModsForBuild,
} from '@/core/tools/regexGenerator';
import { useBuildStore } from '@/store/useBuildStore';
import type { SessionTrackerState } from '@/types/ipc';
import type { PriceCheckResult } from '@/types/priceOverlay';
import { PerformanceOptimizerPanel } from './PerformanceOptimizerPanel';

type ToolsTab = 'regex' | 'tracker' | 'perf';

const REGEX_STORAGE_KEY = 'poe2.savedRegex.v1';
const SAVED_SESSIONS_KEY = 'poe2.tracker.sessions.v1';

interface SavedSession {
  id: string;
  endedAt: string;
  elapsedSeconds: number;
  mapsCompleted: number;
  deaths: number;
  totalExalted: number;
  exaltedPerHour: number;
}

function fmtTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function estimateExaltedFromPrice(p: PriceCheckResult, exaltedPerDivine = 45): number {
  const quote = p.medianPrice ?? p.minPrice;
  if (!quote) return 0;
  if (typeof quote === 'object' && 'normalizedExalted' in quote) {
    if (Number.isFinite(quote.normalizedExalted) && quote.normalizedExalted > 0) {
      return quote.normalizedExalted;
    }
    const cur = (quote.currency ?? '').toLowerCase();
    if (cur.includes('div')) return quote.amount * exaltedPerDivine;
    if (cur.includes('exalt')) return quote.amount;
    if (cur.includes('chaos')) return quote.amount * 0.8;
    return 0;
  }
  return typeof quote === 'number' && Number.isFinite(quote) && quote > 0 ? quote : 0;
}

function loadSavedSessions(): SavedSession[] {
  try {
    const raw = window.localStorage.getItem(SAVED_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedSession[];
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function ToolsView() {
  const currentBuild = useBuildStore((s) => s.currentBuild);
  const [tab, setTab] = useState<ToolsTab>('regex');

  // Regex state
  const [avoidIds, setAvoidIds] = useState<string[]>(() =>
    getRecommendedDangerModsForBuild(currentBuild)
  );
  const [keepIds, setKeepIds] = useState<string[]>(['rarity', 'quantity', 'pack_size']);
  const [minTier, setMinTier] = useState<number>(15);
  const [minQty, setMinQty] = useState<number>(0);
  const [minRarity, setMinRarity] = useState<number>(0);
  const [customAvoid, setCustomAvoid] = useState('');

  const [gearIds, setGearIds] = useState<string[]>(() =>
    getRecommendedGearModsForBuild(currentBuild)
  );
  const [gearMode, setGearMode] = useState<'any' | 'all'>('any');
  const [customGear, setCustomGear] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [overlayVisible, setOverlayVisible] = useState(false);

  // Tracker state
  const [tracker, setTracker] = useState<SessionTrackerState>({
    running: false,
    logPath: null,
    logFound: false,
    startedAt: null,
    elapsedSeconds: 0,
    currentArea: null,
    currentAreaEnteredAt: null,
    mapsCompleted: 0,
    avgMapSeconds: 0,
    deaths: 0,
    levelUps: 0,
    events: [],
  });
  const [drops, setDrops] = useState<PriceCheckResult[]>([]);
  const [exPerDiv, setExPerDiv] = useState(45);
  const [savedSessions, setSavedSessions] = useState<SavedSession[]>(() => loadSavedSessions());

  const waystoneRegex = useMemo(
    () =>
      buildWaystoneRegex({
        avoidIds,
        keepIds,
        minTier,
        minQuantity: minQty,
        minRarity,
        customAvoid,
      }),
    [avoidIds, customAvoid, keepIds, minQty, minRarity, minTier]
  );

  const gearRegex = useMemo(
    () => buildGearRegex({ selectedIds: gearIds, matchMode: gearMode, customTerm: customGear }),
    [customGear, gearIds, gearMode]
  );

  // Sync generated regexes into localStorage so the F6 Cheat-Sheet overlay always has the latest
  useEffect(() => {
    try {
      window.localStorage.setItem(
        REGEX_STORAGE_KEY,
        JSON.stringify({
          waystoneRegex: waystoneRegex.regex,
          gearRegex: gearRegex.regex,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore
    }
  }, [gearRegex.regex, waystoneRegex.regex]);

  // Connect to Electron tracker & overlay state
  useEffect(() => {
    void window.poe2Api?.cheatsheet?.getState().then((res) => {
      if (res.ok && res.data) setOverlayVisible(res.data.visible);
    });
    void window.poe2Api?.tracker?.getState().then((res) => {
      if (res.ok && res.data) setTracker(res.data);
    });
    void window.poe2Api?.price?.getHistory().then((res) => {
      if (res.ok && res.data) setDrops(res.data);
    });
    const unsub = window.poe2Api?.tracker?.onUpdate((next) => setTracker(next));
    return () => unsub?.();
  }, []);

  // Tick elapsed timer smoothly while tracker runs
  useEffect(() => {
    if (!tracker.running) return;
    const id = window.setInterval(() => {
      void window.poe2Api?.tracker?.getState().then((res) => {
        if (res.ok && res.data) setTracker(res.data);
      });
      void window.poe2Api?.price?.getHistory().then((res) => {
        if (res.ok && res.data) setDrops(res.data);
      });
    }, 3000);
    return () => window.clearInterval(id);
  }, [tracker.running]);

  const sessionDropsTotalEx = useMemo(() => {
    const startMs = tracker.startedAt ? Date.parse(tracker.startedAt) : 0;
    const filtered = startMs
      ? drops.filter((d) => Date.parse(d.checkedAt) >= startMs)
      : drops;
    return filtered.reduce((sum, d) => sum + estimateExaltedFromPrice(d, exPerDiv), 0);
  }, [drops, exPerDiv, tracker.startedAt]);

  const hours = Math.max(tracker.elapsedSeconds / 3600, 1 / 60);
  const exaltedPerHour = tracker.elapsedSeconds > 0 ? Math.round(sessionDropsTotalEx / hours) : 0;
  const divinePerHour = tracker.elapsedSeconds > 0 ? Number((exaltedPerHour / Math.max(1, exPerDiv)).toFixed(2)) : 0;

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const copyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // ignore
    }
  };

  const handleToggleOverlay = async () => {
    if (!window.poe2Api?.cheatsheet?.toggle) return;
    const res = await window.poe2Api.cheatsheet.toggle();
    if (res.ok && res.data) setOverlayVisible(res.data.visible);
  };

  const handleSaveSession = () => {
    if (tracker.elapsedSeconds < 10) return;
    const entry: SavedSession = {
      id: `sess-${Date.now()}`,
      endedAt: new Date().toISOString(),
      elapsedSeconds: tracker.elapsedSeconds,
      mapsCompleted: tracker.mapsCompleted,
      deaths: tracker.deaths,
      totalExalted: Math.round(sessionDropsTotalEx),
      exaltedPerHour,
    };
    const next = [entry, ...savedSessions].slice(0, 20);
    setSavedSessions(next);
    try {
      window.localStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-poe-gold/40 bg-poe-gold/10 text-poe-goldBright">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Herramientas In-Game</h2>
            <p className="text-xs text-zinc-400">
              Generador de Regex, Cheat-Sheet Overlay (F6) y Session Tracker ToS-safe vía <code className="text-zinc-300">Client.txt</code>.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleToggleOverlay()}
          disabled={!window.poe2Api?.cheatsheet}
          title={window.poe2Api?.cheatsheet ? 'Mostrar u ocultar el Cheat-Sheet flotante (atajo global F6)' : 'Disponible en la app de escritorio Electron'}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
            overlayVisible
              ? 'border-poe-gold bg-poe-gold/20 text-poe-goldBright'
              : 'border-poe-border bg-poe-bg text-zinc-200 hover:border-poe-gold/60'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          {overlayVisible ? 'Ocultar Cheat-Sheet (F6)' : 'Abrir Cheat-Sheet (F6)'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('regex')}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            tab === 'regex'
              ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
              : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Search className="h-4 w-4" />
          Generador de Regex
        </button>
        <button
          type="button"
          onClick={() => setTab('tracker')}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            tab === 'tracker'
              ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
              : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Activity className="h-4 w-4" />
          Session Tracker (Div/h)
        </button>
        <button
          type="button"
          onClick={() => setTab('perf')}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            tab === 'perf'
              ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
              : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Gauge className="h-4 w-4" />
          Optimización PC / FPS
        </button>
      </div>

      {tab === 'perf' && <PerformanceOptimizerPanel />}

      {tab === 'regex' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Waystone Regex */}
          <div className="space-y-3 rounded-xl border border-poe-border bg-poe-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-amber-300">Regex de Waystones (Mapas)</h3>
              <button
                type="button"
                onClick={() => setAvoidIds(getRecommendedDangerModsForBuild(currentBuild))}
                className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20"
              >
                <Sparkles className="h-3 w-3" />
                Auto-ajustar a mi build
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="space-y-1">
                <span className="text-zinc-400">Tier mín.</span>
                <input
                  type="number"
                  min={0}
                  max={16}
                  value={minTier}
                  onChange={(e) => setMinTier(Number(e.target.value) || 0)}
                  className="w-full rounded border border-poe-border bg-poe-bg px-2 py-1 font-mono text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Quantity mín.%</span>
                <input
                  type="number"
                  min={0}
                  max={150}
                  step={10}
                  value={minQty}
                  onChange={(e) => setMinQty(Number(e.target.value) || 0)}
                  className="w-full rounded border border-poe-border bg-poe-bg px-2 py-1 font-mono text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Rarity mín.%</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  step={10}
                  value={minRarity}
                  onChange={(e) => setMinRarity(Number(e.target.value) || 0)}
                  className="w-full rounded border border-poe-border bg-poe-bg px-2 py-1 font-mono text-zinc-100"
                />
              </label>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-red-300">
                Evitar mods peligrosos
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WAYSTONE_DANGER_MODS.map((m) => {
                  const active = avoidIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      title={m.hint}
                      onClick={() => toggleId(avoidIds, m.id, setAvoidIds)}
                      className={`rounded border px-2 py-1 text-[11px] transition ${
                        active
                          ? 'border-red-500/60 bg-red-500/20 text-red-200'
                          : 'border-poe-border bg-poe-bg text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Buscar mods buenos
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WAYSTONE_GOOD_MODS.map((m) => {
                  const active = keepIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleId(keepIds, m.id, setKeepIds)}
                      className={`rounded border px-2 py-1 text-[11px] transition ${
                        active
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                          : 'border-poe-border bg-poe-bg text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <input
              type="text"
              value={customAvoid}
              onChange={(e) => setCustomAvoid(e.target.value)}
              placeholder="Evitar texto extra (opcional, ej: burning ground)"
              className="w-full rounded border border-poe-border bg-poe-bg px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600"
            />

            <div className="rounded-lg border border-poe-gold/35 bg-poe-bg p-3">
              <div className="mb-1.5 flex items-center justify-between text-[10px]">
                <span className={waystoneRegex.truncated ? 'font-semibold text-red-400' : 'text-zinc-400'}>
                  {waystoneRegex.length} / {POE2_SEARCH_MAX_CHARS} chars
                  {waystoneRegex.truncated ? ' (excede límite de PoE2)' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('ws', waystoneRegex.regex)}
                  className="inline-flex items-center gap-1 rounded border border-poe-gold/50 bg-poe-gold/15 px-2.5 py-1 font-semibold text-poe-goldBright hover:bg-poe-gold/25"
                >
                  {copiedKey === 'ws' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'ws' ? 'Copiado' : 'Copiar Regex'}
                </button>
              </div>
              <code className="block break-all font-mono text-[11px] text-amber-200">
                {waystoneRegex.regex || '—'}
              </code>
            </div>
          </div>

          {/* Gear / Vendor Regex */}
          <div className="space-y-3 rounded-xl border border-poe-border bg-poe-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-sky-300">Regex de Equipo / Vendors / Stash</h3>
              <button
                type="button"
                onClick={() => setGearIds(getRecommendedGearModsForBuild(currentBuild))}
                className="inline-flex items-center gap-1 rounded border border-sky-500/35 bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/20"
              >
                <Sparkles className="h-3 w-3" />
                Preset según mi build
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              <span className="text-zinc-400">Coincidencia:</span>
              <button
                type="button"
                onClick={() => setGearMode('any')}
                className={`rounded border px-2 py-0.5 ${gearMode === 'any' ? 'border-sky-400 bg-sky-500/20 text-sky-200' : 'border-poe-border bg-poe-bg text-zinc-400'}`}
              >
                Cualquiera (OR)
              </button>
              <button
                type="button"
                onClick={() => setGearMode('all')}
                className={`rounded border px-2 py-0.5 ${gearMode === 'all' ? 'border-sky-400 bg-sky-500/20 text-sky-200' : 'border-poe-border bg-poe-bg text-zinc-400'}`}
              >
                Todos (AND)
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {GEAR_REGEX_MODS.map((m) => {
                const active = gearIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.hint}
                    onClick={() => toggleId(gearIds, m.id, setGearIds)}
                    className={`rounded border px-2 py-1 text-[11px] transition ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                        : 'border-poe-border bg-poe-bg text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              value={customGear}
              onChange={(e) => setCustomGear(e.target.value)}
              placeholder="Término extra (ej: amethyst ring, +3 to level)"
              className="w-full rounded border border-poe-border bg-poe-bg px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600"
            />

            <div className="rounded-lg border border-sky-500/35 bg-poe-bg p-3">
              <div className="mb-1.5 flex items-center justify-between text-[10px]">
                <span className={gearRegex.truncated ? 'font-semibold text-red-400' : 'text-zinc-400'}>
                  {gearRegex.length} / {POE2_SEARCH_MAX_CHARS} chars
                  {gearRegex.truncated ? ' (excede límite de PoE2)' : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('gear', gearRegex.regex)}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  {copiedKey === 'gear' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'gear' ? 'Copiado' : 'Copiar Regex'}
                </button>
              </div>
              <code className="block break-all font-mono text-[11px] text-sky-200">
                {gearRegex.regex || '—'}
              </code>
            </div>

            <p className="text-[11px] text-zinc-500">
              Ambos regex se sincronizan automáticamente con el <strong className="text-zinc-300">Cheat-Sheet Overlay (F6)</strong> para copiarlos sin salir del juego.
            </p>
          </div>
        </div>
      )}

      {tab === 'tracker' && (
        <div className="space-y-4">
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-poe-border bg-poe-panel p-4">
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Archivo Client.txt (solo lectura local, 100% ToS-safe)
              </div>
              <div className="mt-0.5 truncate font-mono text-xs text-zinc-300">
                {tracker.logPath ?? 'No detectado automáticamente — selecciona tu Client.txt'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>1 Div =</span>
                <input
                  type="number"
                  min={1}
                  value={exPerDiv}
                  onChange={(e) => setExPerDiv(Math.max(1, Number(e.target.value) || 45))}
                  className="w-14 rounded border border-poe-border bg-poe-bg px-1.5 py-1 font-mono text-xs text-zinc-100"
                />
                <span>Ex</span>
              </label>

              <button
                type="button"
                disabled={!window.poe2Api?.tracker}
                onClick={() =>
                  void window.poe2Api?.tracker?.pickLogFile().then((r) => {
                    if (r.ok && r.data) setTracker(r.data);
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2.5 py-1.5 text-xs text-zinc-200 hover:border-zinc-500 disabled:opacity-40"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Elegir log
              </button>

              {tracker.running ? (
                <button
                  type="button"
                  onClick={() =>
                    void window.poe2Api?.tracker?.stop().then((r) => {
                      if (r.ok && r.data) setTracker(r.data);
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 border border-amber-500/40"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pausar
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!window.poe2Api?.tracker}
                  onClick={() =>
                    void window.poe2Api?.tracker?.start().then((r) => {
                      if (r.ok && r.data) setTracker(r.data);
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 border border-emerald-500/45 disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" />
                  Iniciar sesión
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveSession}
                disabled={tracker.elapsedSeconds < 10}
                className="rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-200 disabled:opacity-40"
              >
                Guardar run
              </button>

              <button
                type="button"
                disabled={!window.poe2Api?.tracker}
                onClick={() =>
                  void window.poe2Api?.tracker?.reset().then((r) => {
                    if (r.ok && r.data) setTracker(r.data);
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          {!window.poe2Api?.tracker && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              La lectura en vivo de <code>Client.txt</code> funciona en la app de escritorio (Electron). En modo navegador puedes usar igualmente el Generador de Regex y el Simulador de Crafteo.
            </div>
          )}

          {/* Live KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-poe-gold/40 bg-poe-panel p-4">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <Coins className="h-3.5 w-3.5 text-poe-gold" />
                Divine / hora
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-poe-goldBright">
                {divinePerHour}
              </div>
              <div className="text-[10px] text-zinc-400">{exaltedPerHour} Ex/h · {Math.round(sessionDropsTotalEx)} Ex drops</div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <Clock className="h-3.5 w-3.5 text-sky-400" />
                Tiempo
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-zinc-100">
                {fmtTime(tracker.elapsedSeconds)}
              </div>
              <div className="text-[10px] text-zinc-400">
                {tracker.running ? 'En curso' : 'Detenido'}
              </div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <Layers className="h-3.5 w-3.5 text-emerald-400" />
                Mapas
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {tracker.mapsCompleted}
              </div>
              <div className="text-[10px] text-zinc-400">
                Media: {tracker.avgMapSeconds > 0 ? fmtTime(tracker.avgMapSeconds) : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <Skull className="h-3.5 w-3.5 text-red-400" />
                Muertes
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-red-300">
                {tracker.deaths}
              </div>
              <div className="text-[10px] text-zinc-400">+{tracker.levelUps} lvl up</div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <MapPin className="h-3.5 w-3.5 text-amber-300" />
                Área actual
              </div>
              <div className="mt-1 truncate text-sm font-semibold text-zinc-100">
                {tracker.currentArea ?? '—'}
              </div>
              <div className="text-[10px] text-zinc-500">Desde Price Overlay + log</div>
            </div>
          </div>

          {/* Events & Saved runs */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Timeline de sesión
              </h4>
              {tracker.events.length === 0 ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  Pulsa «Iniciar sesión» y juega: aquí aparecerán entradas de mapas, muertes y subidas de nivel.
                </p>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                  {tracker.events.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded bg-poe-bg px-2.5 py-1.5">
                      <span className={ev.kind === 'death' ? 'text-red-300' : ev.kind === 'level_up' ? 'text-emerald-300' : 'text-zinc-200'}>
                        {ev.label}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Sesiones guardadas ({savedSessions.length})
              </h4>
              {savedSessions.length === 0 ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  Guarda una run para comparar tu profit entre estrategias de farm.
                </p>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                  {savedSessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded bg-poe-bg px-2.5 py-1.5">
                      <span className="text-zinc-300">
                        {s.mapsCompleted} mapas · {fmtTime(s.elapsedSeconds)} · {s.deaths} muerte(s)
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-poe-goldBright">
                        {s.exaltedPerHour} Ex/h
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
