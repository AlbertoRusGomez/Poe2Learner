import {
  Bone,
  CheckCircle2,
  Dices,
  Flame,
  FlaskConical,
  GitMerge,
  Hammer,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
  Store,
  Target,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import {
  formatAffixLabel,
  generateCraftingPlan,
  getApplicableAffixesForSlot,
  getBaseItemsForSlot,
  suggestDesiredAffixIdsForBuild,
} from '@/core/crafting/craftingPlanner';
import {
  resolveCraftingCurrencyIcons,
  resolveOmenIconUrl,
  type CurrencyIconKind,
} from '@/core/crafting/currencyIcons';
import { buildCurrencyTrade2Url } from '@/core/market/marketOpportunities';
import { CraftingSimulatorPanel } from './CraftingSimulatorPanel';
import { useBuildStore } from '@/store/useBuildStore';
import { useMarketStore } from '@/store/useMarketStore';
import type {
  AffixDefinition,
  BaseItemDefinition,
  CraftingBudgetTier,
  EquipmentSlot,
  MarketPriceQuote,
} from '@/types';
import { EQUIPMENT_SLOTS } from '@/types';
import rawAffixesData from '../../../data/affixes-poe2.json';
import rawBaseItemsData from '../../../data/base-items.json';

const ALL_BASES = rawBaseItemsData as BaseItemDefinition[];
const ALL_AFFIXES = rawAffixesData as AffixDefinition[];
const CRAFTING_SLOTS: EquipmentSlot[] = EQUIPMENT_SLOTS.filter((slot) => slot !== 'ring2');

function getCraftingSlotLabel(slot: EquipmentSlot): string {
  return slot === 'ring1' || slot === 'ring2' ? 'Ring' : SLOT_LABELS[slot];
}

function FallbackCurrencyIcon({ kind }: { kind: CurrencyIconKind }) {
  switch (kind) {
    case 'bone':
      return <Bone className="h-3.5 w-3.5 shrink-0 text-amber-200/90" />;
    case 'fracture':
      return <Lock className="h-3.5 w-3.5 shrink-0 text-yellow-300" />;
    case 'emotion':
      return <FlaskConical className="h-3.5 w-3.5 shrink-0 text-cyan-300" />;
    case 'vaal':
      return <Flame className="h-3.5 w-3.5 shrink-0 text-red-400" />;
    case 'recombinator':
      return <GitMerge className="h-3.5 w-3.5 shrink-0 text-emerald-300" />;
    case 'omen':
      return <Sparkles className="h-3.5 w-3.5 shrink-0 text-purple-300" />;
    default:
      return <Store className="h-3.5 w-3.5 shrink-0 opacity-80" />;
  }
}

function defaultChipAccent(kind: CurrencyIconKind): string {
  switch (kind) {
    case 'bone':
      return 'border-amber-500/40 bg-amber-950/30 text-amber-100';
    case 'fracture':
      return 'border-yellow-500/45 bg-yellow-950/30 text-yellow-100';
    case 'emotion':
      return 'border-cyan-500/40 bg-cyan-950/30 text-cyan-100';
    case 'vaal':
      return 'border-red-500/40 bg-red-950/30 text-red-200';
    case 'recombinator':
      return 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200';
    case 'omen':
      return 'border-purple-500/45 bg-purple-500/15 text-purple-200';
    default:
      return 'border-poe-border bg-poe-panel text-zinc-200';
  }
}

function CurrencyIconChip({
  label,
  iconUrl,
  kind = 'currency',
  accentClass,
}: {
  label: string;
  iconUrl: string | null;
  kind?: CurrencyIconKind;
  accentClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
        accentClass ?? defaultChipAccent(kind)
      }`}
    >
      {iconUrl && !failed ? (
        <img
          src={iconUrl}
          alt={label}
          onError={() => setFailed(true)}
          className="h-4 w-4 shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
        />
      ) : (
        <FallbackCurrencyIcon kind={kind} />
      )}
      <span>{label}</span>
    </span>
  );
}

const PHASE_BADGE: Record<string, { label: string; className: string }> = {
  base: {
    label: 'Base',
    className: 'border-zinc-600 bg-zinc-800/80 text-zinc-200',
  },
  magic: {
    label: 'Mágico',
    className: 'border-sky-500/45 bg-sky-500/15 text-sky-300',
  },
  rare: {
    label: 'Raro',
    className: 'border-amber-500/45 bg-amber-500/15 text-amber-300',
  },
  lock: {
    label: 'Fractura',
    className: 'border-yellow-500/45 bg-yellow-500/15 text-yellow-200',
  },
  desecrate: {
    label: 'Abyss',
    className: 'border-lime-500/45 bg-lime-500/15 text-lime-200',
  },
  anoint: {
    label: 'Anoint',
    className: 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200',
  },
  finish: {
    label: 'Remate',
    className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
};

const BUDGET_TIERS: Array<{
  id: CraftingBudgetTier;
  label: string;
  desc: string;
  activeClass: string;
}> = [
  {
    id: 'basic',
    label: 'Básico',
    desc: 'Currency barata (sin Essences ni Omens)',
    activeClass: 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200',
  },
  {
    id: 'balanced',
    label: 'Intermedio',
    desc: 'Essences donde compensa + Exalt',
    activeClass: 'border-poe-gold bg-poe-gold/15 text-poe-goldBright',
  },
  {
    id: 'minmax',
    label: 'Min-max',
    desc: 'Essences + Omens dirigidos (T1)',
    activeClass: 'border-purple-400/75 bg-purple-500/15 text-purple-200',
  },
];

export function CraftingView() {
  const currentBuild = useBuildStore((state) => state.currentBuild);
  const selectedSlotFromStore = useBuildStore((state) => state.selectedSlot);
  const craftingHandoff = useBuildStore((state) => state.craftingHandoff);
  const clearCraftingHandoff = useBuildStore((state) => state.clearCraftingHandoff);
  const dbCounts = useBuildStore((state) => state.dbCounts);
  const activeLeague = useMarketStore((state) => state.activeLeague);

  const [targetSlot, setTargetSlot] = useState<EquipmentSlot>(
    selectedSlotFromStore === 'ring2' ? 'ring1' : (selectedSlotFromStore ?? 'boots')
  );
  const [selectedBaseId, setSelectedBaseId] = useState<string>('');
  const [desiredIds, setDesiredIds] = useState<string[]>([]);
  const [chosenIlvl, setChosenIlvl] = useState<number>(82);
  const [budgetTier, setBudgetTier] = useState<CraftingBudgetTier>('balanced');
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);
  const [poolFilter, setPoolFilter] = useState<'all' | 'prefix' | 'suffix'>('all');
  const [materialQuotes, setMaterialQuotes] = useState<Record<string, MarketPriceQuote>>({});
  const [quotingMats, setQuotingMats] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [craftingTab, setCraftingTab] = useState<'guide' | 'simulator'>('guide');
  const isElectron = Boolean(window.poe2Api?.price?.checkMarketQuery);

  const slotBases = useMemo(
    () => getBaseItemsForSlot(ALL_BASES, targetSlot),
    [targetSlot]
  );

  const slotAffixes = useMemo(
    () => getApplicableAffixesForSlot(ALL_AFFIXES, targetSlot),
    [targetSlot]
  );

  // Sync slot when navigating from Optimizer (collapse ring2 -> single Ring tab)
  useEffect(() => {
    if (selectedSlotFromStore) {
      setTargetSlot(selectedSlotFromStore === 'ring2' ? 'ring1' : selectedSlotFromStore);
    }
  }, [selectedSlotFromStore]);

  // Select best default base & suggested affixes when changing slot (or apply Optimizer handoff)
  useEffect(() => {
    if (craftingHandoff && craftingHandoff.slot === targetSlot) {
      const requestedBase = craftingHandoff.baseType?.toLowerCase();
      const matchedBase = requestedBase
        ? slotBases.find((b) => b.name.toLowerCase() === requestedBase)
        : undefined;
      const nextBase = matchedBase ?? slotBases[0];
      if (nextBase) setSelectedBaseId(nextBase.id);

      const matchedIds: string[] = [];
      const pickedGroups = new Set<string>();
      const modTexts = craftingHandoff.targetModTexts ?? [];

      const matchStatKey = (text: string): string | null => {
        const lower = text.toLowerCase();
        if (lower.includes('movement speed')) return 'movement_speed_pct';
        if (lower.includes('all elemental res')) return 'all_elemental_resistances';
        if (lower.includes('chaos resistance') || lower.includes('chaos res')) return 'chaos_resistance';
        if (lower.includes('fire resistance') || lower.includes('fire res')) return 'fire_resistance';
        if (lower.includes('cold resistance') || lower.includes('cold res')) return 'cold_resistance';
        if (lower.includes('lightning resistance') || lower.includes('lightning res')) return 'lightning_resistance';
        if (lower.includes('maximum life')) return 'flat_life';
        if (lower.includes('maximum mana')) return 'flat_mana';
        if (lower.includes('evasion and energy shield') || lower.includes('evasion & es')) return 'local_evasion_es_pct';
        if (lower.includes('global defenc') || lower.includes('global defens')) return 'global_defences_pct';
        if (lower.includes('energy shield') && lower.includes('%')) return 'local_es_pct';
        if (lower.includes('energy shield')) return 'local_flat_es';
        if (lower.includes('evasion')) return 'evasion_flat';
        if (lower.includes('physical damage') && lower.includes('%')) return 'local_phys_pct';
        if (lower.includes('physical damage') && lower.includes('attack')) return 'flat_phys_attack';
        if (lower.includes('cold damage') && lower.includes('attack')) return 'flat_cold_attack';
        if (lower.includes('spell damage')) return 'spell_damage_pct';
        if (lower.includes('lightning damage')) return 'lightning_damage_pct';
        if (lower.includes('melee skill')) return 'melee_gem_level';
        if (lower.includes('item rarity') || lower.includes('rarity of items')) return 'item_rarity_pct';
        if (lower.includes('critical')) return 'crit_chance_pct';
        if (lower.includes('attack speed')) return 'attack_speed_pct';
        if (lower.includes('strength')) return 'strength';
        if (lower.includes('dexterity')) return 'dexterity';
        if (lower.includes('intelligence')) return 'intelligence';
        return null;
      };

      for (const rawMod of modTexts) {
        const key = matchStatKey(rawMod);
        if (!key) continue;
        const candidate = slotAffixes
          .filter((a) => a.statKey === key && !pickedGroups.has(a.group))
          .sort((a, b) => a.tier - b.tier)[0];
        if (candidate) {
          matchedIds.push(candidate.id);
          pickedGroups.add(candidate.group);
        }
      }

      const finalIds =
        matchedIds.length > 0
          ? matchedIds
          : suggestDesiredAffixIdsForBuild(targetSlot, ALL_AFFIXES, currentBuild);
      setDesiredIds(finalIds);

      const desiredMinIlvl = finalIds
        .map((id) => ALL_AFFIXES.find((a) => a.id === id)?.minIlvl ?? 80)
        .reduce((max, val) => Math.max(max, val), craftingHandoff.ilvl ?? 80);
      setChosenIlvl(Math.min(84, Math.max(50, desiredMinIlvl)));
      if (craftingHandoff.budgetTier) {
        setBudgetTier(craftingHandoff.budgetTier);
      }
      setHandoffBanner(
        craftingHandoff.sourceItemName
          ? `Cargada propuesta del Optimizer: ${craftingHandoff.sourceItemName} (${getCraftingSlotLabel(targetSlot)})`
          : `Cargada propuesta del Optimizer (${getCraftingSlotLabel(targetSlot)})`
      );
      clearCraftingHandoff();
      return;
    }

    const equippedBaseName = currentBuild?.equipment[targetSlot]?.baseType?.toLowerCase();
    const matchingBase = slotBases.find(
      (b) => b.name.toLowerCase() === equippedBaseName
    );
    const nextBase = matchingBase ?? slotBases[0];
    if (nextBase) {
      setSelectedBaseId(nextBase.id);
    }

    const suggested = suggestDesiredAffixIdsForBuild(targetSlot, ALL_AFFIXES, currentBuild);
    setDesiredIds(suggested);

    const minNeeded = suggested
      .map((id) => ALL_AFFIXES.find((a) => a.id === id)?.minIlvl ?? 80)
      .reduce((max, val) => Math.max(max, val), 80);
    setChosenIlvl(Math.min(84, Math.max(65, minNeeded)));
  }, [clearCraftingHandoff, craftingHandoff, currentBuild, slotAffixes, slotBases, targetSlot]);

  const activeBase = useMemo(
    () => slotBases.find((b) => b.id === selectedBaseId) ?? slotBases[0] ?? ALL_BASES[0],
    [selectedBaseId, slotBases]
  );

  const plan = useMemo(() => {
    return generateCraftingPlan({
      targetSlot,
      baseItem: activeBase,
      allAffixes: ALL_AFFIXES,
      desiredAffixIds: desiredIds,
      chosenIlvl,
      budgetTier,
      build: currentBuild,
      league: activeLeague,
    });
  }, [activeBase, activeLeague, budgetTier, chosenIlvl, currentBuild, desiredIds, targetSlot]);

  // Live shopping list of exact currencies & omens used in the current route (updates with budget tier!)
  const requiredMaterials = useMemo(() => {
    const currencies: Array<{ label: string; iconUrl: string | null; kind: CurrencyIconKind }> = [];
    const optionalCurrencies: Array<{ label: string; iconUrl: string | null; kind: CurrencyIconKind }> = [];
    const seenCurr = new Set<string>();
    const omens: Array<{ label: string; iconUrl: string; kind: CurrencyIconKind }> = [];
    const seenOmen = new Set<string>();

    for (const step of plan.steps) {
      if (step.currencyUsed && !/trade2\s*\/\s*drop/i.test(step.currencyUsed)) {
        const isOptional = /\(opcional\)/i.test(step.currencyUsed);
        for (const item of resolveCraftingCurrencyIcons(step.currencyUsed)) {
          const cleanLabel = item.label.replace(/\s*\(opcional\)\s*/gi, '').trim();
          const key = cleanLabel.toLowerCase();
          if (!cleanLabel || /^opcional$/i.test(cleanLabel) || seenCurr.has(key)) continue;
          seenCurr.add(key);
          const entry = { label: cleanLabel, iconUrl: item.iconUrl, kind: item.kind };
          if (isOptional) {
            optionalCurrencies.push(entry);
          } else {
            currencies.push(entry);
          }
        }
      }
      if (step.omenUsed) {
        for (const omenItem of step.omenUsed.split('+').map((p) => p.trim()).filter(Boolean)) {
          const key = omenItem.toLowerCase();
          if (seenOmen.has(key)) continue;
          seenOmen.add(key);
          omens.push({
            label: omenItem,
            iconUrl: resolveOmenIconUrl(omenItem),
            kind: 'omen',
          });
        }
      }
    }

    return { currencies, optionalCurrencies, omens };
  }, [plan.steps]);

  const quoteRequiredMaterials = async () => {
    const api = window.poe2Api?.price;
    if (!api?.checkMarketQuery) return;
    setQuotingMats(true);
    setQuoteError(null);
    try {
      const names = [
        ...requiredMaterials.currencies.map((c) => c.label),
        ...requiredMaterials.optionalCurrencies.map((c) => c.label),
        ...requiredMaterials.omens.map((o) => o.label),
      ];
      for (const name of names) {
        const res = await api.checkMarketQuery({
          league: activeLeague,
          status: 'securable',
          query: { type: name },
          cacheKey: `mat::${name.toLowerCase()}::${activeLeague}`,
        });
        if (res.ok && res.data) {
          setMaterialQuotes((prev) => ({ ...prev, [name]: res.data! }));
        } else if (!res.ok && res.error) {
          setQuoteError(`${name}: ${res.error}`);
          if (/429/.test(res.error)) break;
        }
      }
    } finally {
      setQuotingMats(false);
    }
  };

  const toggleAffix = (affix: AffixDefinition) => {
    setDesiredIds((prev) => {
      if (prev.includes(affix.id)) {
        return prev.filter((id) => id !== affix.id);
      }
      // Enforce PoE2 3 prefixes / 3 suffixes cap and 1 mod per affix group
      const currentDefs = slotAffixes.filter((a) => prev.includes(a.id));
      const sameTypeCount = currentDefs.filter((a) => a.type === affix.type).length;
      if (sameTypeCount >= 3) return prev;
      const filteredSameGroup = prev.filter((id) => {
        const def = slotAffixes.find((a) => a.id === id);
        return def?.group !== affix.group;
      });
      return [...filteredSameGroup, affix.id];
    });
  };

  const applyBuildSuggestions = () => {
    const suggested = suggestDesiredAffixIdsForBuild(targetSlot, ALL_AFFIXES, currentBuild);
    setDesiredIds(suggested);
    const minNeeded = suggested
      .map((id) => ALL_AFFIXES.find((a) => a.id === id)?.minIlvl ?? 80)
      .reduce((max, val) => Math.max(max, val), 80);
    setChosenIlvl(minNeeded);
  };

  const prefixes = slotAffixes
    .filter((a) => a.type === 'prefix')
    .sort((a, b) => a.tier - b.tier || a.group.localeCompare(b.group));
  const suffixes = slotAffixes
    .filter((a) => a.type === 'suffix')
    .sort((a, b) => a.tier - b.tier || a.group.localeCompare(b.group));

  const desiredPrefixCount = prefixes.filter((a) => desiredIds.includes(a.id)).length;
  const desiredSuffixCount = suffixes.filter((a) => desiredIds.includes(a.id)).length;

  const visiblePool = (plan.affixPool ?? []).filter((entry) => {
    if (poolFilter === 'all') return true;
    return entry.type === poolFilter;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-poe-border bg-poe-panel p-5">
        <div>
          <div className="flex items-center gap-2 text-poe-goldBright">
            <Hammer className="h-5 w-5" />
            <h2 className="text-base font-semibold">Guía Matemática de Crafteo (PoE2)</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Base óptima, bloqueo por iLvl, probabilidades exactas por pesos (<span className="font-mono text-zinc-300">weight / pool</span>) y ruta paso a paso con Essences, Omens y Runas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-400">
            Catálogo: <strong className="text-zinc-200">{ALL_BASES.length}</strong> bases ·{' '}
            <strong className="text-zinc-200">{ALL_AFFIXES.length}</strong> afijos
            {dbCounts ? ` (SQLite OK)` : ''}
          </span>
          <button
            type="button"
            onClick={applyBuildSuggestions}
            className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {currentBuild ? `Sugerir para ${currentBuild.name}` : 'Sugerir afijos'}
          </button>
        </div>
      </div>

      {/* Mode switcher: Mathematical Guide vs Interactive Sandbox Simulator */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCraftingTab('guide')}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            craftingTab === 'guide'
              ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
              : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Hammer className="h-4 w-4" />
          Guía paso a paso
        </button>
        <button
          type="button"
          onClick={() => setCraftingTab('simulator')}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            craftingTab === 'simulator'
              ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
              : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Dices className="h-4 w-4" />
          Simulador interactivo (Sandbox)
        </button>
      </div>

      {craftingTab === 'simulator' ? (
        <CraftingSimulatorPanel initialSlot={targetSlot} />
      ) : (
      <>
      {/* Optimizer handoff notice */}
      {handoffBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
          <span>{handoffBanner}</span>
          <button
            type="button"
            onClick={() => setHandoffBanner(null)}
            className="text-[11px] text-emerald-300 underline hover:text-emerald-100"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Sticky Control & Required Currency Header (stays pinned while scrolling!) */}
      <div className="sticky -top-6 z-20 -mx-6 space-y-2.5 border-b border-poe-border bg-poe-bg px-6 py-3 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {CRAFTING_SLOTS.map((slot) => {
              const isActive = targetSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    setHandoffBanner(null);
                    setTargetSlot(slot);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    isActive
                      ? 'border-poe-gold bg-poe-gold/15 text-poe-goldBright'
                      : 'border-poe-border bg-poe-panel text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {getCraftingSlotLabel(slot)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-poe-border bg-poe-panel p-1">
            {BUDGET_TIERS.map((tier) => {
              const active = budgetTier === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  title={tier.desc}
                  onClick={() => setBudgetTier(tier.id)}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? tier.activeClass
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tier.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live required currencies + omens summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-poe-border/60 pt-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="mr-0.5 font-semibold uppercase tracking-wider text-poe-gold">
              Currency necesaria:
            </span>
            {requiredMaterials.currencies.map((curr) => {
              const q = materialQuotes[curr.label];
              return (
                <a
                  key={`req-${curr.label}`}
                  href={buildCurrencyTrade2Url(activeLeague, curr.label, 'securable')}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Ver ${curr.label} en Trade2 (${activeLeague})`}
                  className="transition hover:opacity-90"
                >
                  <CurrencyIconChip
                    label={q && q.minExalted > 0 ? `${curr.label} · ${q.minExalted} Ex` : curr.label}
                    iconUrl={curr.iconUrl}
                    kind={curr.kind}
                  />
                </a>
              );
            })}
            {requiredMaterials.omens.map((omen) => {
              const q = materialQuotes[omen.label];
              return (
                <a
                  key={`req-o-${omen.label}`}
                  href={buildCurrencyTrade2Url(activeLeague, omen.label, 'securable')}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Ver ${omen.label} en Trade2 (${activeLeague})`}
                  className="transition hover:opacity-90"
                >
                  <CurrencyIconChip
                    label={q && q.minExalted > 0 ? `${omen.label} · ${q.minExalted} Ex` : omen.label}
                    iconUrl={omen.iconUrl}
                    kind="omen"
                  />
                </a>
              );
            })}
            {requiredMaterials.optionalCurrencies.length > 0 && (
              <>
                <span className="ml-1 text-[10px] uppercase tracking-wider text-zinc-500">
                  Opcional:
                </span>
                {requiredMaterials.optionalCurrencies.map((curr) => {
                  const q = materialQuotes[curr.label];
                  return (
                    <a
                      key={`opt-${curr.label}`}
                      href={buildCurrencyTrade2Url(activeLeague, curr.label, 'securable')}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Material opcional — comprueba su precio en Trade2 (${activeLeague})`}
                      className="opacity-75 transition hover:opacity-100"
                    >
                      <CurrencyIconChip
                        label={q && q.minExalted > 0 ? `${curr.label} · ${q.minExalted} Ex` : curr.label}
                        iconUrl={curr.iconUrl}
                        kind={curr.kind}
                      />
                    </a>
                  );
                })}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isElectron && (
              <button
                type="button"
                disabled={quotingMats}
                onClick={() => void quoteRequiredMaterials()}
                className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-50"
              >
                {quotingMats ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                Cotizar ({activeLeague})
              </button>
            )}
            <span className="font-mono text-[10px] text-zinc-400">
              {plan.targetBase} · iLvl {chosenIlvl} ·{' '}
              <strong className="text-zinc-200">~{plan.expectedTotalAttempts ?? 0}</strong> intentos
            </span>
          </div>
          {quoteError && (
            <div className="w-full text-[10px] text-red-300">{quoteError}</div>
          )}
        </div>
      </div>

      {/* Base & iLvl Config + KPI Strip */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-poe-border bg-poe-panel p-5 xl:col-span-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-poe-gold">
            Base y nivel de objeto (iLvl)
          </h3>

          <div className="space-y-1.5">
            <label
              htmlFor="crafting-base-select"
              className="block text-[11px] font-medium text-zinc-400"
            >
              Base óptima para {getCraftingSlotLabel(targetSlot)}
            </label>
            <div className="flex gap-2">
              <select
                id="crafting-base-select"
                name="crafting-base-select"
                value={activeBase.id}
                onChange={(e) => setSelectedBaseId(e.target.value)}
                className="flex-1 rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs text-zinc-100 focus:border-poe-gold focus:outline-none"
              >
                {slotBases.map((base) => (
                  <option key={base.id} value={base.id}>
                    {base.name} ({base.itemClass} · Req Lv {base.requiredLevel})
                  </option>
                ))}
              </select>

              {plan.tradeBaseUrl && (
                <a
                  href={plan.tradeBaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Comprar base blanca en PoE2 Trade2 (Instant Buyout)"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-poe-gold/55 bg-poe-gold/15 px-3 py-2 text-xs font-semibold text-poe-goldBright transition hover:bg-poe-gold/25"
                >
                  <Store className="h-3.5 w-3.5" />
                  Base
                </a>
              )}
            </div>
            {activeBase.implicitText && (
              <div className="text-[11px] text-sky-300/90">
                Implícito: {activeBase.implicitText}
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-poe-border/70 pt-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="crafting-ilvl-range"
                className="text-[11px] font-medium text-zinc-400"
              >
                iLvl objetivo: <strong className="font-mono text-zinc-100">{chosenIlvl}</strong>
              </label>
              {plan.optimalIlvl && chosenIlvl !== plan.optimalIlvl && (
                <button
                  type="button"
                  onClick={() => setChosenIlvl(plan.optimalIlvl!)}
                  className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Usar óptimo (iLvl {plan.optimalIlvl})
                </button>
              )}
            </div>
            <input
              id="crafting-ilvl-range"
              name="crafting-ilvl-range"
              type="range"
              min={50}
              max={84}
              value={chosenIlvl}
              onChange={(e) => setChosenIlvl(Number(e.target.value))}
              className="w-full accent-[#c8aa6e]"
            />
            <div className="flex justify-between font-mono text-[10px] text-zinc-500">
              <span>i50</span>
              <span>i68</span>
              <span>i75</span>
              <span>i81</span>
              <span>i82</span>
              <span>i84</span>
            </div>
            {plan.ilvlAnalysis && (
              <p
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  chosenIlvl < plan.ilvlAnalysis.minRequiredForTargets
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                    : 'border-poe-border bg-poe-bg text-zinc-300'
                }`}
              >
                {plan.ilvlAnalysis.explanation}
              </p>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-7">
          <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">
              iLvl mínimo requerido
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold text-poe-goldBright">
                {plan.requiredIlvl}
              </span>
              <span className="text-xs text-zinc-400">
                ({plan.ilvlAnalysis?.blockedDilutionCount ?? 0} afijos bloqueados)
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-400">
              Base: <strong className="text-zinc-200">{plan.targetBase}</strong>
            </div>
          </div>

          <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">
              Intentos esperados (ruta)
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold text-zinc-100">
                ~{plan.expectedTotalAttempts ?? 0}
              </span>
              <span className="text-xs text-zinc-400">intentos estimados</span>
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-400">
              {desiredIds.length} afijo(s) objetivo seleccionados ({desiredPrefixCount}P / {desiredSuffixCount}S)
            </div>
          </div>

          <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">
              Prob. prefijo deseado
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-sky-300">
                {plan.desiredPrefixProbability ?? 0}%
              </span>
              <span className="font-mono text-[11px] text-zinc-500">
                pool weight {plan.totalPrefixWeight ?? 0}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-sky-400"
                style={{ width: `${Math.min(100, plan.desiredPrefixProbability ?? 0)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">
              Prob. sufijo deseado
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-indigo-300">
                {plan.desiredSuffixProbability ?? 0}%
              </span>
              <span className="font-mono text-[11px] text-zinc-500">
                pool weight {plan.totalSuffixWeight ?? 0}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-indigo-400"
                style={{ width: `${Math.min(100, plan.desiredSuffixProbability ?? 0)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Desired Affixes Picker */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sky-300">
              <Target className="h-4 w-4" />
              <h3 className="text-xs font-semibold uppercase tracking-wider">
                Prefijos deseados ({desiredPrefixCount}/3)
              </h3>
            </div>
            <span className="text-[10px] text-zinc-500">Máximo 1 tier por grupo</span>
          </div>

          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {prefixes.map((affix) => {
              const selected = desiredIds.includes(affix.id);
              const blocked = affix.minIlvl > chosenIlvl;
              const entry = plan.affixPool?.find((p) => p.id === affix.id);
              return (
                <button
                  key={affix.id}
                  type="button"
                  onClick={() => toggleAffix(affix)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selected
                      ? 'border-sky-400/70 bg-sky-500/15 text-zinc-100'
                      : blocked
                        ? 'border-poe-border/50 bg-poe-bg/40 text-zinc-500 hover:border-zinc-600'
                        : 'border-poe-border bg-poe-bg text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {selected ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    ) : blocked ? (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-zinc-600" />
                    )}
                    <span className="truncate font-medium">{formatAffixLabel(affix)}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                      T{affix.tier}
                    </span>
                    <span className={blocked ? 'text-amber-400' : 'text-zinc-500'}>
                      i{affix.minIlvl}
                    </span>
                    <span className="w-11 text-right text-sky-300">
                      {blocked ? '—' : `${entry?.probabilityPct ?? 0}%`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-indigo-300">
              <Target className="h-4 w-4" />
              <h3 className="text-xs font-semibold uppercase tracking-wider">
                Sufijos deseados ({desiredSuffixCount}/3)
              </h3>
            </div>
            <span className="text-[10px] text-zinc-500">Máximo 1 tier por grupo</span>
          </div>

          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {suffixes.map((affix) => {
              const selected = desiredIds.includes(affix.id);
              const blocked = affix.minIlvl > chosenIlvl;
              const entry = plan.affixPool?.find((p) => p.id === affix.id);
              return (
                <button
                  key={affix.id}
                  type="button"
                  onClick={() => toggleAffix(affix)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selected
                      ? 'border-indigo-400/70 bg-indigo-500/15 text-zinc-100'
                      : blocked
                        ? 'border-poe-border/50 bg-poe-bg/40 text-zinc-500 hover:border-zinc-600'
                        : 'border-poe-border bg-poe-bg text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {selected ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                    ) : blocked ? (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-zinc-600" />
                    )}
                    <span className="truncate font-medium">{formatAffixLabel(affix)}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                      T{affix.tier}
                    </span>
                    <span className={blocked ? 'text-amber-400' : 'text-zinc-500'}>
                      i{affix.minIlvl}
                    </span>
                    <span className="w-11 text-right text-indigo-300">
                      {blocked ? '—' : `${entry?.probabilityPct ?? 0}%`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Step-by-Step PoE2 Crafting Route */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
            Ruta de crafteo paso a paso (PoE2)
          </h3>
          <span className="text-[11px] text-zinc-400">
            Nivel:{' '}
            <strong className="text-zinc-200">
              {BUDGET_TIERS.find((t) => t.id === budgetTier)?.label}
            </strong>{' '}
            — {BUDGET_TIERS.find((t) => t.id === budgetTier)?.desc}
          </span>
        </div>

        <div className="space-y-3">
          {plan.steps.map((step) => {
            const pMeta = PHASE_BADGE[step.phase ?? 'rare'] ?? PHASE_BADGE.rare;
            return (
              <div
                key={step.order}
                className="flex flex-wrap items-start gap-4 rounded-lg border border-poe-border bg-poe-bg p-4 text-xs"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-poe-gold/40 bg-poe-gold/10 font-mono text-xs font-bold text-poe-goldBright">
                  {step.order}
                </div>

                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${pMeta.className}`}
                    >
                      {pMeta.label}
                    </span>
                    <span className="font-semibold text-zinc-100">{step.action}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-zinc-500">Currency:</span>
                      {resolveCraftingCurrencyIcons(step.currencyUsed).map((curr, cIdx) => (
                        <CurrencyIconChip
                          key={`${step.order}-c-${cIdx}`}
                          label={curr.label}
                          iconUrl={curr.iconUrl}
                          kind={curr.kind}
                        />
                      ))}
                    </div>
                    {step.omenUsed && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-zinc-500">Omen:</span>
                        {step.omenUsed
                          .split('+')
                          .map((p) => p.trim())
                          .filter(Boolean)
                          .map((omenLabel, oIdx) => (
                            <CurrencyIconChip
                              key={`${step.order}-o-${oIdx}`}
                              label={omenLabel}
                              iconUrl={resolveOmenIconUrl(omenLabel)}
                              kind="omen"
                            />
                          ))}
                      </div>
                    )}
                    <span>
                      Objetivo: <strong className="text-emerald-300">{step.expectedMod}</strong>
                    </span>
                  </div>

                  {step.notes && (
                    <p className="mt-1.5 text-[11px] text-zinc-500">{step.notes}</p>
                  )}

                  {step.onFail && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-100/90">
                      <span className="shrink-0 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                        Si no sale
                      </span>
                      {resolveCraftingCurrencyIcons(step.onFail.currencyUsed).map((curr, fIdx) => (
                        <CurrencyIconChip
                          key={`${step.order}-f-${fIdx}`}
                          label={curr.label}
                          iconUrl={curr.iconUrl}
                          kind={curr.kind}
                        />
                      ))}
                      {step.onFail.omenUsed && (
                        <CurrencyIconChip
                          label={step.onFail.omenUsed}
                          iconUrl={resolveOmenIconUrl(step.onFail.omenUsed)}
                          kind="omen"
                        />
                      )}
                      {step.onFail.returnToStep && (
                        <span className="rounded border border-zinc-700 bg-zinc-900/90 px-1.5 py-px font-mono text-[10px] text-zinc-200">
                          ↩ Volver al paso {step.onFail.returnToStep}
                        </span>
                      )}
                      <span className="w-full text-[11px] text-amber-200/80">
                        {step.onFail.action}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-4 text-right font-mono">
                  <div>
                    <div className="text-[10px] uppercase text-zinc-500">Prob.</div>
                    <div
                      className={`text-sm font-bold ${
                        step.probability >= 50
                          ? 'text-emerald-300'
                          : step.probability >= 20
                            ? 'text-amber-300'
                            : 'text-orange-300'
                      }`}
                    >
                      {step.probability}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-zinc-500">Intentos</div>
                    <div className="text-sm font-bold text-zinc-100">
                      ~{step.estimatedAttempts}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {plan.alternativeTips && plan.alternativeTips.length > 0 && (
          <div className="mt-4 space-y-1.5 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3.5 text-[11px] text-sky-200/90">
            <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-sky-300">
              <Info className="h-3.5 w-3.5" />
              Consejos clave de PoE2
            </div>
            {plan.alternativeTips.map((tip, idx) => (
              <p key={idx}>• {tip}</p>
            ))}
          </div>
        )}
      </div>

      {/* Exact Weight Pool Table */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
            Tabla de probabilidades por pesos (iLvl {chosenIlvl})
          </h3>

          <div className="flex items-center gap-1.5 text-[11px]">
            {(['all', 'prefix', 'suffix'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPoolFilter(f)}
                className={`rounded-md border px-2.5 py-1 font-medium transition ${
                  poolFilter === f
                    ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
                    : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500'
                }`}
              >
                {f === 'all' ? 'Todos' : f === 'prefix' ? 'Prefijos' : 'Sufijos'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-poe-border text-[11px] uppercase tracking-wider text-zinc-500">
                <th className="py-2 pr-3">Afijo</th>
                <th className="py-2 pr-3">Tipo</th>
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 pr-3">iLvl mín.</th>
                <th className="py-2 pr-3 text-right">Weight</th>
                <th className="py-2 pr-3 text-right">Prob.</th>
                <th className="py-2 text-right">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-poe-border/60">
              {visiblePool.map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.isDesired
                      ? 'bg-emerald-500/5'
                      : row.isBlockedByIlvl
                        ? 'opacity-50'
                        : 'hover:bg-poe-bg/50'
                  }
                >
                  <td className="py-2 pr-3 font-medium text-zinc-200">{row.label}</td>
                  <td className="py-2 pr-3 text-[11px] uppercase text-zinc-400">
                    {row.type === 'prefix' ? 'Prefix' : 'Suffix'}
                  </td>
                  <td className="py-2 pr-3 font-mono text-zinc-300">T{row.tier}</td>
                  <td className="py-2 pr-3 font-mono text-zinc-400">i{row.minIlvl}</td>
                  <td className="py-2 pr-3 text-right font-mono text-zinc-300">
                    {row.weight}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono font-semibold text-sky-300">
                    {row.isBlockedByIlvl ? '—' : `${row.probabilityPct}%`}
                  </td>
                  <td className="py-2 text-right">
                    {row.isDesired ? (
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Deseado
                      </span>
                    ) : row.isBlockedByIlvl ? (
                      <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                        Bloqueado
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500">En pool</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
