import {
  AlertTriangle,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { GemIcon } from '@/components/character/GemIcon';
import type { GemsAnalysis, IssueSeverity, PassiveTreeAnalysis } from '@/types';

interface PassiveAndGemsAuditPanelProps {
  passiveAnalysis: PassiveTreeAnalysis;
  gemsAnalysis: GemsAnalysis;
  isLoadingTree: boolean;
  onLoadGggTree: () => void;
}

const SEVERITY_STYLE: Record<IssueSeverity, string> = {
  high: 'border-red-500/35 bg-red-500/10 text-red-300',
  medium: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  low: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  info: 'border-zinc-700 bg-zinc-800/70 text-zinc-300',
};

function scoreColor(score: number): string {
  if (score >= 85) return 'text-emerald-300';
  if (score >= 70) return 'text-amber-300';
  return 'text-orange-300';
}

export function PassiveAndGemsAuditPanel({
  passiveAnalysis,
  gemsAnalysis,
  isLoadingTree,
  onLoadGggTree,
}: PassiveAndGemsAuditPanelProps) {
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {/* Passive Tree Audit */}
      <div className="flex flex-col rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-poe-gold" />
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
                Árbol de Pasivas
              </h3>
              <p className="text-[11px] text-zinc-400">
                {passiveAnalysis.enrichedWithGgg
                  ? 'Enriquecido con datos oficiales de GGG.'
                  : 'Vista básica (sin datos oficiales de GGG cargados aún).'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!passiveAnalysis.enrichedWithGgg && (
              <button
                type="button"
                disabled={isLoadingTree}
                onClick={onLoadGggTree}
                className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/40 bg-poe-gold/10 px-2.5 py-1 text-[11px] font-medium text-poe-goldBright transition hover:bg-poe-gold/20 disabled:opacity-50"
              >
                {isLoadingTree ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                Cargar GGG
              </button>
            )}
            <span className={`font-mono text-xl font-bold ${scoreColor(passiveAnalysis.score)}`}>
              {passiveAnalysis.score}
              <span className="text-xs font-normal text-zinc-500">/100</span>
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Total nodos</div>
            <div className="font-mono text-sm font-bold text-zinc-100">
              {passiveAnalysis.totalAllocated}
            </div>
          </div>
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Main / S1 / S2</div>
            <div className="font-mono text-xs font-semibold text-zinc-200">
              {passiveAnalysis.mainCount} / {passiveAnalysis.weaponSet1Count} /{' '}
              {passiveAnalysis.weaponSet2Count}
            </div>
          </div>
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Notables / KS</div>
            <div className="font-mono text-sm font-bold text-amber-200">
              {passiveAnalysis.notableCount} / {passiveAnalysis.keystoneCount}
            </div>
          </div>
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Joyas</div>
            <div className="font-mono text-sm font-bold text-emerald-300">
              {passiveAnalysis.socketedJewelCount}/{passiveAnalysis.jewelSocketCount}
            </div>
          </div>
        </div>

        {/* Attributes distribution */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-zinc-500">Atributos elegidos:</span>
          <span className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono text-rose-300">
            STR: {passiveAnalysis.attributeCounts.str}
          </span>
          <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300">
            DEX: {passiveAnalysis.attributeCounts.dex}
          </span>
          <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-sky-300">
            INT: {passiveAnalysis.attributeCounts.int}
          </span>
          {passiveAnalysis.enrichedWithGgg && (
            <span className="rounded border border-poe-gold/30 bg-poe-gold/10 px-2 py-0.5 font-mono text-poe-goldBright">
              Ascendencia: {passiveAnalysis.ascendancyCount}
            </span>
          )}
        </div>

        {/* Issues */}
        {passiveAnalysis.issues.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {passiveAnalysis.issues.map((issue, idx) => (
              <div
                key={`${issue.kind}-${idx}`}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${SEVERITY_STYLE[issue.severity]}`}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  <span className="font-semibold">{issue.title}</span>
                  <span className="block opacity-85">{issue.detail}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Keystones & Nearby unallocated */}
        {passiveAnalysis.enrichedWithGgg && (
          <div className="mt-3 space-y-2.5 border-t border-poe-border/70 pt-3 text-[11px]">
            {passiveAnalysis.keystones.length > 0 && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Keystones activas
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {passiveAnalysis.keystones.map((ks) => (
                    <span
                      key={ks.id}
                      title={ks.stats.join('\n')}
                      className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-200"
                    >
                      {ks.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {passiveAnalysis.nearbySuggestions.length > 0 && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Notables / Keystones cercanos sin asignar (1–2 nodos)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {passiveAnalysis.nearbySuggestions.slice(0, 8).map((n) => (
                    <span
                      key={n.id}
                      title={n.stats.join('\n')}
                      className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300"
                    >
                      {n.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Gems & Supports Audit */}
      <div className="flex flex-col rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-poe-gold" />
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
                Gemas y Soportes
              </h3>
              <p className="text-[11px] text-zinc-400">
                Nivel medio, enlaces de soporte y detección de duplicados.
              </p>
            </div>
          </div>

          <span className={`font-mono text-xl font-bold ${scoreColor(gemsAnalysis.score)}`}>
            {gemsAnalysis.score}
            <span className="text-xs font-normal text-zinc-500">/100</span>
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Activas</div>
            <div className="font-mono text-sm font-bold text-zinc-100">
              {gemsAnalysis.totalActiveSkills}
            </div>
          </div>
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Soportes</div>
            <div className="font-mono text-sm font-bold text-sky-300">
              {gemsAnalysis.totalSupports}
            </div>
          </div>
          <div className="rounded-lg border border-poe-border bg-poe-bg px-3 py-2">
            <div className="text-[10px] uppercase text-zinc-500">Nivel medio</div>
            <div className="font-mono text-sm font-bold text-poe-goldBright">
              Lv {gemsAnalysis.avgLevel}
            </div>
          </div>
        </div>

        {gemsAnalysis.issues.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {gemsAnalysis.issues.map((issue, idx) => (
              <div
                key={`${issue.kind}-${idx}`}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${SEVERITY_STYLE[issue.severity]}`}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  <span className="font-semibold">{issue.title}</span>
                  <span className="block opacity-85">{issue.detail}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {gemsAnalysis.groups.map((group, idx) => (
            <div
              key={`${group.name}-${idx}`}
              className="flex items-center justify-between gap-2.5 rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <GemIcon name={group.name} size="sm" className="h-6 w-6 rounded-md" />
                <div className="min-w-0">
                  <div className="truncate font-semibold text-zinc-100">{group.name}</div>
                  <div className="text-[10px] text-zinc-500">
                    Lv {group.level} · {group.supportCount} soporte(s)
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {group.issues.length > 0 && (
                  <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                    {group.issues[0].title}
                  </span>
                )}
                <span className={`font-mono text-xs font-bold ${scoreColor(group.score)}`}>
                  {group.score}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
