import {
  ArrowDown,
  ArrowUp,
  Database,
  GitCompare,
  Minus,
  Upload,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import { compareBuilds } from '@/core/optimizer/buildComparator';
import { parseBuildJson } from '@/core/parser/buildParser';
import { useBuildStore } from '@/store/useBuildStore';
import type { ActiveWeaponSet, CharacterBuild, ItemRarity } from '@/types';

interface ComparisonPanelProps {
  currentBuild: CharacterBuild;
  activeWeaponSet: ActiveWeaponSet;
}

const RARITY_TEXT: Record<ItemRarity, string> = {
  unique: 'text-[#e38642]',
  rare: 'text-poe-rare',
  magic: 'text-poe-magic',
  normal: 'text-poe-normal',
};

function DeltaPill({ value, unit = '' }: { value: number; unit?: string }) {
  if (value === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-400">
        <Minus className="h-3 w-3" />0{unit}
      </span>
    );
  }
  const positive = value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
        positive
          ? 'bg-emerald-500/15 text-emerald-300'
          : 'bg-red-500/15 text-red-300'
      }`}
    >
      {positive ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
      {positive ? `+${value.toLocaleString()}` : value.toLocaleString()}
      {unit}
    </span>
  );
}

export function ComparisonPanel({
  currentBuild,
  activeWeaponSet,
}: ComparisonPanelProps) {
  const savedBuilds = useBuildStore((state) => state.savedBuilds);
  const [targetBuild, setTargetBuild] = useState<CharacterBuild | null>(null);
  const [jsonInput, setJsonInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const otherSavedBuilds = useMemo(
    () => savedBuilds.filter((b) => b.id !== currentBuild.id),
    [savedBuilds, currentBuild.id]
  );

  const comparison = useMemo(() => {
    if (!targetBuild) return null;
    return compareBuilds(currentBuild, targetBuild, activeWeaponSet);
  }, [activeWeaponSet, currentBuild, targetBuild]);

  const handleLoadSaved = async (id: string) => {
    const api = window.poe2Api;
    if (!api) return;
    setError(null);
    setLoadingId(id);
    try {
      const res = await api.builds.get(id);
      if (!res.ok || !res.data) {
        throw new Error(res.error ?? 'No se pudo cargar la build guardada.');
      }
      setTargetBuild(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar la build.');
    } finally {
      setLoadingId(null);
    }
  };

  const handleParseJson = (rawText: string) => {
    setError(null);
    try {
      const { build } = parseBuildJson(rawText);
      setTargetBuild(build);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON de build inválido.');
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const text = await file.text();
    setJsonInput(text);
    handleParseJson(text);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex items-center gap-2 text-poe-gold">
          <GitCompare className="h-4 w-4" />
          <h3 className="text-sm font-semibold uppercase tracking-wider">
            Comparar con otra build
          </h3>
        </div>
        <p className="text-xs text-zinc-400">
          Compara tu build activa (<strong className="text-zinc-200">{currentBuild.name}</strong>) frente a otra build guardada en SQLite o pegando un JSON. Un valor verde positivo indica que la build objetivo es superior.
        </p>

        {otherSavedBuilds.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <Database className="h-3.5 w-3.5" />
              Builds guardadas
            </div>
            <div className="flex flex-wrap gap-2">
              {otherSavedBuilds.map((saved) => {
                const isSelected = targetBuild?.id === saved.id;
                return (
                  <button
                    key={saved.id}
                    type="button"
                    disabled={loadingId === saved.id}
                    onClick={() => void handleLoadSaved(saved.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                      isSelected
                        ? 'border-poe-gold bg-poe-gold/15 text-poe-goldBright'
                        : 'border-poe-border bg-poe-bg text-zinc-300 hover:border-zinc-500'
                    }`}
                  >
                    {saved.name}{' '}
                    <span className="text-zinc-500">
                      (Lvl {saved.level} {saved.ascendancy ?? saved.class})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="optimizer-compare-json"
              className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500"
            >
              O pega / carga un JSON de build
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-poe-gold/60 hover:text-poe-goldBright">
              <Upload className="h-3.5 w-3.5" />
              Cargar archivo .json
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>
          </div>
          <textarea
            id="optimizer-compare-json"
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            rows={4}
            placeholder='{"name": "Otra Build", "class": "Shadow", ...}'
            className="w-full rounded-lg border border-poe-border bg-poe-bg p-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-poe-gold focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleParseJson(jsonInput)}
              disabled={!jsonInput.trim()}
              className="rounded-lg bg-poe-gold px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:cursor-not-allowed disabled:opacity-40"
            >
              Comparar JSON
            </button>
            {targetBuild && (
              <button
                type="button"
                onClick={() => {
                  setTargetBuild(null);
                  setError(null);
                }}
                className="rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-500"
              >
                Limpiar comparación
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}
      </div>

      {comparison && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                Score medio
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-zinc-100">
                  {comparison.currentOverallScore} → {comparison.otherOverallScore}
                </span>
                <DeltaPill value={comparison.overallScoreDelta} />
              </div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                Nivel / Clase
              </div>
              <div className="mt-1 text-xs text-zinc-300">
                <div>
                  Actual: Lvl {comparison.currentLevel} {comparison.currentClass}
                </div>
                <div className="text-poe-goldBright">
                  Objetivo: Lvl {comparison.otherLevel} {comparison.otherClass}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                Nodos de Pasivas
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-zinc-100">
                  {comparison.currentPassives} → {comparison.otherPassives}
                </span>
                <DeltaPill value={comparison.passivesDelta} />
              </div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
              <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                Grupos de Gemas
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-lg font-bold text-zinc-100">
                  {comparison.currentSkills} → {comparison.otherSkills}
                </span>
                <DeltaPill value={comparison.skillsDelta} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-poe-gold">
                Diferencia de Stats
              </h4>
              <div className="space-y-2">
                {comparison.statDeltas.map((d) => (
                  <div
                    key={d.key}
                    className="flex items-center justify-between gap-3 rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs"
                  >
                    <span className="text-zinc-300">{d.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-zinc-400">
                        {d.current.toLocaleString()}
                        {d.unit ?? ''} →{' '}
                        <strong className="text-zinc-100">
                          {d.other.toLocaleString()}
                          {d.unit ?? ''}
                        </strong>
                      </span>
                      <DeltaPill value={d.delta} unit={d.unit} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-poe-gold">
                Diferencia de Resistencias
              </h4>
              <div className="space-y-2">
                {comparison.resistanceDeltas.map((d) => (
                  <div
                    key={d.key}
                    className="flex items-center justify-between gap-3 rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs"
                  >
                    <span className="text-zinc-300">{d.label}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-zinc-400">
                        {d.current}% → <strong className="text-zinc-100">{d.other}%</strong>
                      </span>
                      <DeltaPill value={d.delta} unit="%" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-poe-gold">
              Comparación por Slot (SET {activeWeaponSet === 1 ? 'I' : activeWeaponSet === 2 ? 'II' : 'III'})
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-poe-border text-[11px] uppercase tracking-wider text-zinc-500">
                    <th className="py-2 pr-3">Slot</th>
                    <th className="py-2 pr-3">{comparison.currentBuildName}</th>
                    <th className="py-2 pr-3">{comparison.otherBuildName}</th>
                    <th className="py-2 pr-3 text-right">Score</th>
                    <th className="py-2 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-poe-border/60">
                  {comparison.slots.map((row) => (
                    <tr key={row.slot} className="hover:bg-poe-bg/60">
                      <td className="py-2.5 pr-3 font-medium text-zinc-300">
                        {SLOT_LABELS[row.slot]}
                      </td>
                      <td
                        className={`py-2.5 pr-3 ${
                          row.currentRarity ? RARITY_TEXT[row.currentRarity] : 'text-zinc-500'
                        }`}
                      >
                        {row.currentItemName ?? (row.currentExcluded ? '2H ocupado' : 'Vacío')}
                      </td>
                      <td
                        className={`py-2.5 pr-3 ${
                          row.otherRarity ? RARITY_TEXT[row.otherRarity] : 'text-zinc-500'
                        }`}
                      >
                        {row.otherItemName ?? (row.otherExcluded ? '2H ocupado' : 'Vacío')}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono text-zinc-200">
                        {row.currentExcluded ? '—' : row.currentScore} →{' '}
                        {row.otherExcluded ? '—' : row.otherScore}
                      </td>
                      <td className="py-2.5 text-right">
                        {row.currentExcluded && row.otherExcluded ? (
                          <span className="text-[11px] text-zinc-600">—</span>
                        ) : (
                          <DeltaPill value={row.scoreDelta} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
