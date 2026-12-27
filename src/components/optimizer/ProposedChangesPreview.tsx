import {
  ArrowRight,
  Check,
  Copy,
  Download,
  GitBranch,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Shield,
} from 'lucide-react';
import { useState } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import { GemIcon } from '@/components/character/GemIcon';
import { ItemIcon } from '@/components/character/ItemIcon';
import {
  PassiveTreeModal,
  PassiveTreePreview,
} from '@/components/passive-tree/PassiveTreePreview';
import {
  downloadBuildFile,
  exportToNativeBuildJson,
} from '@/core/exporter/buildExporter';
import type { AppliedBuildPatch } from '@/core/optimizer/buildPatcher';
import type { PassiveTreeData } from '@/core/passive-tree/treeData';
import type { CharacterBuild, ItemRarity } from '@/types';

interface ProposedChangesPreviewProps {
  currentBuild: CharacterBuild;
  patch: AppliedBuildPatch;
  treeData: PassiveTreeData | null;
}

const RARITY_TITLE: Record<ItemRarity, string> = {
  unique: 'text-[#e38642]',
  rare: 'text-poe-rare',
  magic: 'text-poe-magic',
  normal: 'text-poe-normal',
};

const RARITY_BORDER: Record<ItemRarity, string> = {
  unique: 'border-poe-unique/60',
  rare: 'border-poe-rare/40',
  magic: 'border-poe-magic/50',
  normal: 'border-zinc-600',
};

export function ProposedChangesPreview({
  currentBuild,
  patch,
  treeData,
}: ProposedChangesPreviewProps) {
  const [treeViewMode, setTreeViewMode] = useState<'after' | 'before'>('after');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleExportBuild = () => {
    const fileName = downloadBuildFile(patch.proposedBuild, treeData, 'optimizada');
    setExportFeedback(`Archivo exportado: ${fileName}`);
    window.setTimeout(() => setExportFeedback(null), 4000);
  };

  const handleCopyJson = async () => {
    const payload = exportToNativeBuildJson(patch.proposedBuild, treeData, {
      nameSuffix: '(optimizada)',
    });
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setExportFeedback('No se pudo copiar al portapapeles.');
    }
  };

  const activePreviewBuild =
    treeViewMode === 'after' ? patch.proposedBuild : currentBuild;

  return (
    <div className="space-y-5">
      {/* Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-poe-gold/35 bg-poe-panel p-4">
        <div>
          <h4 className="text-sm font-semibold uppercase tracking-wider text-poe-goldBright">
            Vista Previa de la Build Optimizada
          </h4>
          <p className="mt-0.5 text-xs text-zinc-400">
            {patch.hasAnyChanges
              ? `${patch.equipmentDiffs.length} slot(s) de equipo · ${patch.skillDiffs.length} habilidad(es) · +${patch.addedNodes.length} / −${patch.removedNodes.length} nodos`
              : 'La IA no incluyó cambios estructurados en este informe. Puedes exportar la build actual o regenerar el análisis con IA.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar .build JSON'}
          </button>
          <button
            type="button"
            onClick={handleExportBuild}
            className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar .build
          </button>
        </div>
      </div>

      {exportFeedback && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
          {exportFeedback}
        </div>
      )}

      {/* 1. Equipment Diff Preview */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex items-center gap-2 text-poe-gold">
          <Shield className="h-4 w-4" />
          <h4 className="text-sm font-semibold uppercase tracking-wider">
            Equipo Propuesto ({patch.equipmentDiffs.length} cambios)
          </h4>
        </div>

        {patch.equipmentDiffs.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Sin cambios de equipo estructurados en esta propuesta.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {patch.equipmentDiffs.map((diff, idx) => {
              const after = diff.after;
              const before = diff.before;
              if (!after) return null;

              return (
                <div
                  key={`${diff.slot}-${idx}`}
                  className={`rounded-lg border bg-poe-bg p-3.5 text-xs ${RARITY_BORDER[after.rarity]}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <ItemIcon item={after} size="sm" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                            {SLOT_LABELS[diff.slot]}
                          </span>
                          <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-px text-[9px] font-semibold uppercase text-emerald-300">
                            {diff.action}
                          </span>
                        </div>
                        <div className={`truncate font-semibold ${RARITY_TITLE[after.rarity]}`}>
                          {before && before.name !== after.name ? (
                            <span className="inline-flex items-center gap-1">
                              <span className="text-zinc-500 line-through">{before.name}</span>
                              <ArrowRight className="h-3 w-3 text-zinc-500" />
                              <span>{after.name}</span>
                            </span>
                          ) : (
                            after.name
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {after.baseType} · iLvl {before?.ilvl ?? after.ilvl}
                          {before && before.ilvl !== after.ilvl ? ` → ${after.ilvl}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mod changes */}
                  <div className="mt-3 space-y-1 border-t border-poe-border/70 pt-2.5 text-[11px]">
                    {diff.removedPrefixes.map((m, i) => (
                      <div key={`rp-${i}`} className="flex items-start gap-1.5 text-red-300/90 line-through">
                        <Minus className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[P] {m}</span>
                      </div>
                    ))}
                    {diff.addedPrefixes.map((m, i) => (
                      <div key={`ap-${i}`} className="flex items-start gap-1.5 text-emerald-300">
                        <Plus className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[P] {m}</span>
                      </div>
                    ))}
                    {diff.removedSuffixes.map((m, i) => (
                      <div key={`rs-${i}`} className="flex items-start gap-1.5 text-red-300/90 line-through">
                        <Minus className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[S] {m}</span>
                      </div>
                    ))}
                    {diff.addedSuffixes.map((m, i) => (
                      <div key={`as-${i}`} className="flex items-start gap-1.5 text-emerald-300">
                        <Plus className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[S] {m}</span>
                      </div>
                    ))}
                    {diff.removedRunes.map((r, i) => (
                      <div key={`rr-${i}`} className="flex items-start gap-1.5 text-red-300/90 line-through">
                        <Minus className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[Runa] {r}</span>
                      </div>
                    ))}
                    {diff.addedRunes.map((r, i) => (
                      <div key={`ar-${i}`} className="flex items-start gap-1.5 text-emerald-300">
                        <Plus className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>[Runa] {r}</span>
                      </div>
                    ))}
                  </div>

                  {diff.reason && (
                    <p className="mt-2 border-t border-poe-border/50 pt-2 text-[11px] text-zinc-400">
                      {diff.reason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Skills & Supports Diff Preview */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex items-center gap-2 text-poe-gold">
          <Layers className="h-4 w-4" />
          <h4 className="text-sm font-semibold uppercase tracking-wider">
            Habilidades y Soportes Propuestos ({patch.skillDiffs.length} cambios)
          </h4>
        </div>

        {patch.skillDiffs.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Sin cambios de gemas estructurados en esta propuesta.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {patch.skillDiffs.map((diff, idx) => (
              <div
                key={`${diff.skillName}-${idx}`}
                className="rounded-lg border border-poe-border bg-poe-bg p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <GemIcon name={diff.skillName} size="md" />
                    <span className="font-semibold text-zinc-100">{diff.skillName}</span>
                  </div>
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-poe-goldBright">
                    Lv {diff.beforeLevel}
                    {diff.beforeLevel !== diff.afterLevel ? ` → ${diff.afterLevel}` : ''}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {diff.keptSupports.map((sup, i) => (
                    <span
                      key={`kept-${i}`}
                      className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-panel py-0.5 pl-1 pr-2 text-[11px] text-zinc-300"
                    >
                      <GemIcon name={sup} size="sm" />
                      {sup}
                    </span>
                  ))}
                  {diff.removedSupports.map((sup, i) => (
                    <span
                      key={`rem-${i}`}
                      className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 py-0.5 pl-1 pr-2 text-[11px] text-red-300 line-through"
                    >
                      <Minus className="h-3 w-3" />
                      {sup}
                    </span>
                  ))}
                  {diff.addedSupports.map((sup, i) => (
                    <span
                      key={`add-${i}`}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/45 bg-emerald-500/15 py-0.5 pl-1 pr-2 text-[11px] font-medium text-emerald-300"
                    >
                      <Plus className="h-3 w-3" />
                      <GemIcon name={sup} size="sm" />
                      {sup}
                    </span>
                  ))}
                </div>

                {diff.reason && (
                  <p className="mt-2 text-[11px] text-zinc-400">{diff.reason}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Interactive Passive Tree Preview (Before / After toggle) */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-poe-gold">
            <GitBranch className="h-4 w-4" />
            <h4 className="text-sm font-semibold uppercase tracking-wider">
              Árbol de Pasivas ({treeViewMode === 'after' ? 'Después' : 'Antes'})
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTreeViewMode('before')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  treeViewMode === 'before'
                    ? 'bg-zinc-700 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Antes
              </button>
              <button
                type="button"
                onClick={() => setTreeViewMode('after')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  treeViewMode === 'after'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Después (+{patch.addedNodes.length} / −{patch.removedNodes.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/40 bg-poe-gold/10 px-2.5 py-1 text-xs font-medium text-poe-goldBright transition hover:bg-poe-gold/20"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Pantalla completa
            </button>
          </div>
        </div>

        {(patch.addedNodes.length > 0 ||
          patch.removedNodes.length > 0 ||
          patch.attributeChanges.length > 0 ||
          patch.treeSummary) && (
          <div className="mb-3 space-y-2 rounded-lg border border-poe-border bg-poe-bg p-3 text-[11px]">
            {patch.treeSummary && <p className="text-zinc-300">{patch.treeSummary}</p>}
            <div className="flex flex-wrap gap-1.5">
              {patch.addedNodes.map((n) => (
                <span
                  key={`add-n-${n.id}`}
                  title={n.stats.join('\n')}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-300"
                >
                  <Plus className="h-3 w-3" />
                  {n.name}
                </span>
              ))}
              {patch.removedNodes.map((n) => (
                <span
                  key={`rem-n-${n.id}`}
                  title={n.stats.join('\n')}
                  className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-red-300 line-through"
                >
                  <Minus className="h-3 w-3" />
                  {n.name}
                </span>
              ))}
              {patch.attributeChanges.map((a) => (
                <span
                  key={`attr-${a.nodeId}`}
                  className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-sky-300"
                >
                  {a.nodeName}: {(a.before ?? '?').toUpperCase()} → {a.after.toUpperCase()}
                </span>
              ))}
            </div>
          </div>
        )}

        <PassiveTreePreview
          build={activePreviewBuild}
          heightMode="embedded"
          onExpand={() => setIsModalOpen(true)}
        />
      </div>

      <PassiveTreeModal
        build={activePreviewBuild}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}
