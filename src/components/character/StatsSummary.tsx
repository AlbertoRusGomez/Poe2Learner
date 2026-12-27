import {
  ChevronDown,
  ChevronUp,
  Flame,
  Heart,
  Loader2,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { estimateBaselineDpsFromBuild } from '@/core/optimizer/dpsEstimator';
import type { CharacterBuild } from '@/types';

interface StatsSummaryProps {
  build: CharacterBuild;
  pob2TotalDps?: number;
  pob2StatusLabel?: string | null;
  isCalculatingPob2?: boolean;
}

interface ResistanceItem {
  key: 'fire' | 'cold' | 'lightning' | 'chaos';
  label: string;
  current: number;
  overcap: number;
  capTarget: number;
  barClass: string;
  textClass: string;
  icon: typeof Flame;
}

interface StatDef {
  keys: string[];
  label: string;
  format?: (val: number) => string;
}

interface StatGroup {
  title: string;
  items: StatDef[];
}

const fmtInt = (v: number) => Math.round(v).toLocaleString();
const fmtDec = (v: number) => v.toFixed(1).replace(/\.0$/, '');
const fmtPct = (v: number) => `${fmtDec(v)}%`;
const fmtSignedPct = (v: number) => `${v > 0 ? '+' : ''}${fmtDec(v)}%`;
const fmtSec = (v: number) => `${v.toFixed(2)}s`;

const EXTENDED_STAT_GROUPS: StatGroup[] = [
  {
    title: 'Atributos',
    items: [
      { keys: ['Str', 'Strength'], label: 'Strength', format: fmtInt },
      { keys: ['Dex', 'Dexterity'], label: 'Dexterity', format: fmtInt },
      { keys: ['Int', 'Intelligence'], label: 'Intelligence', format: fmtInt },
    ],
  },
  {
    title: 'Defensas y Max Hit',
    items: [
      { keys: ['EffectiveHitPool', 'TotalEHP'], label: 'Effective Hit Pool', format: fmtInt },
      { keys: ['PhysicalMaximumHitTaken', 'PhysMaxHit'], label: 'Phys Max Hit', format: fmtInt },
      { keys: ['FireMaximumHitTaken', 'FireMaxHit'], label: 'Fire Max Hit', format: fmtInt },
      { keys: ['ColdMaximumHitTaken', 'ColdMaxHit'], label: 'Cold Max Hit', format: fmtInt },
      { keys: ['LightningMaximumHitTaken', 'LightningMaxHit'], label: 'Lightning Max Hit', format: fmtInt },
      { keys: ['ChaosMaximumHitTaken', 'ChaosMaxHit'], label: 'Chaos Max Hit', format: fmtInt },
      { keys: ['EvadeChance', 'MeleeEvadeChance'], label: 'Evade Chance', format: fmtPct },
      { keys: ['DeflectionRating'], label: 'Deflection Rating', format: fmtInt },
      { keys: ['DeflectChance'], label: 'Deflect Chance', format: fmtPct },
      { keys: ['PhysicalDamageReduction'], label: 'Phys. Damage Reduction', format: fmtPct },
      { keys: ['ManaRegen', 'ManaRegenRecovery'], label: 'Mana Regen', format: (v) => `${fmtDec(v)}/s` },
      { keys: ['LifeRegen', 'LifeRegenRecovery'], label: 'Life Regen', format: (v) => `${fmtDec(v)}/s` },
    ],
  },
  {
    title: 'Espíritu y Movilidad',
    items: [
      { keys: ['Spirit', 'TotalSpirit'], label: 'Total Spirit', format: fmtInt },
      { keys: ['SpiritUnreserved', 'UnreservedSpirit'], label: 'Unreserved Spirit', format: fmtInt },
      { keys: ['EffectiveMovementSpeedMod', 'MovementSpeedMod'], label: 'Movement Speed', format: fmtSignedPct },
      { keys: ['ManaCost'], label: 'Mana Cost', format: fmtInt },
      { keys: ['ManaCostPerSecond', 'ManaPerSecondCost'], label: 'Mana Cost / s', format: fmtDec },
      { keys: ['Cooldown', 'SkillCooldown'], label: 'Skill Cooldown', format: fmtSec },
      { keys: ['BlockChance', 'EffectiveBlockChance'], label: 'Block Chance', format: fmtPct },
      { keys: ['SpellBlockChance', 'EffectiveSpellBlockChance'], label: 'Spell Block', format: fmtPct },
    ],
  },
  {
    title: 'Ofensiva (PoB2)',
    items: [
      { keys: ['CombinedDPS'], label: 'Combined DPS', format: fmtInt },
      { keys: ['FullDPS'], label: 'Full DPS', format: fmtInt },
      { keys: ['TotalDPS'], label: 'Total DPS', format: fmtInt },
      { keys: ['AverageDamage'], label: 'Average Damage', format: fmtInt },
      { keys: ['HitChance'], label: 'Hit Chance', format: fmtPct },
      { keys: ['CritChance', 'PreEffectiveCritChance'], label: 'Crit Chance', format: fmtPct },
      { keys: ['CritMultiplier'], label: 'Crit Multiplier', format: fmtPct },
      { keys: ['Speed'], label: 'Attack / Cast Rate', format: (v) => `${v.toFixed(2)}/s` },
    ],
  },
];

export function StatsSummary({
  build,
  pob2TotalDps = 0,
  pob2StatusLabel,
  isCalculatingPob2 = false,
}: StatsSummaryProps) {
  const [showExtended, setShowExtended] = useState(false);
  const { computedStats } = build;
  const { resistances, extendedStats } = computedStats;

  const importedDps = Math.max(0, Math.round(computedStats.dpsEstimate || 0));
  const estimatedFallbackDps = useMemo(
    () => (pob2TotalDps > 0 || importedDps > 0 ? 0 : estimateBaselineDpsFromBuild(build)),
    [build, importedDps, pob2TotalDps]
  );

  const effectiveDps =
    pob2TotalDps > 0 ? pob2TotalDps : importedDps > 0 ? importedDps : estimatedFallbackDps;
  const isRealPob2Dps = pob2TotalDps > 0;
  const isEstimatedFallback = !isRealPob2Dps && importedDps === 0 && estimatedFallbackDps > 0;

  const ehpValue = useMemo(() => {
    const pobEhp = extendedStats?.EffectiveHitPool ?? extendedStats?.TotalEHP;
    if (typeof pobEhp === 'number' && pobEhp > 0) {
      return { value: Math.round(pobEhp), label: 'Effective Hit Pool' };
    }
    return {
      value: computedStats.life + computedStats.energyShield,
      label: 'EHP Pool (Life+ES)',
    };
  }, [computedStats.energyShield, computedStats.life, extendedStats]);

  const resolvedGroups = useMemo(() => {
    if (!extendedStats) return [];
    const out: Array<{ title: string; entries: Array<{ label: string; display: string }> }> = [];

    for (const group of EXTENDED_STAT_GROUPS) {
      const entries: Array<{ label: string; display: string }> = [];
      for (const item of group.items) {
        const matchedKey = item.keys.find((k) => extendedStats[k] !== undefined);
        if (!matchedKey) continue;
        const val = extendedStats[matchedKey];
        if (!Number.isFinite(val)) continue;
        // Skip DPS rows that are literally 0 to keep offensive group crisp
        if (group.title.startsWith('Ofensiva') && val === 0) continue;
        entries.push({
          label: item.label,
          display: item.format ? item.format(val) : fmtDec(val),
        });
      }
      if (entries.length > 0) {
        out.push({ title: group.title, entries });
      }
    }

    return out;
  }, [extendedStats]);

  const totalExtendedCount = resolvedGroups.reduce((acc, g) => acc + g.entries.length, 0);

  const resList: ResistanceItem[] = [
    {
      key: 'fire',
      label: 'Fire Resistance',
      current: resistances.fire.current,
      overcap: resistances.fire.overcap,
      capTarget: 75,
      barClass: 'bg-poe-fire',
      textClass: 'text-poe-fire',
      icon: Flame,
    },
    {
      key: 'cold',
      label: 'Cold Resistance',
      current: resistances.cold.current,
      overcap: resistances.cold.overcap,
      capTarget: 75,
      barClass: 'bg-poe-cold',
      textClass: 'text-poe-cold',
      icon: Snowflake,
    },
    {
      key: 'lightning',
      label: 'Lightning Resistance',
      current: resistances.lightning.current,
      overcap: resistances.lightning.overcap,
      capTarget: 75,
      barClass: 'bg-poe-lightning',
      textClass: 'text-poe-lightning',
      icon: Zap,
    },
    {
      key: 'chaos',
      label: 'Chaos Resistance',
      current: resistances.chaos.current,
      overcap: resistances.chaos.overcap,
      capTarget: 75,
      barClass: 'bg-poe-chaos',
      textClass: 'text-poe-chaos',
      icon: Skull,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-xl border border-poe-border bg-poe-panel p-5 xl:col-span-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
                Stats
              </h2>
              <p className="text-xs text-zinc-400">
                {build.name} · Nivel {build.level} {build.ascendancy ?? build.class}
              </p>
            </div>

            {isCalculatingPob2 && effectiveDps === 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Calculando PoB2...
              </span>
            ) : effectiveDps > 0 ? (
              <span
                title={
                  isRealPob2Dps
                    ? 'DPS real calculado por PoB2 Headless'
                    : isEstimatedFallback
                      ? `Estimación local basada en equipo, nivel y soportes (${
                          pob2StatusLabel ?? 'en PoB2 estaba seleccionada una Main Skill sin DPS'
                        })`
                      : pob2StatusLabel ?? 'DPS importado desde PoB2 XML'
                }
                className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${
                  isRealPob2Dps
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}
              >
                {effectiveDps.toLocaleString()} DPS{isRealPob2Dps ? ' · PoB2' : ' est.'}
              </span>
            ) : (
              <span
                title={
                  pob2StatusLabel ??
                  'No se detectaron habilidades ofensivas con daño directo en esta build.'
                }
                className="rounded-md border border-zinc-700 bg-zinc-800/70 px-2.5 py-1 text-[11px] font-medium text-zinc-400"
              >
                Sin habilidades de daño
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Heart className="h-3.5 w-3.5 text-poe-life" />
                Life
              </div>
              <div className="mt-1 text-xl font-bold text-red-300">
                {computedStats.life.toLocaleString()}
              </div>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Sparkles className="h-3.5 w-3.5 text-poe-es" />
                Energy Shield
              </div>
              <div className="mt-1 text-xl font-bold text-sky-300">
                {computedStats.energyShield.toLocaleString()}
              </div>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Zap className="h-3.5 w-3.5 text-poe-mana" />
                Mana
              </div>
              <div className="mt-1 text-xl font-bold text-blue-300">
                {computedStats.mana.toLocaleString()}
              </div>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Shield className="h-3.5 w-3.5 text-zinc-300" />
                Armour
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-100">
                {computedStats.armour.toLocaleString()}
              </div>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                Evasion
              </div>
              <div className="mt-1 text-lg font-semibold text-zinc-100">
                {computedStats.evasion.toLocaleString()}
              </div>
            </div>

            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="text-xs text-zinc-400">{ehpValue.label}</div>
              <div className="mt-1 text-lg font-semibold text-poe-goldBright">
                {ehpValue.value.toLocaleString()}
              </div>
            </div>
          </div>

          {totalExtendedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowExtended((v) => !v)}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg/70 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-poe-gold/50 hover:text-poe-goldBright"
            >
              <span>
                {showExtended
                  ? 'Ocultar estadísticas de PoB2'
                  : `Ver más estadísticas de PoB2 (${totalExtendedCount})`}
              </span>
              {showExtended ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        <div className="rounded-xl border border-poe-border bg-poe-panel p-5 xl:col-span-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
              Resistencias
            </h2>
            <span className="text-xs text-zinc-400">Cap estándar: 75%</span>
          </div>

          <div className="space-y-3">
            {resList.map((res) => {
              const Icon = res.icon;
              const totalUncapped = res.current + res.overcap;
              const fillPct = Math.min(100, Math.max(0, (res.current / res.capTarget) * 100));
              const isCapped = res.current >= res.capTarget;
              const hasHighOvercap = res.overcap >= 30;

              return (
                <div
                  key={res.key}
                  className="rounded-lg border border-poe-border bg-poe-bg px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className={`h-4 w-4 ${res.textClass}`} />
                      <span className="text-xs font-medium text-zinc-200">{res.label}</span>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`font-bold ${isCapped ? 'text-zinc-100' : 'text-red-400'}`}
                      >
                        {res.current}%
                      </span>

                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          hasHighOvercap
                            ? 'bg-amber-500/15 text-amber-300'
                            : res.overcap > 0
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {res.overcap > 0 ? `+${res.overcap}% overcap` : '0% overcap'}
                      </span>

                      <span className="text-[11px] text-zinc-500">
                        ({totalUncapped}% total)
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full rounded-full transition-all ${res.barClass}`}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Expandable PoB2 extended statistics drawer */}
      {showExtended && resolvedGroups.length > 0 && (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-poe-border bg-poe-panel p-5 md:grid-cols-2 xl:grid-cols-4">
          {resolvedGroups.map((group) => (
            <div key={group.title} className="space-y-2">
              <h3 className="border-b border-poe-border/70 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-poe-gold">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.entries.map((entry) => (
                  <div
                    key={entry.label}
                    className="flex items-center justify-between gap-2 rounded-md border border-poe-border/60 bg-poe-bg px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-zinc-400">{entry.label}</span>
                    <span className="font-mono font-semibold text-zinc-100">
                      {entry.display}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
