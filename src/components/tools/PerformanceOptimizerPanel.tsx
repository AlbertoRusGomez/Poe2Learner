import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Flame,
  FolderOpen,
  Gauge,
  HardDrive,
  Loader2,
  MemoryStick,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SETTING_METADATA,
  buildPerformancePresets,
  classifyHardwareTier,
  type PerformancePresetId,
} from '@/core/tools/performancePresets';
import { useBuildStore } from '@/store/useBuildStore';
import type { PerformanceEnvironmentDto } from '@/types/ipc';

function fmtCacheSize(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`;
}

export function PerformanceOptimizerPanel() {
  const currentBuild = useBuildStore((s) => s.currentBuild);
  const [env, setEnv] = useState<PerformanceEnvironmentDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<PerformancePresetId>('auto');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isElectron = Boolean(window.poe2Api?.perf);

  const detect = useCallback(async (customPath?: string | null) => {
    if (!window.poe2Api?.perf) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await window.poe2Api.perf.detect(customPath);
      if (res.ok && res.data) {
        setEnv(res.data);
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'No se pudo analizar el equipo.' });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void detect();
  }, [detect]);

  const tierInfo = useMemo(
    () => (env ? classifyHardwareTier(env.hardware) : null),
    [env]
  );

  const presetBundle = useMemo(
    () =>
      env
        ? buildPerformancePresets(env.hardware, env.config.settings, currentBuild)
        : null,
    [currentBuild, env]
  );

  const activePreset = useMemo(() => {
    if (!presetBundle) return null;
    return (
      presetBundle.presets.find((p) => p.id === selectedPreset) ?? presetBundle.presets[0]
    );
  }, [presetBundle, selectedPreset]);

  const diffRows = useMemo(() => {
    if (!env || !activePreset) return [];
    return Object.entries(activePreset.settings).map(([key, nextVal]) => {
      const currentVal = env.config.settings[key] ?? '—';
      const changed = currentVal.toLowerCase() !== nextVal.toLowerCase();
      return {
        key,
        meta: SETTING_METADATA[key] ?? {
          key,
          label: key,
          impact: 'fps' as const,
          hint: '',
        },
        currentVal,
        nextVal,
        changed,
      };
    });
  }, [activePreset, env]);

  const changedCount = diffRows.filter((r) => r.changed).length;

  const handleApply = async () => {
    if (!env?.config.configPath || !activePreset || !window.poe2Api?.perf) return;
    setApplying(true);
    setStatusMsg(null);
    try {
      const res = await window.poe2Api.perf.applySettings({
        configPath: env.config.configPath,
        settings: activePreset.settings,
      });
      if (res.ok && res.data) {
        setEnv(res.data.env);
        setStatusMsg({
          ok: true,
          text: `Aplicados ${res.data.updatedKeys.length} ajustes en poe2_production_Config.ini. Copia de seguridad original guardada. Inicia o reinicia PoE2 para ver el efecto.`,
        });
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'Error al aplicar la configuración.' });
      }
    } finally {
      setApplying(false);
    }
  };

  const handleRestore = async () => {
    if (!env?.config.configPath || !window.poe2Api?.perf) return;
    setApplying(true);
    setStatusMsg(null);
    try {
      const res = await window.poe2Api.perf.restoreBackup(env.config.configPath);
      if (res.ok && res.data) {
        setEnv(res.data);
        setStatusMsg({
          ok: true,
          text: 'Copia de seguridad original restaurada correctamente.',
        });
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'No se pudo restaurar la copia.' });
      }
    } finally {
      setApplying(false);
    }
  };

  const handleClearCache = async () => {
    if (!window.poe2Api?.perf) return;
    setApplying(true);
    setStatusMsg(null);
    try {
      const res = await window.poe2Api.perf.clearShaderCache(env?.config.configPath);
      if (res.ok && res.data) {
        setEnv(res.data.env);
        setStatusMsg({
          ok: true,
          text:
            res.data.freedMb > 0
              ? `Caché limpiada: ${fmtCacheSize(res.data.freedMb)} liberados (${res.data.removedDirs.join(', ')})${res.data.skippedLocked ? ` · ${res.data.skippedLocked} archivo(s) en uso omitidos` : ''}. El primer mapa recompilará shaders unos segundos.`
              : 'No se liberaron archivos (o todos estaban en uso).',
        });
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'Error al limpiar caché de shaders.' });
      }
    } finally {
      setApplying(false);
    }
  };

  if (!isElectron) {
    return (
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-5 text-xs text-amber-200">
        La detección de hardware (CPU/GPU/VRAM/RAM) y la edición segura de{' '}
        <code>poe2_production_Config.ini</code> solo están disponibles en la app de escritorio (Electron).
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Hardware detection cards */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-poe-goldBright" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Hardware detectado y diagnóstico de PoE2
            </h3>
            {tierInfo && (
              <span className="rounded border border-poe-gold/40 bg-poe-gold/10 px-2 py-0.5 text-[10px] font-semibold text-poe-goldBright">
                {tierInfo.label}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void detect(env?.config.configPath)}
            className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 disabled:opacity-40"
          >
            {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
            Re-analizar PC
          </button>
        </div>

        {env ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <Cpu className="h-3.5 w-3.5 text-sky-400" />
                CPU
              </div>
              <div className="mt-1 truncate text-xs font-semibold text-zinc-100" title={env.hardware.cpuModel}>
                {env.hardware.cpuModel}
              </div>
              <div className="text-[10px] text-zinc-400">
                {env.hardware.cpuCores} núcleos · {env.hardware.cpuThreads} hilos
              </div>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                GPU
              </div>
              <div className="mt-1 truncate text-xs font-semibold text-zinc-100" title={env.hardware.gpuName}>
                {env.hardware.gpuName}
              </div>
              <div className="text-[10px] text-zinc-400">
                {env.hardware.vramGb ? `${env.hardware.vramGb} GB VRAM (${env.hardware.vramSource})` : 'VRAM desconocida'}
              </div>
            </div>

            <div className={`rounded-lg border p-3 ${env.hardware.ramUsedPct >= 85 ? 'border-red-500/45 bg-red-950/20' : 'border-poe-border bg-poe-bg'}`}>
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <MemoryStick className="h-3.5 w-3.5 text-emerald-400" />
                RAM
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-zinc-100">
                {env.hardware.totalRamGb} GB{' '}
                <span className={env.hardware.ramUsedPct >= 85 ? 'text-xs text-red-300' : 'text-xs text-zinc-400'}>
                  ({env.hardware.ramUsedPct}% en uso)
                </span>
              </div>
              <div className="text-[10px] text-zinc-400">{env.hardware.freeRamGb} GB libres ahora</div>
            </div>

            <div className={`rounded-lg border p-3 ${env.config.shaderCacheMb >= 10240 ? 'border-amber-500/45 bg-amber-950/20' : 'border-poe-border bg-poe-bg'}`}>
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
                <HardDrive className="h-3.5 w-3.5 text-purple-400" />
                Shader Cache
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-zinc-100">
                {fmtCacheSize(env.config.shaderCacheMb)}
              </div>
              <button
                type="button"
                disabled={applying || env.config.gameRunning || env.config.shaderCacheMb === 0}
                onClick={() => void handleClearCache()}
                className="mt-1 inline-flex items-center gap-1 text-[10px] text-purple-300 hover:underline disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                Limpiar cachés ({env.config.cacheLocations.length})
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 py-4 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Detectando hardware y poe2_production_Config.ini...
          </div>
        )}

        {env?.config.gameRunning && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>Path of Exile 2 está abierto.</strong> Cierra el juego antes de pulsar Aplicar, porque PoE2 sobrescribe su archivo <code>.ini</code> al cerrarse.
            </span>
          </div>
        )}

        {presetBundle && presetBundle.heavySkills.length > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              Tu build actual usa habilidades pesadas en partículas ({presetBundle.heavySkills.join(', ')}). Activar <strong>Dynamic Particle Culling</strong> y bajar <strong>Bloom / Screen-Space</strong> evita las caídas a 25–30 FPS.
            </span>
          </div>
        )}

        {env && env.config.cacheLocations.length > 0 && (
          <div className="mt-3 rounded-lg border border-purple-500/30 bg-purple-950/15 px-3.5 py-2.5 text-[11px]">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-purple-200">
                Desglose de cachés de shaders ({fmtCacheSize(env.config.shaderCacheMb)})
              </span>
              <span className="text-[10px] text-zinc-400">
                Consejo NVIDIA: en Panel de control NVIDIA → <em>Shader Cache Size</em> pon <strong>10 GB</strong> para evitar cachés gigantes de parches viejos.
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {env.config.cacheLocations.map((loc) => (
                <span
                  key={loc.id}
                  title={loc.path}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                    loc.sizeMb >= 10240
                      ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                      : 'border-poe-border bg-poe-bg text-zinc-300'
                  }`}
                >
                  {loc.label}: {fmtCacheSize(loc.sizeMb)}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Config path bar */}
        {env && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-poe-border/70 bg-poe-bg px-3 py-2 text-[11px]">
            <div className="min-w-0 truncate font-mono text-zinc-400">
              {env.config.configPath ?? 'No se detectó poe2_production_Config.ini'}
            </div>
            <button
              type="button"
              onClick={() =>
                void window.poe2Api?.perf?.pickConfig().then((res) => {
                  if (res.ok && res.data) setEnv(res.data);
                })
              }
              className="inline-flex shrink-0 items-center gap-1 rounded border border-poe-border bg-poe-panel px-2 py-1 text-zinc-300 hover:border-zinc-500"
            >
              <FolderOpen className="h-3 w-3" />
              Elegir INI
            </button>
          </div>
        )}
      </div>

      {/* Presets */}
      {presetBundle && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {presetBundle.presets.map((preset) => {
            const active = selectedPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedPreset(preset.id)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-poe-gold/70 bg-poe-gold/10'
                    : 'border-poe-border bg-poe-panel hover:border-zinc-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold ${active ? 'text-poe-goldBright' : 'text-zinc-100'}`}>
                    {preset.label}
                  </span>
                  {preset.id === 'auto' && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-px text-[9px] font-semibold uppercase text-emerald-300">
                      Auto
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-zinc-400">{preset.subtitle}</p>
                <div className="mt-2 font-mono text-[10px] text-sky-300">{preset.targetFps}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Diff preview + Apply / Restore */}
      {env && activePreset && (
        <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-zinc-100">
                Cambios propuestos: <span className="text-poe-goldBright">{activePreset.label}</span>
              </h4>
              <p className="text-[11px] text-zinc-400">
                {changedCount > 0
                  ? `${changedCount} ajuste(s) cambiarán en tu poe2_production_Config.ini (se guarda copia de seguridad automática antes de modificar nada).`
                  : 'Tu configuración actual ya coincide con este preset.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {env.config.hasBackup && (
                <button
                  type="button"
                  disabled={applying || env.config.gameRunning || !env.config.configPath}
                  onClick={() => void handleRestore()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-600 bg-poe-bg px-3 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-400 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar original
                </button>
              )}
              <button
                type="button"
                disabled={applying || env.config.gameRunning || !env.config.configPath || changedCount === 0}
                onClick={() => void handleApply()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:cursor-not-allowed disabled:opacity-45"
              >
                {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Aplicar configuración ({changedCount})
              </button>
            </div>
          </div>

          {statusMsg && (
            <div
              className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                statusMsg.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-poe-border text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2 pr-3">Ajuste</th>
                  <th className="py-2 pr-3">Impacto</th>
                  <th className="py-2 pr-3">Actual</th>
                  <th className="py-2 pr-3">Nuevo</th>
                  <th className="py-2">Por qué importa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-poe-border/50">
                {diffRows.map((row) => (
                  <tr key={row.key} className={row.changed ? 'bg-poe-gold/5' : 'opacity-60'}>
                    <td className="py-2 pr-3">
                      <div className="font-medium text-zinc-200">{row.meta.label}</div>
                      <div className="font-mono text-[10px] text-zinc-500">{row.key}</div>
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          row.meta.impact === 'ram'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : row.meta.impact === 'clarity'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {row.meta.impact}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-zinc-400">{row.currentVal}</td>
                    <td className="py-2 pr-3 font-mono">
                      {row.changed ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                          <ArrowRight className="h-3 w-3 text-zinc-500" />
                          {row.nextVal}
                        </span>
                      ) : (
                        <span className="text-zinc-500">Igual</span>
                      )}
                    </td>
                    <td className="py-2 text-[11px] text-zinc-400">{row.meta.hint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
