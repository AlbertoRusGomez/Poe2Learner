import {
  AlertTriangle,
  ArrowRight,
  Brain,
  ChevronDown,
  ChevronUp,
  Cpu,
  Gem,
  GitCompare,
  Hammer,
  Info,
  KeyRound,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import { ItemIcon } from '@/components/character/ItemIcon';
import { loadAiSettings } from '@/core/ai/aiService';
import { analyzeBuild } from '@/core/optimizer/buildAnalyzer';
import { analyzeGems, analyzePassiveTree } from '@/core/optimizer/passiveAndGemsAnalyzer';
import {
  fetchOfficialPassiveTree,
  getCachedOfficialPassiveTree,
} from '@/core/passive-tree/treeData';
import { hasWeaponSet3 } from '@/core/stats/statsCalculator';
import { useBuildStore } from '@/store/useBuildStore';
import type {
  ActiveWeaponSet,
  AiSettingsPublic,
  BuildAnalysisSummary,
  IssueSeverity,
  ItemRarity,
  SlotAnalysis,
  UpgradePriority,
} from '@/types';
import { AiAnalysisPanel } from './AiAnalysisPanel';
import { AiSettingsModal } from './AiSettingsModal';
import { ComparisonPanel } from './ComparisonPanel';
import { PassiveAndGemsAuditPanel } from './PassiveAndGemsAuditPanel';
import { ResistanceAuditPanel } from './ResistanceAuditPanel';

type OptimizerMode = 'choose' | 'ai' | 'deterministic';
type DeterministicTab = 'analysis' | 'compare';
type SlotFilter = 'all' | 'improvable' | 'rare' | 'unique';

const PRIORITY_META: Record<
  UpgradePriority,
  { label: string; badgeClass: string; barClass: string }
> = {
  critical: {
    label: 'Crítica',
    badgeClass: 'border-red-500/50 bg-red-500/15 text-red-300',
    barClass: 'bg-red-500',
  },
  high: {
    label: 'Alta',
    badgeClass: 'border-orange-500/45 bg-orange-500/15 text-orange-300',
    barClass: 'bg-orange-400',
  },
  medium: {
    label: 'Media',
    badgeClass: 'border-amber-500/45 bg-amber-500/15 text-amber-300',
    barClass: 'bg-amber-400',
  },
  low: {
    label: 'Baja',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
    barClass: 'bg-sky-400',
  },
  solid: {
    label: 'Sólida',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
    barClass: 'bg-emerald-400',
  },
};

const SEVERITY_STYLE: Record<IssueSeverity, string> = {
  high: 'border-red-500/35 bg-red-500/10 text-red-300',
  medium: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  low: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  info: 'border-zinc-700 bg-zinc-800/70 text-zinc-300',
};

const RARITY_TITLE: Record<ItemRarity, string> = {
  unique: 'text-[#e38642]',
  rare: 'text-poe-rare',
  magic: 'text-poe-magic',
  normal: 'text-poe-normal',
};

const WEAPON_SET_META: Record<
  ActiveWeaponSet,
  { label: string; dotClass: string; activeClass: string }
> = {
  1: {
    label: 'SET I',
    dotClass: 'bg-[#d6604c]',
    activeClass: 'border-[#e0604a]/70 bg-[#e0604a]/15 text-zinc-100',
  },
  2: {
    label: 'SET II',
    dotClass: 'bg-[#34b87e]',
    activeClass: 'border-emerald-400/70 bg-emerald-500/15 text-zinc-100',
  },
  3: {
    label: 'SET III',
    dotClass: 'bg-purple-400',
    activeClass: 'border-purple-400/70 bg-purple-500/15 text-zinc-100',
  },
};

function scoreColorClass(score: number): string {
  if (score >= 85) return 'text-emerald-300';
  if (score >= 75) return 'text-amber-300';
  if (score >= 60) return 'text-orange-300';
  return 'text-red-300';
}

interface SlotCardProps {
  rank: number;
  entry: SlotAnalysis;
  expanded: boolean;
  onToggle: () => void;
  onInspect: () => void;
  onPlanCraft: () => void;
}

function SlotAnalysisCard({
  rank,
  entry,
  expanded,
  onToggle,
  onInspect,
  onPlanCraft,
}: SlotCardProps) {
  const priority = PRIORITY_META[entry.priority];
  const item = entry.item;

  return (
    <div
      className={`overflow-hidden rounded-xl border bg-poe-panel transition ${
        entry.excludedFromAverage
          ? 'border-poe-border/70 opacity-80'
          : entry.priority === 'critical'
            ? 'border-red-500/40'
            : entry.priority === 'high'
              ? 'border-orange-500/35'
              : 'border-poe-border'
      }`}
    >
      <div className="flex flex-wrap items-center gap-4 p-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-poe-border bg-poe-bg font-mono text-xs font-semibold text-zinc-400">
          {entry.excludedFromAverage ? '—' : `#${rank}`}
        </div>

        {item ? (
          <ItemIcon item={item} size="sm" />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-black/30 text-[10px] text-zinc-500">
            2H/—
          </div>
        )}

        <div className="min-w-[180px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {SLOT_LABELS[entry.slot]}
            </span>
            {entry.weaponSet && (
              <span className="rounded border border-poe-border bg-poe-bg px-1.5 py-px text-[9px] font-semibold text-zinc-300">
                SET {entry.weaponSet === 1 ? 'I' : entry.weaponSet === 2 ? 'II' : 'III'}
              </span>
            )}
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${priority.badgeClass}`}
            >
              {entry.isTwoHandOccupied ? '2H ocupado' : priority.label}
            </span>
            {item && (
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                i{item.ilvl}
              </span>
            )}
          </div>

          <div
            className={`mt-0.5 text-sm font-semibold ${
              item ? RARITY_TITLE[item.rarity] : 'text-zinc-500'
            }`}
          >
            {item ? item.name : entry.isTwoHandOccupied ? 'Ocupado por arma a 2 manos' : 'Slot vacío'}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
            {entry.isUnique ? (
              <span>Único (base {entry.score} pts)</span>
            ) : entry.isTwoHandOccupied ? (
              <span>Excluido del promedio</span>
            ) : item ? (
              <>
                <span>
                  Tier medio:{' '}
                  <strong className="font-mono text-zinc-200">
                    {entry.avgTier !== null ? `T${entry.avgTier.toFixed(2)}` : 'N/A'}
                  </strong>
                </span>
                <span>
                  Afijos:{' '}
                  <strong className="font-mono text-zinc-200">
                    {item.prefixes.length}/3P · {item.suffixes.length}/3S
                  </strong>
                </span>
              </>
            ) : null}
            {entry.totalRuneSockets > 0 && (
              <span className="inline-flex items-center gap-1">
                <Gem className="h-3 w-3 text-zinc-500" />
                {entry.filledRunes}/{entry.totalRuneSockets} runas
              </span>
            )}
          </div>
        </div>

        <div className="w-28 shrink-0">
          <div className="flex items-baseline justify-between">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">
              Score
            </span>
            <span
              className={`font-mono text-lg font-bold ${
                entry.excludedFromAverage ? 'text-zinc-500' : scoreColorClass(entry.score)
              }`}
            >
              {entry.excludedFromAverage ? '—' : entry.score}
            </span>
          </div>
          {!entry.excludedFromAverage && (
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full ${priority.barClass}`}
                style={{ width: `${entry.score}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onInspect}
            className="inline-flex items-center gap-1 rounded-md border border-poe-border bg-poe-bg px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-poe-gold/60 hover:text-poe-goldBright"
          >
            Ver
            <ArrowRight className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="inline-flex items-center justify-center rounded-md border border-poe-border bg-poe-bg p-1.5 text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-200"
            title={expanded ? 'Ocultar detalle' : 'Ver detalle de puntuación'}
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {entry.issues.length > 0 && !expanded && (
        <div className="flex flex-wrap gap-1.5 border-t border-poe-border/70 bg-poe-bg/40 px-4 py-2">
          {entry.issues.map((issue, idx) => (
            <span
              key={`${issue.kind}-${idx}`}
              className={`rounded border px-2 py-0.5 text-[10px] font-medium ${SEVERITY_STYLE[issue.severity]}`}
            >
              {issue.title}
              {issue.penalty > 0 ? ` (-${issue.penalty})` : ''}
            </span>
          ))}
        </div>
      )}

      {expanded && (
        <div className="space-y-4 border-t border-poe-border bg-poe-bg/55 p-4 text-xs">
          {!entry.excludedFromAverage && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2">
                <div className="text-[10px] text-zinc-500">Base</div>
                <div className="font-mono font-semibold text-zinc-200">
                  {entry.breakdown.baseScore}
                </div>
              </div>
              <div className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2">
                <div className="text-[10px] text-zinc-500">Tiers</div>
                <div className="font-mono font-semibold text-zinc-200">
                  -{entry.breakdown.tierPenalty}
                </div>
              </div>
              <div className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2">
                <div className="text-[10px] text-zinc-500">Huecos P/S</div>
                <div className="font-mono font-semibold text-zinc-200">
                  -{entry.breakdown.openAffixPenalty}
                </div>
              </div>
              <div className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2">
                <div className="text-[10px] text-zinc-500">Overcap Res</div>
                <div className="font-mono font-semibold text-zinc-200">
                  -{entry.breakdown.overcapPenalty}
                </div>
              </div>
              <div className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2">
                <div className="text-[10px] text-zinc-500">iLvl / Runas</div>
                <div className="font-mono font-semibold text-zinc-200">
                  -{entry.breakdown.ilvlPenalty + entry.breakdown.runePenalty}
                </div>
              </div>
              <div className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-2">
                <div className="text-[10px] text-zinc-500">Heurística slot</div>
                <div className="font-mono font-semibold text-zinc-200">
                  -{entry.breakdown.slotHeuristicPenalty}
                </div>
              </div>
            </div>
          )}

          {entry.issues.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Diagnóstico
              </div>
              {entry.issues.map((issue, idx) => (
                <div
                  key={`${issue.kind}-${idx}`}
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${SEVERITY_STYLE[issue.severity]}`}
                >
                  {issue.severity === 'info' ? (
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {issue.title}
                      {issue.penalty > 0 ? ` (−${issue.penalty} pts)` : ''}
                    </div>
                    <div className="mt-0.5 text-[11px] opacity-90">{issue.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {entry.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-poe-gold">
                  Recomendación
                </div>
                {entry.suggestions.map((tip, idx) => (
                  <p key={idx} className="text-[11px] text-zinc-300">
                    • {tip}
                  </p>
                ))}
              </div>
              {!entry.isUnique && !entry.isTwoHandOccupied && (
                <button
                  type="button"
                  onClick={onPlanCraft}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-poe-gold/50 bg-poe-gold/10 px-3 py-1.5 text-[11px] font-semibold text-poe-goldBright transition hover:bg-poe-gold/20"
                >
                  <Hammer className="h-3.5 w-3.5" />
                  Craftear (F3)
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function OptimizerView() {
  const currentBuild = useBuildStore((state) => state.currentBuild);
  const activeWeaponSet = useBuildStore((state) => state.activeWeaponSet);
  const setActiveWeaponSet = useBuildStore((state) => state.setActiveWeaponSet);
  const setActiveSection = useBuildStore((state) => state.setActiveSection);
  const setSelectedSlot = useBuildStore((state) => state.setSelectedSlot);
  const inspectSlot = useBuildStore((state) => state.inspectSlot);
  const loadSampleBuild = useBuildStore((state) => state.loadSampleBuild);

  const [mode, setMode] = useState<OptimizerMode>('choose');
  const [aiResultFocused, setAiResultFocused] = useState(false);
  const [deterministicTab, setDeterministicTab] = useState<DeterministicTab>('analysis');
  const [slotFilter, setSlotFilter] = useState<SlotFilter>('all');
  const [expandedSlots, setExpandedSlots] = useState<Record<string, boolean>>({});
  const [ipcAnalysis, setIpcAnalysis] = useState<BuildAnalysisSummary | null>(null);
  const [aiSettings, setAiSettings] = useState<AiSettingsPublic | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [treeVersion, setTreeVersion] = useState(0);
  const [isLoadingTree, setIsLoadingTree] = useState(false);

  const hasSet3 = hasWeaponSet3(currentBuild);
  const availableSets: ActiveWeaponSet[] = hasSet3 ? [1, 2, 3] : [1, 2];

  useEffect(() => {
    void loadAiSettings().then(setAiSettings);
  }, []);

  const cachedTree = useMemo(() => {
    // Re-read cache when treeVersion increments
    void treeVersion;
    return getCachedOfficialPassiveTree();
  }, [treeVersion]);

  const localAnalysis = useMemo(() => {
    if (!currentBuild) return null;
    return analyzeBuild(currentBuild, activeWeaponSet);
  }, [activeWeaponSet, currentBuild]);

  const passiveAnalysis = useMemo(() => {
    if (!currentBuild) return null;
    return analyzePassiveTree(currentBuild, cachedTree);
  }, [cachedTree, currentBuild]);

  const gemsAnalysis = useMemo(() => {
    if (!currentBuild) return null;
    return analyzeGems(currentBuild);
  }, [currentBuild]);

  // Inside Electron, delegate equipment scoring to the main-process IPC handler as well.
  useEffect(() => {
    let cancelled = false;
    const api = window.poe2Api;
    if (!currentBuild || !api?.analysis?.analyze) {
      setIpcAnalysis(null);
      return;
    }

    api.analysis
      .analyze(currentBuild, activeWeaponSet)
      .then((res) => {
        if (!cancelled && res.ok && res.data) {
          setIpcAnalysis(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) setIpcAnalysis(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeWeaponSet, currentBuild]);

  const handleLoadGggTree = async () => {
    setIsLoadingTree(true);
    try {
      await fetchOfficialPassiveTree();
      setTreeVersion((v) => v + 1);
    } catch {
      // Keep basic tree audit gracefully if offline
    } finally {
      setIsLoadingTree(false);
    }
  };

  const analysis =
    ipcAnalysis &&
    ipcAnalysis.buildId === currentBuild?.id &&
    ipcAnalysis.activeWeaponSet === activeWeaponSet
      ? ipcAnalysis
      : localAnalysis;

  if (!currentBuild || !analysis || !passiveAnalysis || !gemsAnalysis) {
    return (
      <div className="flex min-h-[460px] flex-col items-center justify-center rounded-xl border border-dashed border-poe-border bg-poe-panel/60 p-8 text-center">
        <Sparkles className="h-7 w-7 text-poe-gold" />
        <h2 className="mt-3 text-lg font-semibold text-zinc-100">
          Carga una build para analizarla
        </h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
          El Optimizer ofrece un modo híbrido con IA (equipo, árbol de pasivas y gemas) y un modo puramente determinista local.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void loadSampleBuild()}
            className="inline-flex items-center gap-2 rounded-lg bg-poe-gold px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
          >
            <Sparkles className="h-4 w-4" />
            Cargar build de ejemplo
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('importer')}
            className="inline-flex items-center gap-2 rounded-lg border border-poe-border bg-poe-bg px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
          >
            <Upload className="h-4 w-4" />
            Ir al inicio
          </button>
        </div>
      </div>
    );
  }

  const filteredSlots = analysis.slots.filter((entry) => {
    if (slotFilter === 'improvable')
      return !entry.excludedFromAverage && !entry.isUnique && entry.score < 85;
    if (slotFilter === 'rare')
      return entry.item?.rarity === 'rare' || entry.item?.rarity === 'magic';
    if (slotFilter === 'unique') return entry.isUnique;
    return true;
  });

  const openAffixesTotal = analysis.totalOpenPrefixes + analysis.totalOpenSuffixes;

  const toggleExpanded = (slotKey: string) => {
    setExpandedSlots((prev) => ({ ...prev, [slotKey]: !prev[slotKey] }));
  };

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher + API Keys button (hidden in focused AI result view) */}
      {!(mode === 'ai' && aiResultFocused) && (
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-poe-border bg-poe-panel p-5">
        <div>
          <div className="flex items-center gap-2 text-poe-goldBright">
            <Sparkles className="h-5 w-5" />
            <h2 className="text-base font-semibold">Motor de Análisis y Reemplazos</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {currentBuild.name} · Nivel {currentBuild.level}{' '}
            {currentBuild.ascendancy ?? currentBuild.class} — Equipo, árbol de pasivas y gemas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode !== 'choose' && (
            <div
              className="flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg p-1"
              role="tablist"
              aria-label="Modo de Optimizer"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai'}
                onClick={() => setMode('ai')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'ai'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Brain className="h-3.5 w-3.5" />
                Análisis con IA
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'deterministic'}
                onClick={() => setMode('deterministic')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'deterministic'
                    ? 'bg-poe-gold/20 text-poe-goldBright'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                Determinista
              </button>
            </div>
          )}

          {mode !== 'choose' && (
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label="Weapon Sets Optimizer"
            >
              {availableSets.map((setNum) => {
                const meta = WEAPON_SET_META[setNum];
                const isActive = activeWeaponSet === setNum;
                return (
                  <button
                    key={setNum}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveWeaponSet(setNum)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold tracking-wide transition ${
                      isActive
                        ? meta.activeClass
                        : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition hover:border-sky-400 hover:bg-sky-500/20"
          >
            <KeyRound className="h-3.5 w-3.5" />
            API IA
            {(aiSettings?.hasGeminiKey || aiSettings?.hasGroqKey) && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>
      </div>
      )}

      {/* Mode Selection Landing (2 options) */}
      {mode === 'choose' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode('ai')}
            className="group flex flex-col items-start rounded-xl border border-sky-500/35 bg-poe-panel p-6 text-left transition hover:border-sky-400 hover:bg-sky-500/5"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/15 text-sky-300">
                <Brain className="h-6 w-6" />
              </div>
              <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                Híbrido · LLM
              </span>
            </div>

            <h3 className="mt-4 text-lg font-semibold text-zinc-100 group-hover:text-sky-200">
              Análisis con IA
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Envía un dossier exacto de tu build (equipo, resistencias, nodos reales del árbol de GGG, joyas y gemas/soportes) a <strong className="text-zinc-200">Groq</strong> (por defecto) o a tu <strong className="text-zinc-200">API Key de Google AI Studio (Gemini)</strong> para detectar sinergias y mejoras óptimas.
            </p>

            <div className="mt-4 flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300">
                Equipo
              </span>
              <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300">
                Árbol de pasivas
              </span>
              <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300">
                Gemas y soportes
              </span>
            </div>

            <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
              Abrir análisis con IA
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMode('deterministic')}
            className="group flex flex-col items-start rounded-xl border border-poe-gold/35 bg-poe-panel p-6 text-left transition hover:border-poe-gold hover:bg-poe-gold/5"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-poe-gold/35 bg-poe-gold/15 text-poe-goldBright">
                <Cpu className="h-6 w-6" />
              </div>
              <span className="rounded-full border border-poe-gold/35 bg-poe-gold/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-poe-goldBright">
                100% Local
              </span>
            </div>

            <h3 className="mt-4 text-lg font-semibold text-zinc-100 group-hover:text-poe-goldBright">
              Análisis Determinista
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Instantáneo y sin API key. Puntúa cada slot de 0 a 100 (tiers, huecos P/S, overcap &gt;30%, runas, iLvl), audita el <strong className="text-zinc-200">árbol de pasivas</strong> y las <strong className="text-zinc-200">gemas/soportes</strong>, e incluye el comparador entre builds.
            </p>

            <div className="mt-4 flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300">
                Score global: {analysis.overallScore}/100
              </span>
              <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300">
                Árbol: {passiveAnalysis.score}/100
              </span>
              <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-300">
                Gemas: {gemsAnalysis.score}/100
              </span>
            </div>

            <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-poe-goldBright">
              Abrir análisis determinista
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>
        </div>
      )}

      {/* AI Mode */}
      {mode === 'ai' && (
        <AiAnalysisPanel
          build={currentBuild}
          activeWeaponSet={activeWeaponSet}
          equipmentAnalysis={analysis}
          passiveAnalysis={passiveAnalysis}
          gemsAnalysis={gemsAnalysis}
          aiSettings={aiSettings}
          onOpenSettings={() => setSettingsOpen(true)}
          onSwitchToDeterministic={() => {
            setAiResultFocused(false);
            setMode('deterministic');
          }}
          onTreeLoaded={() => setTreeVersion((v) => v + 1)}
          onResultViewChange={setAiResultFocused}
        />
      )}

      {/* Deterministic Mode */}
      {mode === 'deterministic' && (
        <div className="space-y-6">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDeterministicTab('analysis')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                deterministicTab === 'analysis'
                  ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
                  : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Equipo, Árbol y Gemas
            </button>
            <button
              type="button"
              onClick={() => setDeterministicTab('compare')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                deterministicTab === 'compare'
                  ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
                  : 'border-poe-border bg-poe-panel text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <GitCompare className="h-3.5 w-3.5" />
              Comparar Builds
            </button>
          </div>

          {deterministicTab === 'compare' ? (
            <ComparisonPanel currentBuild={currentBuild} activeWeaponSet={activeWeaponSet} />
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Score global de equipo
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className={`text-3xl font-bold ${scoreColorClass(analysis.overallScore)}`}>
                      {analysis.overallScore}
                    </span>
                    <span className="text-xs text-zinc-500">/ 100</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-poe-gold"
                      style={{ width: `${analysis.overallScore}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Prioridad #1 de mejora
                  </div>
                  <div className="mt-1 text-lg font-bold text-zinc-100">
                    {analysis.topPrioritySlots.length > 0
                      ? SLOT_LABELS[analysis.topPrioritySlots[0]]
                      : 'Ninguna urgente'}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    {analysis.topPrioritySlots.length > 1
                      ? `Siguientes: ${analysis.topPrioritySlots
                          .slice(1)
                          .map((s) => SLOT_LABELS[s])
                          .join(', ')}`
                      : `${analysis.rareCount} raros · ${analysis.uniqueCount} únicos`}
                  </div>
                </div>

                <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Árbol / Gemas
                  </div>
                  <div className="mt-1 flex items-baseline gap-3">
                    <span className={`text-2xl font-bold ${scoreColorClass(passiveAnalysis.score)}`}>
                      {passiveAnalysis.score}
                      <span className="ml-0.5 text-[10px] font-normal text-zinc-500">Árbol</span>
                    </span>
                    <span className="text-zinc-700">·</span>
                    <span className={`text-2xl font-bold ${scoreColorClass(gemsAnalysis.score)}`}>
                      {gemsAnalysis.score}
                      <span className="ml-0.5 text-[10px] font-normal text-zinc-500">Gemas</span>
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    {openAffixesTotal} huecos P/S libres · {analysis.totalEmptyRuneSockets} runas vacías
                  </div>
                </div>

                <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Alertas globales
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span
                      className={`text-2xl font-bold ${
                        analysis.globalAlerts.length > 0 ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {analysis.globalAlerts.length}
                    </span>
                    <span className="text-xs text-zinc-400">
                      {analysis.globalAlerts.length === 1 ? 'alerta activa' : 'alertas activas'}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-zinc-400">
                    {analysis.globalAlerts.length > 0
                      ? analysis.globalAlerts[0].title
                      : 'Resistencias en rango óptimo'}
                  </div>
                </div>
              </div>

              {/* Global Alerts */}
              {analysis.globalAlerts.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <ShieldAlert className="h-4 w-4" />
                    Alertas de la build
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {analysis.globalAlerts.map((alert, idx) => (
                      <div
                        key={`${alert.kind}-${idx}`}
                        className={`rounded-lg border px-3 py-2 text-xs ${SEVERITY_STYLE[alert.severity]}`}
                      >
                        <div className="font-semibold">{alert.title}</div>
                        <div className="mt-0.5 text-[11px] opacity-90">{alert.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Resistance & Overcap Matrix */}
              <ResistanceAuditPanel resistances={analysis.resistances} />

              {/* Passive Tree & Gems Deterministic Audit */}
              <PassiveAndGemsAuditPanel
                passiveAnalysis={passiveAnalysis}
                gemsAnalysis={gemsAnalysis}
                isLoadingTree={isLoadingTree}
                onLoadGggTree={() => void handleLoadGggTree()}
              />

              {/* Slot Ranking */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
                      Ranking de slots (peor → mejor)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Haz clic en la flecha de cada objeto para ver el desglose exacto de penalizaciones y recomendaciones.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `Todos (${analysis.slots.length})` },
                        {
                          id: 'improvable',
                          label: `Mejorables (${
                            analysis.slots.filter(
                              (s) => !s.excludedFromAverage && !s.isUnique && s.score < 85
                            ).length
                          })`,
                        },
                        { id: 'rare', label: `Raros (${analysis.rareCount + analysis.magicCount})` },
                        { id: 'unique', label: `Únicos (${analysis.uniqueCount})` },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setSlotFilter(pill.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                          slotFilter === pill.id
                            ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
                            : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredSlots.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-poe-border bg-poe-panel/60 p-6 text-center text-xs text-zinc-500">
                    Ningún slot coincide con el filtro seleccionado.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredSlots.map((entry) => {
                      const rankIndex = analysis.slots.indexOf(entry) + 1;
                      const slotKey = `${entry.slot}-${entry.weaponSet ?? 'shared'}`;
                      return (
                        <SlotAnalysisCard
                          key={slotKey}
                          rank={rankIndex}
                          entry={entry}
                          expanded={Boolean(expandedSlots[slotKey])}
                          onToggle={() => toggleExpanded(slotKey)}
                          onInspect={() =>
                            inspectSlot(entry.slot, entry.weaponSet ?? activeWeaponSet)
                          }
                          onPlanCraft={() => {
                            setSelectedSlot(entry.slot);
                            setActiveSection('crafting');
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <AiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSettingsUpdated={(updated) => setAiSettings(updated)}
      />
    </div>
  );
}
