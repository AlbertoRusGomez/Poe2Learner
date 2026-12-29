import { Check, Copy, GitBranch, Layers, Loader2, Maximize2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  PassiveTreeModal,
  PassiveTreePreview,
} from '@/components/passive-tree/PassiveTreePreview';
import { estimateSkillDpsMap } from '@/core/optimizer/dpsEstimator';
import {
  computeBuildConstraints,
  getBasicOrWeaponInnateInfo,
  isSpiritGemName,
} from '@/core/optimizer/buildConstraints';
import { getExactSpiritCost } from '@/core/gems/gemCatalog';
import { exportBuildToPoB2Xml } from '@/core/pob2/pob2XmlExporter';
import { useBuildStore } from '@/store/useBuildStore';
import type { CharacterBuild } from '@/types';
import { GemIcon } from './GemIcon';

interface SkillsPanelProps {
  build: CharacterBuild;
  pob2SkillDps?: Record<string, number> | null;
  pob2StatusLabel?: string | null;
  isCalculatingPob2?: boolean;
}

export function SkillsPanel({
  build,
  pob2SkillDps = null,
  pob2StatusLabel = null,
  isCalculatingPob2 = false,
}: SkillsPanelProps) {
  const [isTreeModalOpen, setIsTreeModalOpen] = useState(false);
  const [copiedPob2Xml, setCopiedPob2Xml] = useState(false);
  const activeWeaponSet = useBuildStore((state) => state.activeWeaponSet);

  const handleCopyPob2Xml = async () => {
    try {
      const xml = exportBuildToPoB2Xml(build, activeWeaponSet);
      await navigator.clipboard.writeText(xml);
      setCopiedPob2Xml(true);
      window.setTimeout(() => setCopiedPob2Xml(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const uniqueSkills = useMemo(() => {
    const byName = new Map<string, CharacterBuild['skills'][number]>();
    for (const skill of build.skills) {
      const key = skill.name.trim().toLowerCase();
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, skill);
        continue;
      }
      const nextScore = skill.supports.length * 100 + skill.level * 5 + (skill.quality ?? 0);
      const prevScore =
        existing.supports.length * 100 + existing.level * 5 + (existing.quality ?? 0);
      if (nextScore > prevScore) byName.set(key, skill);
    }
    return Array.from(byName.values());
  }, [build.skills]);

  const skillDpsMap = useMemo(
    () => estimateSkillDpsMap(build, pob2SkillDps),
    [build, pob2SkillDps]
  );

  const constraints = useMemo(
    () => computeBuildConstraints(build, activeWeaponSet),
    [activeWeaponSet, build]
  );
  const grantedBySkillLower = useMemo(
    () =>
      new Map(
        constraints.itemGrantedSkills.map((g) => [g.skillName.trim().toLowerCase(), g])
      ),
    [constraints.itemGrantedSkills]
  );

  const hasPoB2 = Boolean(pob2SkillDps && Object.keys(pob2SkillDps).length > 0);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-poe-gold" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
              Gems ({uniqueSkills.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyPob2Xml()}
              title="Copia un XML ya preconfigurado para PoB2 con la habilidad principal de daño seleccionada automáticamente"
              className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-poe-gold/50 hover:text-poe-goldBright"
            >
              {copiedPob2Xml ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copiedPob2Xml ? 'XML PoB2 copiado' : 'Copiar para PoB2'}
            </button>
            <span
              title={
                pob2StatusLabel ??
                'En modo navegador se muestra DPS estimado. En la app de escritorio se conecta a PoB2 Headless si está instalado.'
              }
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-medium ${
                hasPoB2
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : isCalculatingPob2
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                    : 'border-poe-border bg-poe-bg text-zinc-400'
              }`}
            >
              {isCalculatingPob2 && <Loader2 className="h-3 w-3 animate-spin" />}
              {hasPoB2
                ? 'Motor: PoB2 Real'
                : isCalculatingPob2
                  ? 'Calculando PoB2...'
                  : 'DPS estimado'}
            </span>
          </div>
        </div>

        {uniqueSkills.length === 0 ? (
          <p className="text-xs text-zinc-500">No hay grupos de habilidades registrados.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {uniqueSkills.map((skill, idx) => {
              const dpsEntry = skillDpsMap[skill.name];
              const grantedInfo = grantedBySkillLower.get(skill.name.trim().toLowerCase());
              const basicInfo = getBasicOrWeaponInnateInfo(skill.name);
              const spiritCost = !basicInfo ? getExactSpiritCost(skill.name) : 0;
              const isSpirit = !basicInfo && (skill.isSpiritSkill || isSpiritGemName(skill.name));
              return (
                <div
                  key={`${skill.name}-${idx}`}
                  className="rounded-lg border border-poe-border bg-poe-bg p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <GemIcon name={skill.name} explicitUrl={skill.icon} size="md" />
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold leading-none text-zinc-100">
                            {skill.name}
                          </span>
                          <span className="inline-flex shrink-0 items-center rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] leading-none text-poe-goldBright">
                            Lv {skill.level}
                          </span>
                          {skill.quality !== undefined && (
                            <span className="inline-flex shrink-0 items-center rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] leading-none text-sky-300">
                              Q{skill.quality}%
                            </span>
                          )}
                        </div>
                        {(isSpirit || grantedInfo || basicInfo) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {basicInfo && (
                              <span
                                title={basicInfo.reason}
                                className="inline-flex items-center rounded border border-zinc-600/50 bg-zinc-800/80 px-1.5 py-px text-[9px] font-medium text-zinc-300"
                              >
                                {basicInfo.kind === 'basic_attack' ? 'Básica · 0 Spirit' : 'Innata arma · 0 Spirit'}
                              </span>
                            )}
                            {isSpirit && (
                              <span className="inline-flex items-center rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-px text-[9px] font-medium uppercase tracking-wide text-cyan-200">
                                {spiritCost > 0 ? `${spiritCost} Spirit` : 'Spirit'}
                              </span>
                            )}
                            {grantedInfo && (
                              <span
                                title={`Otorgada por ${grantedInfo.itemName} (${grantedInfo.slot}). No se puede quitar sin cambiar ese objeto.`}
                                className="inline-flex items-center rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-px text-[9px] font-medium text-amber-200"
                              >
                                Innata: {grantedInfo.itemName}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {dpsEntry && dpsEntry.dps > 0 && (
                      <span
                        title={
                          dpsEntry.source === 'pob2'
                            ? 'DPS real calculado por Path of Building PoE2'
                            : dpsEntry.source === 'imported'
                              ? 'DPS importado desde la build'
                              : 'DPS estimado localmente (conecta PoB2 en escritorio para valor real)'
                        }
                        className="inline-flex shrink-0 items-center rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-1 font-mono text-[11px] font-semibold leading-none text-amber-300"
                      >
                        {dpsEntry.dps.toLocaleString()} DPS
                      </span>
                    )}
                  </div>

                  {skill.supports.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {skill.supports.map((support, sIdx) => (
                        <span
                          key={`${support}-${sIdx}`}
                          className="inline-flex items-center gap-1.5 rounded border border-poe-border bg-poe-panel py-0.5 pl-1 pr-2 text-[11px] text-zinc-300"
                        >
                          <GemIcon
                            name={support}
                            explicitUrl={skill.supportIcons?.[support]}
                            size="sm"
                          />
                          <span>{support}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-poe-gold" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
              Árbol de Pasivas
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setIsTreeModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/40 bg-poe-gold/10 px-2.5 py-1 font-medium text-poe-goldBright transition hover:bg-poe-gold/20"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Pantalla completa
            </button>
          </div>
        </div>

        <PassiveTreePreview
          build={build}
          heightMode="embedded"
          onExpand={() => setIsTreeModalOpen(true)}
        />
      </div>

      <PassiveTreeModal
        build={build}
        isOpen={isTreeModalOpen}
        onClose={() => setIsTreeModalOpen(false)}
      />
    </div>
  );
}
