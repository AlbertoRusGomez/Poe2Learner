import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Flame,
  GitBranch,
  Hammer,
  KeyRound,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Skull,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import { GemIcon } from '@/components/character/GemIcon';
import { ItemIcon } from '@/components/character/ItemIcon';
import {
  PassiveTreeModal,
  PassiveTreePreview,
} from '@/components/passive-tree/PassiveTreePreview';
import {
  getLatestAiReport,
  runAiAnalysisWithTools,
  saveAiReport,
  sendAiChatMessage,
} from '@/core/ai/aiService';
import { validateAiReport } from '@/core/ai/aiValidator';
import {
  buildAiAnalysisPrompt,
  buildChatToReportPatchPrompt,
  mergeChatPatchIntoReport,
  parseAiReportText,
} from '@/core/ai/buildDossier';
import {
  downloadBuildFile,
  exportToNativeBuildJson,
} from '@/core/exporter/buildExporter';
import {
  applyProposedChangesToBuild,
  buildEnrichedProposedItemDiff,
  buildEnrichedProposedSkillDiff,
  findMatchingSkillDiff,
  inspectSkillUpgradeability,
  type AppliedEquipmentDiff,
  type AppliedSkillDiff,
} from '@/core/optimizer/buildPatcher';
import {
  computeBuildConstraints,
  suggestAttributeNodeRebalance,
} from '@/core/optimizer/buildConstraints';
import {
  estimateBuildDpsImpact,
  estimateSkillDpsDelta,
  estimateSkillDpsMap,
  type SkillDpsEntry,
} from '@/core/optimizer/dpsEstimator';
import { buildPassiveTreeUpgradePlan } from '@/core/optimizer/passiveTreePlanner';
import { analyzePassiveTree } from '@/core/optimizer/passiveAndGemsAnalyzer';
import {
  fetchOfficialPassiveTree,
  getCachedOfficialPassiveTree,
} from '@/core/passive-tree/treeData';
import { resolveRealPoE2SupportGem } from '@/core/gems/gemIcons';
import rawGemMetadata from '../../../data/poe2-gem-metadata.json';
import {
  getEquipmentForWeaponSet,
  projectStatsComparison,
} from '@/core/stats/statsCalculator';
import { useBuildStore } from '@/store/useBuildStore';
import { useMarketStore } from '@/store/useMarketStore';
import {
  buildPoE2TradeUrl,
  type TradeStatusOption,
} from '@/core/trade/tradeLinkBuilder';
import type {
  ActiveWeaponSet,
  AiAnalysisReport,
  AiOptimizationPreference,
  AiProvider,
  AiRecommendationPriority,
  AiSettingsPublic,
  BuildAnalysisSummary,
  CharacterBuild,
  CraftingBudgetTier,
  EquipmentSlot,
  EquippedItem,
  GemsAnalysis,
  ItemRarity,
  PassiveTreeAnalysis,
  SkillGroup,
} from '@/types';
import { EQUIPMENT_SLOTS } from '@/types';
import {
  AI_PREFERENCE_OPTIONS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
} from '@/types/ai';
import { AiChatPanel } from './AiChatPanel';

type AiSubTab = 'report' | 'chat';

interface AiAnalysisPanelProps {
  build: CharacterBuild;
  activeWeaponSet: ActiveWeaponSet;
  equipmentAnalysis: BuildAnalysisSummary;
  passiveAnalysis: PassiveTreeAnalysis;
  gemsAnalysis: GemsAnalysis;
  aiSettings: AiSettingsPublic | null;
  onOpenSettings: () => void;
  onSwitchToDeterministic: () => void;
  onTreeLoaded: () => void;
  onResultViewChange?: (isOpen: boolean) => void;
}

const PRIORITY_STYLE: Record<
  AiRecommendationPriority,
  { label: string; badge: string }
> = {
  critical: {
    label: 'Crítica',
    badge: 'border-red-500/45 bg-red-500/15 text-red-300',
  },
  high: {
    label: 'Alta',
    badge: 'border-orange-500/45 bg-orange-500/15 text-orange-300',
  },
  medium: {
    label: 'Media',
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  low: {
    label: 'Baja',
    badge: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  },
};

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

function matchEquipmentSlot(target: string | undefined): EquipmentSlot | null {
  if (!target) return null;
  const lower = target.toLowerCase();
  for (const slot of EQUIPMENT_SLOTS) {
    if (lower.includes(slot)) return slot;
  }
  if (lower.includes('helmet') || lower.includes('casco') || lower.includes('tiara')) return 'helm';
  if (lower.includes('body') || lower.includes('armour') || lower.includes('pechera') || lower.includes('jacket')) return 'body';
  if (lower.includes('boot') || lower.includes('bota') || lower.includes('shoes')) return 'boots';
  if (lower.includes('glove') || lower.includes('guante')) return 'gloves';
  if (lower.includes('belt') || lower.includes('cintur')) return 'belt';
  if (lower.includes('amulet') || lower.includes('amuleto')) return 'amulet';
  if (lower.includes('ring 1') || lower.includes('anillo 1')) return 'ring1';
  if (lower.includes('ring 2') || lower.includes('anillo 2')) return 'ring2';
  if (lower.includes('main hand') || lower.includes('weapon1')) return 'weapon1';
  if (lower.includes('off hand') || lower.includes('weapon2')) return 'weapon2';
  return null;
}

function isNewlyAddedMod(modText: string, addedList: string[]): boolean {
  const norm = modText.replace(/^T\d+\s*:\s*/i, '').trim().toLowerCase();
  return addedList.some((entry) => {
    const clean = entry.replace(/^T\d+\s*:\s*/i, '').trim().toLowerCase();
    return clean === norm || norm.includes(clean) || clean.includes(norm);
  });
}

function SaveWishlistButton({
  slot,
  itemName,
  baseType,
  ilvl,
  tradeUrl,
  targetModTexts,
}: {
  slot: EquipmentSlot;
  itemName: string;
  baseType: string;
  ilvl: number;
  tradeUrl: string;
  targetModTexts: string[];
}) {
  const wishlist = useMarketStore((state) => state.wishlist);
  const addItem = useMarketStore((state) => state.addItem);
  const isSaved = wishlist.some(
    (w) =>
      w.slot === slot &&
      w.itemName.trim().toLowerCase() === itemName.trim().toLowerCase()
  );

  return (
    <button
      type="button"
      disabled={isSaved}
      onClick={() =>
        addItem({
          slot,
          itemName,
          baseType,
          ilvl,
          tradeUrl,
          targetModTexts,
        })
      }
      title={
        isSaved
          ? 'Ya está guardado en Market → Lista de compras'
          : 'Guardar pieza en Market → Lista de compras'
      }
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
        isSaved
          ? 'cursor-default border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
          : 'border-poe-border bg-poe-bg text-zinc-200 hover:border-poe-gold/60 hover:text-poe-goldBright'
      }`}
    >
      {isSaved ? (
        <BookmarkCheck className="h-3.5 w-3.5" />
      ) : (
        <Bookmark className="h-3.5 w-3.5" />
      )}
      {isSaved ? 'Guardado' : 'Guardar'}
    </button>
  );
}

function InlineEquipmentPreview({
  slot,
  currentItem,
  diff,
  recommendationText,
  overcappedElements,
  craftingBudgetTier,
}: {
  slot: EquipmentSlot;
  currentItem: EquippedItem | null;
  diff: AppliedEquipmentDiff | undefined;
  recommendationText?: string;
  overcappedElements: string[];
  craftingBudgetTier?: CraftingBudgetTier;
}) {
  const [tradeStatus, setTradeStatus] = useState<TradeStatusOption>('securable');
  const openCraftingForSlot = useBuildStore((state) => state.openCraftingForSlot);
  const activeLeague = useMarketStore((state) => state.activeLeague);

  const enrichedDiff = buildEnrichedProposedItemDiff({
    slot,
    currentItem,
    baseDiff: diff,
    recommendationText: recommendationText ?? '',
    overcappedElements,
  });

  const after = enrichedDiff?.after ?? currentItem;
  const before = enrichedDiff?.before ?? currentItem;

  if (!after) {
    return (
      <div className="mt-3 rounded-lg border border-dashed border-poe-border bg-poe-panel/70 p-3 text-[11px] text-zinc-500">
        Slot vacío actualmente ({SLOT_LABELS[slot]}).
      </div>
    );
  }

  const tradeLink = buildPoE2TradeUrl({
    slot,
    item: after,
    diff: enrichedDiff,
    recommendationText,
    league: activeLeague,
    status: tradeStatus,
  });

  const removedPrefixes = enrichedDiff?.removedPrefixes ?? [];
  const addedPrefixes = enrichedDiff?.addedPrefixes ?? [];
  const removedSuffixes = enrichedDiff?.removedSuffixes ?? [];
  const addedSuffixes = enrichedDiff?.addedSuffixes ?? [];
  const removedRunes = enrichedDiff?.removedRunes ?? [];
  const addedRunes = enrichedDiff?.addedRunes ?? [];

  const isFullSwap = Boolean(
    before && before.name.trim().toLowerCase() !== after.name.trim().toLowerCase()
  );
  const visiblePrefixes = after.prefixes.filter(
    (m) => m.text && !/^<[^>]+>$/.test(m.text.trim()) && !/modrange/i.test(m.text)
  );
  const visibleSuffixes = after.suffixes.filter(
    (m) => m.text && !/^<[^>]+>$/.test(m.text.trim()) && !/modrange/i.test(m.text)
  );

  const hasRemoved =
    removedPrefixes.length > 0 ||
    removedSuffixes.length > 0 ||
    removedRunes.length > 0;

  return (
    <div
      className={`mt-3 rounded-lg border bg-poe-panel/95 p-3.5 text-xs ${RARITY_BORDER[after.rarity]}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-poe-border/70 pb-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <ItemIcon item={after} size="md" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-emerald-300">
                {isFullSwap ? 'Sustituye objeto completo' : 'Nuevo objeto propuesto'}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {SLOT_LABELS[slot]}
              </span>
              <span className="rounded bg-zinc-800 px-1.5 py-px font-mono text-[10px] text-zinc-300">
                iLvl {before?.ilvl ?? after.ilvl}
                {before && before.ilvl !== after.ilvl ? ` → ${after.ilvl}` : ''}
              </span>
            </div>
            <div className={`mt-0.5 font-semibold ${RARITY_TITLE[after.rarity]}`}>
              {before && before.name !== after.name ? (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span className="text-zinc-500 line-through">{before.name}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-500" />
                  <span>{after.name}</span>
                </span>
              ) : (
                after.name
              )}
            </div>
            <div className="text-[11px] text-zinc-400">{after.baseType}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] text-zinc-400">
            {visiblePrefixes.length}/3P · {visibleSuffixes.length}/3S
          </span>
          <select
            aria-label={`Modo de compra Trade para ${SLOT_LABELS[slot]}`}
            value={tradeStatus}
            onChange={(e) => setTradeStatus(e.target.value as TradeStatusOption)}
            className="rounded-md border border-poe-border bg-poe-bg px-2 py-1 text-[10px] text-zinc-200 focus:border-poe-gold focus:outline-none"
          >
            <option value="securable">Instant Buyout</option>
            <option value="any">Any</option>
            <option value="available">Instant + In Person</option>
          </select>
          <a
            href={tradeLink.url}
            target="_blank"
            rel="noopener noreferrer"
            title={`Abrir en PoE2 Trade2 (${tradeLink.filterLabels.join(' · ')})`}
            className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/55 bg-poe-gold/15 px-2.5 py-1 text-[11px] font-semibold text-poe-goldBright transition hover:border-poe-goldBright hover:bg-poe-gold/25"
          >
            <Store className="h-3.5 w-3.5" />
            Market
          </a>
          <button
            type="button"
            title={`Ir a Crafting para ${SLOT_LABELS[slot]} con los afijos propuestos`}
            onClick={() =>
              openCraftingForSlot({
                slot,
                baseType: after.baseType,
                ilvl: after.ilvl,
                budgetTier: craftingBudgetTier,
                sourceItemName: after.name,
                targetModTexts: [
                  ...after.prefixes.map((m) => m.text),
                  ...after.suffixes.map((m) => m.text),
                ],
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/45 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 transition hover:border-sky-400 hover:bg-sky-500/25"
          >
            <Hammer className="h-3.5 w-3.5" />
            Craftear
          </button>
          <SaveWishlistButton
            slot={slot}
            itemName={after.name}
            baseType={after.baseType}
            ilvl={after.ilvl}
            tradeUrl={tradeLink.url}
            targetModTexts={[
              ...after.prefixes.map((m) => m.text),
              ...after.suffixes.map((m) => m.text),
            ]}
          />
        </div>
      </div>

      {/* Applied Trade2 filters summary */}
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
        <Store className="mr-0.5 h-3 w-3 text-poe-gold/80" />
        <span className="text-zinc-500">Filtros Trade ({activeLeague}):</span>
        {tradeLink.filterLabels.map((label, fIdx) => (
          <span
            key={fIdx}
            className="rounded border border-poe-border bg-poe-bg px-1.5 py-px text-zinc-300"
          >
            {label}
          </span>
        ))}
      </div>

      {/* FULL RESULTING NEW ITEM (Prefixes & Suffixes with NEW/UPGRADED mods highlighted) */}
      {isFullSwap && visiblePrefixes.length === 0 && visibleSuffixes.length === 0 && (
        <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200/90">
          Sustitución completa: la recomendación no detalló valores numéricos exactos para los nuevos prefijos/sufijos.
        </div>
      )}
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-[11px]">
        <div className="space-y-1 rounded-lg border border-poe-border/70 bg-poe-bg/70 p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Prefijos del nuevo objeto ({visiblePrefixes.length}/3)
          </div>
          {visiblePrefixes.length === 0 ? (
            <div className="text-zinc-600">—</div>
          ) : (
            visiblePrefixes.map((m) => {
              const isNew = isNewlyAddedMod(m.text, addedPrefixes);
              return (
                <div
                  key={m.id}
                  className={`flex items-start justify-between gap-2 rounded px-1.5 py-0.5 ${
                    isNew
                      ? 'border border-emerald-500/35 bg-emerald-500/10 font-medium text-emerald-300'
                      : 'text-sky-300'
                  }`}
                >
                  <span className="flex min-w-0 items-start gap-1">
                    {isNew && <Plus className="mt-0.5 h-3 w-3 shrink-0" />}
                    <span>{m.text}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {isNew && (
                      <span className="rounded bg-emerald-500/20 px-1 py-px text-[9px] font-semibold uppercase text-emerald-200">
                        Nuevo
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-zinc-400">T{m.tier}</span>
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-1 rounded-lg border border-poe-border/70 bg-poe-bg/70 p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Sufijos del nuevo objeto ({visibleSuffixes.length}/3)
          </div>
          {visibleSuffixes.length === 0 ? (
            <div className="text-zinc-600">—</div>
          ) : (
            visibleSuffixes.map((m) => {
              const isNew = isNewlyAddedMod(m.text, addedSuffixes);
              return (
                <div
                  key={m.id}
                  className={`flex items-start justify-between gap-2 rounded px-1.5 py-0.5 ${
                    isNew
                      ? 'border border-emerald-500/35 bg-emerald-500/10 font-medium text-emerald-300'
                      : 'text-indigo-200'
                  }`}
                >
                  <span className="flex min-w-0 items-start gap-1">
                    {isNew && <Plus className="mt-0.5 h-3 w-3 shrink-0" />}
                    <span>{m.text}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {isNew && (
                      <span className="rounded bg-emerald-500/20 px-1 py-px text-[9px] font-semibold uppercase text-emerald-200">
                        Nuevo
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-zinc-400">T{m.tier}</span>
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Runes / Soul Cores & sockets section (always shown when item has runes, rune changes, or new socket) */}
      {(() => {
        const beforeSockets = before?.maxRuneSockets ?? before?.runes?.length ?? 0;
        const afterSockets = after.maxRuneSockets ?? after.runes?.length ?? 0;
        const socketAdded = afterSockets > beforeSockets;
        const hasAnyRuneInfo =
          (after.runes?.length ?? 0) > 0 ||
          addedRunes.length > 0 ||
          removedRunes.length > 0 ||
          socketAdded;

        if (!hasAnyRuneInfo) return null;

        return (
          <div className="mt-2.5 rounded-lg border border-poe-border/70 bg-poe-bg/70 p-2.5 text-[11px]">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Runas / Soul Cores ({after.runes?.length ?? 0}
                {afterSockets > 0 ? `/${afterSockets}` : ''} huecos)
              </span>
              {socketAdded && (
                <span className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-px text-[10px] font-semibold text-sky-200">
                  <Plus className="h-3 w-3" />
                  +{afterSockets - beforeSockets} Hueco (Artificer&apos;s Orb)
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(after.runes ?? []).map((r, i) => {
                const isNew = addedRunes.some(
                  (ar) => ar.trim().toLowerCase() === r.name.trim().toLowerCase()
                );
                return (
                  <span
                    key={`cur-r-${i}`}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${
                      isNew
                        ? 'border-emerald-500/40 bg-emerald-500/15 font-medium text-emerald-300'
                        : 'border-poe-border bg-poe-panel text-zinc-200'
                    }`}
                  >
                    {isNew && <Plus className="h-3 w-3 shrink-0" />}
                    <span>{r.name}</span>
                    {isNew && (
                      <span className="rounded bg-emerald-500/20 px-1 py-px text-[9px] font-semibold uppercase text-emerald-200">
                        Nueva
                      </span>
                    )}
                  </span>
                );
              })}
              {addedRunes
                .filter(
                  (ar) =>
                    !(after.runes ?? []).some(
                      (r) => r.name.trim().toLowerCase() === ar.trim().toLowerCase()
                    )
                )
                .map((ar, i) => (
                  <span
                    key={`extra-ar-${i}`}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300"
                  >
                    <Plus className="h-3 w-3 shrink-0" />
                    <span>{ar}</span>
                    <span className="rounded bg-emerald-500/20 px-1 py-px text-[9px] font-semibold uppercase text-emerald-200">
                      Nueva
                    </span>
                  </span>
                ))}
            </div>
          </div>
        );
      })()}

      {/* Compact record of replaced/removed old mods */}
      {hasRemoved && (
        <div className="mt-2.5 space-y-1 border-t border-poe-border/60 pt-2 text-[11px]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Reemplaza del equipo actual
          </div>
          {removedPrefixes.map((m, i) => (
            <div key={`rp-${i}`} className="flex items-start gap-1.5 text-red-300/80 line-through">
              <Minus className="mt-0.5 h-3 w-3 shrink-0" />
              <span>[P] {m}</span>
            </div>
          ))}
          {removedSuffixes.map((m, i) => (
            <div key={`rs-${i}`} className="flex items-start gap-1.5 text-red-300/80 line-through">
              <Minus className="mt-0.5 h-3 w-3 shrink-0" />
              <span>[S] {m}</span>
            </div>
          ))}
          {removedRunes.map((r, i) => (
            <div key={`rr-${i}`} className="flex items-start gap-1.5 text-red-300/80 line-through">
              <Minus className="mt-0.5 h-3 w-3 shrink-0" />
              <span>[Runa] {r}</span>
            </div>
          ))}
        </div>
      )}

      {enrichedDiff?.reason && (
        <p className="mt-2 border-t border-poe-border/60 pt-2 text-[11px] text-zinc-400">
          {enrichedDiff.reason}
        </p>
      )}
    </div>
  );
}

const GEM_METADATA_SKILLS = (rawGemMetadata as { skills: Record<string, string>; supports: Record<string, string> }).skills;
const GEM_METADATA_SUPPORTS = (rawGemMetadata as { skills: Record<string, string>; supports: Record<string, string> }).supports;

function titleCaseGem(key: string): string {
  return key
    .split(' ')
    .filter(Boolean)
    .map((w) => {
      if (/^(i|ii|iii|iv|v|vi)$/i.test(w)) return w.toUpperCase();
      if (w === 'of' || w === 'the' || w === 'on' || w === 'to') return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

interface ProposedNewSkillVisual {
  primarySkillName: string;
  extraSkills: string[];
  addSupports: Array<{ name: string; originalName?: string }>;
  removeSkills: string[];
  unverifiedNotes: string[];
}

function extractProposedNewSkillVisual(
  build: CharacterBuild,
  target: string | undefined,
  recommendationText: string
): ProposedNewSkillVisual | null {
  const combined = `${target ?? ''} ${recommendationText}`;
  const combinedLower = combined.toLowerCase();
  const equippedLower = new Set(build.skills.map((s) => s.name.trim().toLowerCase()));

  // 1. Find real PoE2 active/meta skills mentioned in target or recommendation (not already equipped)
  const foundSkills: string[] = [];
  const sortedSkillKeys = Object.keys(GEM_METADATA_SKILLS)
    .filter((k) => k.length >= 4 && !k.startsWith('[dnt]'))
    .sort((a, b) => b.length - a.length);

  for (const key of sortedSkillKeys) {
    if (equippedLower.has(key)) continue;
    // Ignore short ambiguous skill names like "snap" when it's actually part of "cold snap"
    if (key === 'snap' && /cold\s+snap/i.test(combinedLower)) continue;
    const pat = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (pat.test(combinedLower)) {
      const display = titleCaseGem(key);
      if (!foundSkills.some((s) => s.toLowerCase() === display.toLowerCase())) {
        foundSkills.push(display);
      }
      if (foundSkills.length >= 3) break;
    }
  }

  // 2. Find real PoE2 support gems mentioned (plus PoE1->PoE2 alias mapping)
  const addSupports: Array<{ name: string; originalName?: string }> = [];
  const seenSup = new Set<string>();
  const registerSup = (rawName: string) => {
    const resolved = resolveRealPoE2SupportGem(rawName);
    const norm = resolved.canonicalName.toLowerCase();
    if (!resolved.isVerifiedPoE2 && !GEM_METADATA_SUPPORTS[norm]) return;
    if (seenSup.has(norm)) return;
    seenSup.add(norm);
    addSupports.push({
      name: titleCaseGem(resolved.canonicalName),
      originalName: resolved.originalName ? titleCaseGem(resolved.originalName) : undefined,
    });
  };

  // Match explicit PoE1/alias phrases first
  for (const aliasPhrase of [
    'increased area of effect',
    'concentrated effect',
    'increased critical hit chance',
    'increased critical hit damage',
    'faster attacks',
    'faster casting',
    'melee physical damage',
  ]) {
    if (combinedLower.includes(aliasPhrase)) {
      registerSup(aliasPhrase);
    }
  }

  const sortedSupKeys = Object.keys(GEM_METADATA_SUPPORTS)
    .filter((k) => k.length >= 5 && !/\s+(?:i|ii|iii|iv|v|vi)$/i.test(k))
    .sort((a, b) => b.length - a.length);
  for (const key of sortedSupKeys) {
    if (foundSkills.some((s) => s.toLowerCase() === key)) continue;
    const pat = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (pat.test(combinedLower)) {
      registerSup(key);
      if (addSupports.length >= 5) break;
    }
  }

  // 3. Detect if the text asks to replace/remove an currently equipped skill
  const removeSkills: string[] = [];
  for (const eq of build.skills) {
    const esc = eq.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (
      new RegExp(
        `(?:quit(?:a|ar)|reemplaz(?:a|ar)|sustituy(?:e|e|r)|retir(?:a|ar)|remove|replace)[^.;,\\n]{0,35}\\b${esc}\\b`,
        'i'
      ).test(combined)
    ) {
      removeSkills.push(eq.name);
    }
  }

  // 4. Flag common unrecognised phrases if user sees them in the text
  const unverifiedNotes: string[] = [];
  if (/cast\s+on\s+damage/i.test(combinedLower) && !GEM_METADATA_SKILLS['cast on damage']) {
    unverifiedNotes.push(
      '«Cast on Damage» no existe con ese nombre en PoE2 (prueba «Cast on Critical» o «Cast on Elemental Ailment»).'
    );
  }

  if (foundSkills.length === 0 && addSupports.length === 0) {
    return null;
  }

  const primarySkillName = foundSkills[0] ?? addSupports[0]?.name ?? 'Nueva gema';
  return {
    primarySkillName,
    extraSkills: foundSkills.slice(1),
    addSupports,
    removeSkills,
    unverifiedNotes,
  };
}

function InlineNewSkillPreview({ proposal }: { proposal: ProposedNewSkillVisual }) {
  return (
    <div className="mt-3 space-y-2.5 rounded-lg border border-emerald-500/30 bg-poe-panel/95 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-poe-border/70 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <GemIcon name={proposal.primarySkillName} size="md" />
          <span className="font-semibold text-zinc-100">{proposal.primarySkillName}</span>
          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-px text-[10px] font-semibold text-emerald-300">
            <Plus className="h-3 w-3" />
            Nueva gema
          </span>
          {proposal.extraSkills.map((sk) => (
            <span
              key={sk}
              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-200"
            >
              <GemIcon name={sk} size="sm" />
              <Plus className="h-3 w-3" />
              {sk}
            </span>
          ))}
        </div>
        <span className="text-[10px] text-zinc-400">
          {proposal.removeSkills.length > 0
            ? 'Sustituye habilidad equipada'
            : 'Añadir en hueco de gema libre'}
        </span>
      </div>

      {proposal.addSupports.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Soportes propuestos (+{proposal.addSupports.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {proposal.addSupports.map((sup) => (
              <span
                key={sup.name}
                title={
                  sup.originalName
                    ? `Alias mapeado desde "${sup.originalName}"`
                    : `Soporte PoE2 verificado`
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-200"
              >
                <GemIcon name={sup.name} size="sm" />
                <Plus className="h-3 w-3 shrink-0" />
                <span>{sup.name}</span>
                {sup.originalName && (
                  <span className="text-[9px] text-emerald-300/75">
                    (antes: {sup.originalName})
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {proposal.removeSkills.length > 0 ? (
        <div className="space-y-1 border-t border-poe-border/60 pt-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Quitar de tu build actual
          </div>
          <div className="flex flex-wrap gap-1.5">
            {proposal.removeSkills.map((rem) => (
              <span
                key={rem}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/15 px-2 py-1 text-[11px] text-red-200 line-through"
              >
                <GemIcon name={rem} size="sm" />
                <Minus className="h-3 w-3 shrink-0" />
                <span>{rem}</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-zinc-400">
          No indica quitar ninguna gema equipada: añádela en un hueco libre o decide qué habilidad secundaria quieres sustituir.
        </p>
      )}

      {proposal.unverifiedNotes.length > 0 && (
        <div className="space-y-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
          {proposal.unverifiedNotes.map((note, nIdx) => (
            <div key={nIdx} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" />
              <span>{note}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InlineSkillPreview({
  build,
  skill,
  diff,
  recommendationText,
  skillDpsMap,
}: {
  build: CharacterBuild;
  skill: SkillGroup | undefined;
  diff: AppliedSkillDiff | undefined;
  recommendationText?: string;
  skillDpsMap: Record<string, SkillDpsEntry>;
}) {
  const enrichedDiff = buildEnrichedProposedSkillDiff({
    skill,
    baseDiff: diff,
    recommendationText: recommendationText ?? '',
  });

  if (!skill && !enrichedDiff) return null;

  const name = enrichedDiff?.skillName ?? skill?.name ?? 'Habilidad';
  const beforeLv = enrichedDiff?.beforeLevel ?? skill?.level ?? 20;
  const afterLv = enrichedDiff?.afterLevel ?? skill?.level ?? 20;
  const beforeQ = enrichedDiff?.beforeQuality ?? skill?.quality;
  const afterQ = enrichedDiff?.afterQuality;
  const hasQualityUpgrade =
    afterQ !== undefined && (beforeQ === undefined || afterQ > beforeQ);
  const kept = enrichedDiff ? enrichedDiff.keptSupports : (skill?.supports ?? []);
  const removed = enrichedDiff?.removedSupports ?? [];
  const added = enrichedDiff?.addedSupports ?? [];
  const totalAfter = kept.length + added.length;

  const dpsEvo = estimateSkillDpsDelta({
    build,
    skillName: skill?.name ?? enrichedDiff?.skillName,
    diff: enrichedDiff,
    skillDpsMap,
  });

  const upgradeNotice = skill ? inspectSkillUpgradeability(skill) : null;
  const isDamageSkill = Boolean(skill && (skillDpsMap[skill.name]?.dps ?? 0) > 0);

  return (
    <div className="mt-3 rounded-lg border border-poe-border bg-poe-panel/95 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-poe-border/70 pb-2.5">
        <div className="flex items-center gap-2.5">
          <GemIcon name={name} size="md" />
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-zinc-100">{name}</span>
              {(added.length > 0 || removed.length > 0) && (
                <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-px text-[9px] font-semibold text-emerald-300">
                  +{added.length} / −{removed.length}
                </span>
              )}
              {hasQualityUpgrade && (
                <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-px text-[9px] font-semibold text-sky-200">
                  Q{beforeQ !== undefined ? `${beforeQ}% → ` : ''}{afterQ}%
                </span>
              )}
            </div>
            <div className="text-[10px] text-zinc-400">
              {totalAfter}/5 soportes resultantes
            </div>
          </div>
        </div>
        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-poe-goldBright">
          Lv {beforeLv}
          {beforeLv !== afterLv ? ` → ${afterLv}` : ''}
          {beforeQ !== undefined && !hasQualityUpgrade ? ` · Q${beforeQ}%` : ''}
        </span>
      </div>

      {/* Per-skill DPS evolution (matches top Optimizer DPS card) */}
      {dpsEvo && (
        <div
          className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
            dpsEvo.trend === 'up'
              ? 'border-emerald-500/35 bg-emerald-950/20'
              : dpsEvo.trend === 'down'
                ? 'border-red-500/35 bg-red-950/20'
                : 'border-poe-border bg-poe-bg/70'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                DPS actual
              </div>
              <div className="font-mono text-sm font-bold text-zinc-100">
                {dpsEvo.currentDps.toLocaleString()}
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" />
            <div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                DPS tras cambio
              </div>
              <div
                className={`font-mono text-sm font-bold ${
                  dpsEvo.trend === 'up'
                    ? 'text-emerald-300'
                    : dpsEvo.trend === 'down'
                      ? 'text-red-300'
                      : 'text-zinc-200'
                }`}
              >
                {dpsEvo.estimatedDps.toLocaleString()}
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
              dpsEvo.trend === 'up'
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : dpsEvo.trend === 'down'
                  ? 'border-red-500/45 bg-red-500/15 text-red-300'
                  : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
            }`}
          >
            {dpsEvo.trend === 'up' && <TrendingUp className="h-3 w-3" />}
            {dpsEvo.trend === 'down' && <TrendingDown className="h-3 w-3" />}
            {dpsEvo.deltaDps > 0 ? '+' : ''}
            {dpsEvo.deltaDps.toLocaleString()} ({dpsEvo.deltaPct > 0 ? '+' : ''}
            {dpsEvo.deltaPct}%)
          </span>
        </div>
      )}

      {/* Gem upgradeability callout (quality <20% / unknown / level <20) */}
      {isDamageSkill &&
        upgradeNotice &&
        ((upgradeNotice.qualityStatus !== 'max' && !hasQualityUpgrade) ||
          (upgradeNotice.needsLevel && afterLv < 20)) && (
          <div className="mt-2.5 flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <div className="space-y-0.5">
              {upgradeNotice.qualityStatus === 'below_max' && !hasQualityUpgrade && (
                <div>
                  <strong>Calidad mejorable ({upgradeNotice.currentQuality}% → 20%):</strong>{' '}
                  usa <em>Gemcutter&apos;s Prism</em> en <strong>{name}</strong> para subirla al 20%
                  (+{Math.round((20 - (upgradeNotice.currentQuality ?? 0)) * 0.35 * 10) / 10}% DPS est.).
                </div>
              )}
              {upgradeNotice.qualityStatus === 'unknown' && !hasQualityUpgrade && (
                <div>
                  <strong>Calidad no registrada en la build:</strong> verifica si{' '}
                  <strong>{name}</strong> está al 20% de calidad; si no, súbela con{' '}
                  <em>Gemcutter&apos;s Prism</em> para ganar DPS extra.
                </div>
              )}
              {upgradeNotice.needsLevel && afterLv < 20 && (
                <div>
                  <strong>Nivel mejorable (Lv {upgradeNotice.currentLevel} → 20):</strong>{' '}
                  subir <strong>{name}</strong> a Lv 20 con <em>Uncut Skill Gems</em> suele dar una
                  mejora directa de DPS.
                </div>
              )}
            </div>
          </div>
        )}

      {/* Resulting support link setup (kept + newly added in emerald) */}
      <div className="mt-2.5">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          {added.length > 0 || removed.length > 0
            ? `Soportes resultantes (${totalAfter}/5)`
            : `Soportes equipados (${totalAfter}/5)`}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {kept.map((sup, i) => (
            <span
              key={`kept-${i}`}
              className="inline-flex items-center gap-1.5 rounded border border-poe-border bg-poe-bg py-0.5 pl-1 pr-2 text-[11px] text-zinc-300"
            >
              <GemIcon name={sup} size="sm" />
              {sup}
            </span>
          ))}
          {added.map((sup, i) => {
            const resolved = resolveRealPoE2SupportGem(sup);
            return (
              <a
                key={`add-${i}`}
                href={resolved.poe2dbUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  resolved.originalName
                    ? `PoE2: ${resolved.canonicalName} (IA dijo "${resolved.originalName}") — Ver en PoE2DB`
                    : `${resolved.canonicalName} — Ver efecto exacto en PoE2DB`
                }
                className={`inline-flex items-center gap-1.5 rounded border py-0.5 pl-1.5 pr-2 text-[11px] font-medium transition hover:brightness-110 ${
                  resolved.isVerifiedPoE2
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
              >
                <Plus className="h-3 w-3 shrink-0" />
                <GemIcon name={resolved.canonicalName} size="sm" />
                <span>{resolved.canonicalName}</span>
                <span
                  className={`rounded px-1 py-px text-[9px] font-semibold uppercase ${
                    resolved.isVerifiedPoE2
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'bg-amber-500/25 text-amber-200'
                  }`}
                >
                  {resolved.isVerifiedPoE2 ? 'Añadir' : 'Verificar'}
                </span>
                <ExternalLink className="h-2.5 w-2.5 opacity-70" />
              </a>
            );
          })}
        </div>
      </div>

      {/* Removed supports to make room */}
      {removed.length > 0 && (
        <div className="mt-2.5 border-t border-poe-border/60 pt-2">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Se quitan para hacer hueco
          </div>
          <div className="flex flex-wrap gap-1.5">
            {removed.map((sup, i) => (
              <span
                key={`rem-${i}`}
                className="inline-flex items-center gap-1.5 rounded border border-orange-400/45 bg-orange-500/15 py-0.5 pl-1.5 pr-2 text-[11px] text-orange-200 line-through"
              >
                <Minus className="h-3 w-3 text-orange-300" />
                <GemIcon name={sup} size="sm" />
                <span>{sup}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {enrichedDiff?.reason && (
        <p className="mt-2 border-t border-poe-border/60 pt-2 text-[11px] text-zinc-400">
          {enrichedDiff.reason}
        </p>
      )}
    </div>
  );
}

export function AiAnalysisPanel({
  build,
  activeWeaponSet,
  equipmentAnalysis,
  passiveAnalysis,
  gemsAnalysis,
  aiSettings,
  onOpenSettings,
  onSwitchToDeterministic,
  onTreeLoaded,
  onResultViewChange,
}: AiAnalysisPanelProps) {
  const [selectedProvider, setSelectedProvider] = useState<AiProvider>(
    aiSettings?.defaultProvider ?? 'groq'
  );
  const [subTab, setSubTab] = useState<AiSubTab>('report');
  const [isResultViewOpen, setIsResultViewOpen] = useState(false);
  const [selectedPreferences, setSelectedPreferences] = useState<AiOptimizationPreference[]>([]);
  const [customGoal, setCustomGoal] = useState('');
  const [rawReport, setRawReport] = useState<AiAnalysisReport | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [treeViewMode, setTreeViewMode] = useState<'after' | 'before'>('after');
  const [treePlanMode, setTreePlanMode] = useState<'leveling' | 'respec'>('respec');
  const [isTreeModalOpen, setIsTreeModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const openResultView = (nextTab: AiSubTab = 'report') => {
    setSubTab(nextTab);
    setIsResultViewOpen(true);
    onResultViewChange?.(true);
    document.querySelector('main')?.scrollTo({ top: 0 });
  };

  const closeResultView = () => {
    setIsResultViewOpen(false);
    onResultViewChange?.(false);
    document.querySelector('main')?.scrollTo({ top: 0 });
  };

  useEffect(() => {
    return () => {
      onResultViewChange?.(false);
    };
  }, [onResultViewChange]);

  useEffect(() => {
    if (aiSettings?.defaultProvider) {
      setSelectedProvider(aiSettings.defaultProvider);
    }
  }, [aiSettings?.defaultProvider]);

  useEffect(() => {
    let cancelled = false;
    void getLatestAiReport(build.id, activeWeaponSet).then((cached) => {
      if (!cancelled) {
        setRawReport(cached);
        if (cached?.preferences) {
          setSelectedPreferences(cached.preferences);
        }
        if (cached?.customGoal) {
          setCustomGoal(cached.customGoal);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeWeaponSet, build.id]);

  const cachedTree = useMemo(() => {
    void passiveAnalysis.enrichedWithGgg;
    return getCachedOfficialPassiveTree();
  }, [passiveAnalysis.enrichedWithGgg]);

  const overcappedElements = useMemo(() => {
    return (['fire', 'cold', 'lightning'] as const).filter(
      (el) => equipmentAnalysis.resistances[el].overcap > 30
    );
  }, [equipmentAnalysis.resistances]);

  const currentEquipment = useMemo(
    () => getEquipmentForWeaponSet(build, activeWeaponSet),
    [activeWeaponSet, build]
  );

  const buildConstraints = useMemo(
    () => computeBuildConstraints(build, activeWeaponSet, cachedTree),
    [activeWeaponSet, build, cachedTree]
  );

  const attributeRebalance = useMemo(
    () => suggestAttributeNodeRebalance(build, activeWeaponSet, cachedTree),
    [activeWeaponSet, build, cachedTree]
  );

  // Always run the deterministic anti-hallucination validator on both fresh and cached reports.
  const report = useMemo(() => {
    if (!rawReport) return null;
    return validateAiReport(
      rawReport,
      build,
      activeWeaponSet,
      cachedTree,
      selectedPreferences.length > 0 ? selectedPreferences : rawReport.preferences
    ).report;
  }, [activeWeaponSet, build, cachedTree, rawReport, selectedPreferences]);

  const patch = useMemo(() => {
    return applyProposedChangesToBuild(
      build,
      report?.proposedChanges,
      activeWeaponSet,
      cachedTree
    );
  }, [activeWeaponSet, build, cachedTree, report?.proposedChanges]);

  const statsComparison = useMemo(() => {
    if (!report) return null;
    return projectStatsComparison(build, patch.proposedBuild, activeWeaponSet);
  }, [activeWeaponSet, build, patch.proposedBuild, report]);

  // Real connected GGG passive tree plan (uses AI nodes when valid, otherwise computes
  // concrete unallocated connected paths + safe leaf refunds honoring character level).
  const treePlan = useMemo(() => {
    if (!report) return null;
    const goalText = [
      customGoal,
      ...report.passiveTreeRecommendations.map((r) => `${r.title} ${r.recommendedChange}`),
    ].join(' ');
    return buildPassiveTreeUpgradePlan({
      build,
      treeData: cachedTree,
      aiAddedNodes: patch.addedNodes,
      aiRemovedNodes: patch.removedNodes,
      preferences: selectedPreferences.length > 0 ? selectedPreferences : report.preferences ?? [],
      goalText,
      planMode: treePlanMode,
    });
  }, [
    build,
    cachedTree,
    customGoal,
    patch.addedNodes,
    patch.removedNodes,
    report,
    selectedPreferences,
    treePlanMode,
  ]);

  const effectiveAddedNodes = treePlan?.addedNodes ?? patch.addedNodes;
  const effectiveRemovedNodes = treePlan?.removedNodes ?? patch.removedNodes;
  const effectiveLevelingNodes = treePlan?.levelingNodes ?? [];

  // Baseline per-skill DPS map (consistent with Character Overview)
  const skillDpsMap = useMemo(() => estimateSkillDpsMap(build), [build]);

  // Deterministic upgrades detected directly from skill gem quality/level
  const detectedGemUpgrades = useMemo(() => {
    const upgrades: Array<{
      skill: SkillGroup;
      notice: ReturnType<typeof inspectSkillUpgradeability>;
      dpsEvo: ReturnType<typeof estimateSkillDpsDelta>;
    }> = [];

    const hasAnyKnownQuality = build.skills.some((s) => typeof s.quality === 'number');
    const damagingSkills = build.skills.filter((s) => (skillDpsMap[s.name]?.dps ?? 0) > 0);

    for (const skill of damagingSkills) {
      const notice = inspectSkillUpgradeability(skill);
      const hasKnownUpgrade = notice.qualityStatus === 'below_max' || notice.needsLevel;
      if (!hasKnownUpgrade) continue;

      const syntheticDiff: AppliedSkillDiff = {
        skillName: skill.name,
        beforeLevel: skill.level,
        afterLevel: notice.needsLevel ? 20 : skill.level,
        ...(skill.quality !== undefined ? { beforeQuality: skill.quality } : {}),
        ...(notice.qualityStatus === 'below_max' ? { afterQuality: 20 } : {}),
        keptSupports: skill.supports,
        removedSupports: [],
        addedSupports: [],
      };
      const dpsEvo = estimateSkillDpsDelta({
        build,
        skillName: skill.name,
        diff: syntheticDiff,
        skillDpsMap,
      });
      upgrades.push({ skill, notice, dpsEvo });
    }

    return {
      upgrades,
      hasAnyKnownQuality,
      damagingSkills,
    };
  }, [build, skillDpsMap]);

  // Deterministic before → after DPS impact computed from real proposed equipment, gem & tree changes
  const dpsImpact = useMemo(() => {
    if (!report) return null;

    const eqDiffEntries = report.equipmentRecommendations.map((rec) => {
      const slot = matchEquipmentSlot(rec.target);
      if (!slot) return { label: rec.title, diff: undefined };
      const baseDiff = patch.equipmentDiffs.find((d) => d.slot === slot);
      const enriched = buildEnrichedProposedItemDiff({
        slot,
        currentItem: currentEquipment[slot],
        baseDiff,
        recommendationText: `${rec.recommendedChange} ${rec.expectedImpact}`,
        overcappedElements,
      });
      return { label: SLOT_LABELS[slot], diff: enriched };
    });

    const skillDiffEntries = report.gemsRecommendations.map((rec) => {
      const skill = build.skills.find(
        (s) =>
          s.name.toLowerCase() === (rec.target ?? '').toLowerCase() ||
          rec.title.toLowerCase().includes(s.name.toLowerCase())
      );
      const recommendationText = `${rec.title} ${rec.recommendedChange}`;
      const baseDiff = findMatchingSkillDiff(skill, patch.skillDiffs, recommendationText);
      const enriched = buildEnrichedProposedSkillDiff({
        skill,
        baseDiff,
        recommendationText,
      });
      return { label: skill?.name ?? rec.title, diff: enriched };
    });

    return estimateBuildDpsImpact({
      build,
      equipmentDiffs: eqDiffEntries,
      skillDiffs: skillDiffEntries,
      addedNodes: effectiveAddedNodes,
      removedNodes: effectiveRemovedNodes,
    });
  }, [
    build,
    currentEquipment,
    effectiveAddedNodes,
    effectiveRemovedNodes,
    overcappedElements,
    patch.equipmentDiffs,
    patch.skillDiffs,
    report,
  ]);

  // Build preview tree with effective added nodes allocated and removed nodes refunded
  const treePreviewAfterBuild = useMemo<CharacterBuild>(() => {
    if (!treePlan || (treePlan.addedNodes.length === 0 && treePlan.removedNodes.length === 0)) {
      return patch.proposedBuild;
    }
    const main = new Set(build.passiveTree.allocatedNodeIds);
    const set1 = new Set(build.passiveTree.weaponSet1NodeIds ?? []);
    const set2 = new Set(build.passiveTree.weaponSet2NodeIds ?? []);
    for (const r of treePlan.removedNodes) {
      main.delete(r.id);
      set1.delete(r.id);
      set2.delete(r.id);
    }
    for (const a of treePlan.addedNodes) {
      main.add(a.id);
    }
    return {
      ...patch.proposedBuild,
      passiveTree: {
        ...patch.proposedBuild.passiveTree,
        allocatedNodeIds: Array.from(main),
        weaponSet1NodeIds: build.passiveTree.weaponSet1NodeIds ? Array.from(set1) : undefined,
        weaponSet2NodeIds: build.passiveTree.weaponSet2NodeIds ? Array.from(set2) : undefined,
      },
    };
  }, [build.passiveTree, patch.proposedBuild, treePlan]);

  // Exportable `.build` includes both immediate respec changes (purple added / orange removed)
  // AND follow-up leveling nodes (cyan) so the in-game Build Planner guides future level-ups too.
  const exportableBuild = useMemo<CharacterBuild>(() => {
    if (!treePlan || treePlan.levelingNodes.length === 0) {
      return treePreviewAfterBuild;
    }
    const main = new Set(treePreviewAfterBuild.passiveTree.allocatedNodeIds);
    for (const lvlNode of treePlan.levelingNodes) {
      main.add(lvlNode.id);
    }
    return {
      ...treePreviewAfterBuild,
      passiveTree: {
        ...treePreviewAfterBuild.passiveTree,
        allocatedNodeIds: Array.from(main),
      },
    };
  }, [treePlan, treePreviewAfterBuild]);

  const hasActiveKey =
    selectedProvider === 'gemini'
      ? Boolean(aiSettings?.hasGeminiKey)
      : Boolean(aiSettings?.hasGroqKey);
  const activeModel =
    selectedProvider === 'gemini'
      ? aiSettings?.geminiModel ?? DEFAULT_GEMINI_MODEL
      : aiSettings?.groqModel ?? DEFAULT_GROQ_MODEL;

  const togglePreference = (prefId: AiOptimizationPreference) => {
    setSelectedPreferences((prev) =>
      prev.includes(prefId) ? prev.filter((id) => id !== prefId) : [...prev, prefId]
    );
  };

  const handleDeleteChatRecommendation = async (
    category: 'equipment' | 'passive_tree' | 'gems',
    targetTitle: string
  ) => {
    if (!rawReport) return;
    const key = targetTitle.trim().toLowerCase();
    const filterFn = (list: typeof rawReport.gemsRecommendations) =>
      list.filter((r) => !(r.source === 'chat' && r.title.trim().toLowerCase() === key));
    const nextReport: AiAnalysisReport = {
      ...rawReport,
      equipmentRecommendations:
        category === 'equipment'
          ? filterFn(rawReport.equipmentRecommendations)
          : rawReport.equipmentRecommendations,
      passiveTreeRecommendations:
        category === 'passive_tree'
          ? filterFn(rawReport.passiveTreeRecommendations)
          : rawReport.passiveTreeRecommendations,
      gemsRecommendations:
        category === 'gems'
          ? filterFn(rawReport.gemsRecommendations)
          : rawReport.gemsRecommendations,
    };
    const saved = await saveAiReport(nextReport);
    setRawReport(saved);
  };

  const toggleCard = (key: string) => {
    setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExportBuild = () => {
    const fileName = downloadBuildFile(exportableBuild, cachedTree, 'optimizada');
    const lvlCount = treePlan?.levelingNodes.length ?? 0;
    const suffix = lvlCount > 0 ? ` (incluye +${lvlCount} nodos de subida de nivel)` : '';
    setExportFeedback(`Archivo exportado: ${fileName}${suffix}`);
    window.setTimeout(() => setExportFeedback(null), 5000);
  };

  const handleCopyJson = async () => {
    const payload = exportToNativeBuildJson(exportableBuild, cachedTree, {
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

  const handleRunAnalysis = async () => {
    setError(null);
    setIsRunning(true);
    try {
      let currentPassiveAnalysis = passiveAnalysis;
      if (!currentPassiveAnalysis.enrichedWithGgg) {
        setStatusText('Cargando árbol oficial de GGG para dar contexto exacto a la IA...');
        try {
          const loadedTree = await fetchOfficialPassiveTree();
          currentPassiveAnalysis = analyzePassiveTree(build, loadedTree);
          onTreeLoaded();
        } catch {
          // Continue with available deterministic context even if offline
        }
      }

      setStatusText(
        `Analizando equipo, árbol y gemas con ${
          selectedProvider === 'gemini' ? 'Google AI Studio' : 'Groq'
        } (${activeModel})...`
      );

      const promptPayload = buildAiAnalysisPrompt(
        build,
        equipmentAnalysis,
        currentPassiveAnalysis,
        gemsAnalysis,
        activeWeaponSet,
        selectedPreferences,
        customGoal,
        cachedTree
      );

      const result = await runAiAnalysisWithTools(
        {
          buildId: build.id,
          weaponSet: activeWeaponSet,
          provider: selectedProvider,
          model: activeModel,
          systemPrompt: promptPayload.systemPrompt,
          userPrompt: promptPayload.userPrompt,
          preferences: selectedPreferences,
          customGoal: customGoal.trim() || undefined,
          groundedContextSummary: promptPayload.groundedContextSummary,
        },
        { build, weaponSet: activeWeaponSet, treeData: cachedTree },
        {
          onToolCall: (toolName) =>
            setStatusText(`Verificando datos reales en PoB2/GGG (${toolName})...`),
        }
      );

      setRawReport(result);
      setExpandedCards({});
      openResultView('report');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error inesperado durante el análisis con IA.'
      );
    } finally {
      setIsRunning(false);
      setStatusText(null);
    }
  };

  const handleApplyChatToReport = async (
    userQuestion: string,
    assistantReply: string
  ): Promise<string> => {
    const promptPayload = buildChatToReportPatchPrompt(
      build,
      activeWeaponSet,
      userQuestion,
      assistantReply,
      cachedTree
    );

    const groundedSummary: AiAnalysisReport['groundedContextSummary'] = {
      allocatedNodes: passiveAnalysis.totalAllocated,
      notableCount: passiveAnalysis.notableCount,
      keystoneCount: passiveAnalysis.keystoneCount,
      skillCount: gemsAnalysis.totalActiveSkills,
      usedGggData: passiveAnalysis.enrichedWithGgg,
    };

    const meta = {
      buildId: build.id,
      weaponSet: activeWeaponSet,
      provider: selectedProvider,
      model: activeModel,
      groundedContextSummary: groundedSummary,
    };

    let patchReport: AiAnalysisReport;
    try {
      const res = await sendAiChatMessage({
        provider: selectedProvider,
        model: activeModel,
        systemPrompt: promptPayload.systemPrompt,
        messages: [{ role: 'user', content: promptPayload.userPrompt }],
      });
      patchReport = parseAiReportText(res.reply, meta);
    } catch {
      // Graceful fallback: still surface the chat suggestion inside the report
      const cleanTitle =
        userQuestion.length > 72 ? `${userQuestion.slice(0, 69)}...` : userQuestion;
      const isGem = /gema|soporte|skill|support|dps|aoe|eviscerate|sandblast/i.test(
        `${userQuestion} ${assistantReply}`
      );
      const isTree = /árbol|arbol|pasiva|nodo|keystone|notable|tree/i.test(
        `${userQuestion} ${assistantReply}`
      );
      const fallbackRec = {
        title: cleanTitle || 'Recomendación desde Chat IA',
        priority: 'medium' as const,
        category: isTree
          ? ('passive_tree' as const)
          : isGem
            ? ('gems' as const)
            : ('equipment' as const),
        currentIssue: userQuestion,
        recommendedChange: assistantReply.replace(/\s+/g, ' ').slice(0, 420),
        expectedImpact: 'Añadido desde Chat IA.',
        source: 'chat' as const,
      };
      patchReport = {
        id: `chat-${Date.now()}`,
        buildId: build.id,
        weaponSet: activeWeaponSet,
        provider: selectedProvider,
        model: activeModel,
        createdAt: new Date().toISOString(),
        executiveSummary: '',
        strengths: [],
        weaknesses: [],
        quickWins: [],
        equipmentRecommendations:
          fallbackRec.category === 'equipment' ? [fallbackRec] : [],
        passiveTreeRecommendations:
          fallbackRec.category === 'passive_tree' ? [fallbackRec] : [],
        gemsRecommendations: fallbackRec.category === 'gems' ? [fallbackRec] : [],
        groundedContextSummary: groundedSummary,
      };
    }

    const validated = validateAiReport(
      patchReport,
      build,
      activeWeaponSet,
      cachedTree,
      selectedPreferences.length > 0 ? selectedPreferences : rawReport?.preferences
    );
    const { report: merged, summaryText } = mergeChatPatchIntoReport(
      rawReport,
      validated.report,
      meta
    );

    const saved = await saveAiReport(merged);
    setRawReport(saved);
    return summaryText;
  };

  const activePreviewBuild =
    treeViewMode === 'after' ? treePreviewAfterBuild : build;

  return (
    <div className="space-y-5">
      {/* SETUP VIEW (hidden once the user enters the focused result view) */}
      {!isResultViewOpen && (
        <>
          <div className="rounded-xl border border-sky-500/30 bg-poe-panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-sky-300">
                  <Brain className="h-5 w-5" />
                  <h3 className="text-sm font-semibold uppercase tracking-wider">
                    Análisis Híbrido con IA (Equipo + Árbol + Gemas)
                  </h3>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  Elige tus prioridades (AoE, bosses, supervivencia, presupuesto...) y genera un informe con los cambios exactos expandibles dentro de cada tarjeta, vista previa del árbol y exportación a <strong className="text-zinc-200">.build</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg p-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('groq')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      selectedProvider === 'groq'
                        ? 'bg-poe-gold/20 text-poe-goldBright'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Groq
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('gemini')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      selectedProvider === 'gemini'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Google AI Studio
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-sky-400/60 hover:text-sky-300"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  API Keys
                </button>
              </div>
            </div>

            {/* Preference Filters */}
            <div className="mt-4 space-y-2.5 border-t border-poe-border/70 pt-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <SlidersHorizontal className="h-3.5 w-3.5 text-poe-gold" />
                Preferencias de optimización
              </div>

              <div className="flex flex-wrap gap-1.5">
                {AI_PREFERENCE_OPTIONS.map((opt) => {
                  const active = selectedPreferences.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.description}
                      onClick={() => togglePreference(opt.id)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-poe-gold bg-poe-gold/20 text-poe-goldBright'
                          : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <input
                id="optimizer-ai-custom-goal"
                type="text"
                value={customGoal}
                onChange={(e) => setCustomGoal(e.target.value)}
                placeholder="Objetivo adicional opcional (ej. «Priorizar AoE en mapas y mantener 75% Chaos Res con presupuesto medio»)"
                className="w-full rounded-lg border border-poe-border bg-poe-bg px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-poe-gold focus:outline-none"
              />
            </div>

            {/* Action Row */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-poe-border/70 pt-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 font-mono text-zinc-300">
                  {selectedProvider === 'gemini' ? 'Google AI Studio' : 'Groq'} · {activeModel}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 ${
                    hasActiveKey
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {hasActiveKey ? 'API Key lista' : 'Falta API Key'}
                </span>
                <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-zinc-400">
                  Contexto: {passiveAnalysis.totalAllocated} nodos · {gemsAnalysis.totalActiveSkills} gemas
                  {passiveAnalysis.enrichedWithGgg ? ' (GGG)' : ''}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {report && (
                  <button
                    type="button"
                    onClick={() => openResultView('report')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Ver último informe
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openResultView('chat')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat IA
                </button>
                {!hasActiveKey && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Añadir API Key
                  </button>
                )}
                <button
                  type="button"
                  disabled={isRunning || !hasActiveKey}
                  onClick={() => void handleRunAnalysis()}
                  className="inline-flex items-center gap-2 rounded-lg bg-poe-gold px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {isRunning ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {isRunning ? 'Analizando...' : 'Analizar con IA'}
                </button>
              </div>
            </div>

            {statusText && (
              <div className="mt-3 text-xs text-sky-300">{statusText}</div>
            )}

            {error && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={onSwitchToDeterministic}
                  className="rounded border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-200 hover:border-zinc-500"
                >
                  Usar modo determinista
                </button>
              </div>
            )}
          </div>

          {!report && !isRunning && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-poe-border bg-poe-panel/60 p-8 text-center">
              <Sparkles className="h-6 w-6 text-poe-gold" />
              <h4 className="mt-2.5 text-sm font-semibold text-zinc-200">
                Configura tus prioridades y lanza el análisis
              </h4>
              <p className="mt-1 max-w-lg text-xs text-zinc-400">
                Al terminar se abrirá la vista de resultados desde arriba con el <strong className="text-zinc-200">Informe</strong> (con cambios expandibles y vista previa del árbol) y el <strong className="text-sky-300">Chat IA</strong>.
              </p>
            </div>
          )}
        </>
      )}

      {/* FOCUSED RESULT VIEW — flush opaque sticky bar with zero top gap! */}
      {isResultViewOpen && (
        <div>
          <div className="sticky -top-6 z-30 -mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-poe-border bg-poe-bg px-6 py-3.5 shadow-md">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={closeResultView}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-poe-border bg-poe-panel px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-poe-gold/60 hover:text-poe-goldBright"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Volver
              </button>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-zinc-100">
                  {build.name}{' '}
                  <span className="font-normal text-zinc-500">
                    · SET {activeWeaponSet === 1 ? 'I' : activeWeaponSet === 2 ? 'II' : 'III'}
                  </span>
                </div>
                {report && (
                  <div className="truncate text-[11px] text-zinc-400">
                    {report.provider === 'gemini' ? 'Google AI Studio' : 'Groq'} ({report.model}) ·{' '}
                    {new Date(report.createdAt).toLocaleString()}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-1 rounded-lg border border-poe-border bg-poe-panel p-1"
                role="tablist"
                aria-label="Secciones del análisis IA"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'report'}
                  onClick={() => setSubTab('report')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                    subTab === 'report'
                      ? 'bg-poe-gold/20 text-poe-goldBright'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Informe
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'chat'}
                  onClick={() => setSubTab('chat')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                    subTab === 'chat'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat IA
                </button>
              </div>

              <button
                type="button"
                disabled={isRunning || !hasActiveKey}
                onClick={() => void handleRunAnalysis()}
                title="Regenerar análisis con IA"
                className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-panel px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-sky-400/60 hover:text-sky-300 disabled:opacity-45"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRunning ? 'animate-spin' : ''}`} />
                Re-analizar
              </button>

              {report && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyJson()}
                    title="Copiar JSON en formato .build"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-panel px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? 'Copiado' : 'Copiar JSON'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportBuild}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar .build
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-5">
            {exportFeedback && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
                {exportFeedback}
              </div>
            )}

            {statusText && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-300">
                {statusText}
              </div>
            )}

            {error && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={closeResultView}
                  className="rounded border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-200 hover:border-zinc-500"
                >
                  Volver a configuración
                </button>
              </div>
            )}

            {/* Chat IA tab */}
            {subTab === 'chat' && (
              <AiChatPanel
                build={build}
                activeWeaponSet={activeWeaponSet}
                report={report}
                preferences={selectedPreferences}
                provider={selectedProvider}
                model={activeModel}
                hasActiveKey={hasActiveKey}
                onOpenSettings={onOpenSettings}
                onApplyToReport={handleApplyChatToReport}
                onSwitchToReport={() => setSubTab('report')}
                treeData={cachedTree}
                passiveAnalysis={passiveAnalysis}
              />
            )}

            {/* Unified Report tab (with inline expandable equipment/gem diffs & interactive tree preview!) */}
            {subTab === 'report' && report && (
              <>
                <div className="rounded-xl border border-poe-gold/35 bg-poe-panel p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-poe-goldBright">
                        Diagnóstico ejecutivo
                      </span>
                      {report.validationSummary?.checked && (
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
                            report.validationSummary.filteredCount > 0 ||
                            report.validationSummary.flaggedCount > 0
                              ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                          }`}
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Verificado local
                          {report.validationSummary.filteredCount > 0
                            ? ` · ${report.validationSummary.filteredCount} filtrada(s)`
                            : ''}
                          {report.validationSummary.flaggedCount > 0
                            ? ` · ${report.validationSummary.flaggedCount} con aviso`
                            : ''}
                          {report.validationSummary.filteredCount === 0 &&
                          report.validationSummary.flaggedCount === 0
                            ? ' · Sin conflictos'
                            : ''}
                        </span>
                      )}
                      {(patch.hasAnyChanges || effectiveAddedNodes.length > 0 || effectiveRemovedNodes.length > 0) && (
                        <span className="rounded border border-purple-400/35 bg-purple-500/10 px-2 py-0.5 text-[10px] font-medium text-purple-200">
                          {patch.equipmentDiffs.length} equipo · {patch.skillDiffs.length} gemas · +{effectiveAddedNodes.length}/−{effectiveRemovedNodes.length} nodos
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-500">
                      {report.provider === 'gemini' ? 'Google AI Studio' : 'Groq'} ({report.model}) ·{' '}
                      {new Date(report.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-200">
                    {report.executiveSummary}
                  </p>

                  {/* Grounded PoE2 constraints strip (Spirit, STR/DEX/INT, item-granted skills) */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span
                      title={
                        buildConstraints.spirit.spiritSkills.length > 0
                          ? `Gemas de Spirit: ${buildConstraints.spirit.spiritSkills.map((s) => s.name).join(', ')}`
                          : 'Sin gemas de Spirit detectadas'
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono ${
                        buildConstraints.spirit.unreserved !== null && buildConstraints.spirit.unreserved < 0
                          ? 'border-red-500/45 bg-red-500/15 text-red-200'
                          : buildConstraints.spirit.unreserved !== null && buildConstraints.spirit.unreserved <= 15
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                            : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
                      }`}
                    >
                      Spirit:{' '}
                      {buildConstraints.spirit.unreserved !== null
                        ? `${buildConstraints.spirit.unreserved}/${buildConstraints.spirit.total} libre`
                        : `~${buildConstraints.spirit.total} total · ${buildConstraints.spirit.spiritSkills.length} gema(s)`}
                    </span>
                    <span
                      title={`Atributos (${buildConstraints.attributes.source})`}
                      className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2 py-0.5 font-mono text-zinc-300"
                    >
                      STR {buildConstraints.attributes.str}
                      {buildConstraints.attributes.reqStr !== null ? `/${buildConstraints.attributes.reqStr}` : ''}
                      {' · '}DEX {buildConstraints.attributes.dex}
                      {buildConstraints.attributes.reqDex !== null ? `/${buildConstraints.attributes.reqDex}` : ''}
                      {' · '}INT {buildConstraints.attributes.int}
                      {buildConstraints.attributes.reqInt !== null ? `/${buildConstraints.attributes.reqInt}` : ''}
                    </span>
                    {buildConstraints.itemGrantedSkills.length > 0 && (
                      <span
                        title={`Skills innatas de equipo: ${buildConstraints.itemGrantedSkills.map((g) => `${g.skillName} (${g.itemName})`).join(', ')}`}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-200"
                      >
                        {buildConstraints.itemGrantedSkills.length} innata(s) de equipo:{' '}
                        {buildConstraints.itemGrantedSkills.map((g) => g.skillName).join(', ')}
                      </span>
                    )}
                  </div>

                  {attributeRebalance.needed && (
                    <div className="mt-3 rounded-lg border border-sky-500/35 bg-sky-950/20 px-3.5 py-2.5 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-sky-200">
                          Rebalanceo de atributos (+5 sin gastar puntos extra)
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {attributeRebalance.deficits
                            .map((d) => `${d.attr.toUpperCase()} ${d.current}/${d.required} (${d.source})`)
                            .join(' · ')}
                        </span>
                      </div>
                      <p className="mt-1 text-zinc-300">{attributeRebalance.summary}</p>
                      {attributeRebalance.swaps.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {attributeRebalance.swaps.slice(0, 8).map((sw) => (
                            <span
                              key={sw.nodeId}
                              className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-poe-bg px-2 py-0.5 font-mono text-[10px] text-sky-200"
                            >
                              #{sw.nodeId}: {sw.from.toUpperCase()} → {sw.to.toUpperCase()} (+5)
                            </span>
                          ))}
                          {attributeRebalance.swaps.length > 8 && (
                            <span className="px-1 py-0.5 font-mono text-[10px] text-zinc-400">
                              +{attributeRebalance.swaps.length - 8} más
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {dpsImpact && (
                    <div
                      className={`mt-4 rounded-xl border p-4 ${
                        dpsImpact.trend === 'up'
                          ? 'border-emerald-500/35 bg-emerald-950/20'
                          : dpsImpact.trend === 'down'
                            ? 'border-red-500/35 bg-red-950/20'
                            : 'border-poe-border bg-poe-bg/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-4">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              DPS actual
                            </div>
                            <div className="mt-0.5 font-mono text-xl font-bold text-zinc-100">
                              {dpsImpact.currentDps.toLocaleString()}
                            </div>
                          </div>

                          <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />

                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              DPS estimado tras cambios
                            </div>
                            <div
                              className={`mt-0.5 font-mono text-xl font-bold ${
                                dpsImpact.trend === 'up'
                                  ? 'text-emerald-300'
                                  : dpsImpact.trend === 'down'
                                    ? 'text-red-300'
                                    : 'text-zinc-200'
                              }`}
                            >
                              {dpsImpact.estimatedDps.toLocaleString()}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold ${
                              dpsImpact.trend === 'up'
                                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                                : dpsImpact.trend === 'down'
                                  ? 'border-red-500/45 bg-red-500/15 text-red-300'
                                  : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
                            }`}
                          >
                            {dpsImpact.trend === 'up' && <TrendingUp className="h-3.5 w-3.5" />}
                            {dpsImpact.trend === 'down' && <TrendingDown className="h-3.5 w-3.5" />}
                            {dpsImpact.deltaDps > 0 ? '+' : ''}
                            {dpsImpact.deltaDps.toLocaleString()} ({dpsImpact.deltaPct > 0 ? '+' : ''}
                            {dpsImpact.deltaPct}%)
                            {dpsImpact.trend === 'up'
                              ? ' · Mejora'
                              : dpsImpact.trend === 'down'
                                ? ' · Baja'
                                : ' · Sin cambio directo'}
                          </span>
                          {dpsImpact.breakdown.length > 0 && (
                            <div className="flex flex-wrap justify-end gap-1.5 text-[10px]">
                              {dpsImpact.breakdown.map((item) => (
                                <span
                                  key={item.category}
                                  className="rounded border border-poe-border bg-poe-bg px-1.5 py-px font-mono text-zinc-300"
                                >
                                  {item.label}:{' '}
                                  <strong
                                    className={
                                      item.deltaPct > 0
                                        ? 'text-emerald-300'
                                        : item.deltaPct < 0
                                          ? 'text-red-300'
                                          : 'text-zinc-400'
                                    }
                                  >
                                    {item.deltaPct > 0 ? '+' : ''}
                                    {item.deltaPct}%
                                  </strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 text-[10px] text-zinc-500">
                        Estimación determinista local calculada a partir de los mods, soportes y nodos propuestos (no sustituye el cálculo interno de PoE2).
                      </p>
                    </div>
                  )}

                  {statsComparison && (
                    <div className="mt-3 rounded-xl border border-poe-border bg-poe-bg/70 p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-poe-gold">
                          <Shield className="h-3.5 w-3.5" />
                          Estadísticas y resistencias (antes → después)
                        </div>
                        <span className="text-[10px] text-zinc-500">
                          {statsComparison.hasAnyChange
                            ? 'Proyección directa desde los cambios de equipo del informe'
                            : 'Sin cambios directos de equipo sobre resistencias o vida/ES/maná'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {/* Resistances mirroring Character Overview */}
                        <div className="space-y-2">
                          {statsComparison.resistances.map((r) => {
                            const meta =
                              r.element === 'fire'
                                ? { icon: Flame, bar: 'bg-poe-fire', text: 'text-poe-fire' }
                                : r.element === 'cold'
                                  ? { icon: Snowflake, bar: 'bg-poe-cold', text: 'text-poe-cold' }
                                  : r.element === 'lightning'
                                    ? { icon: Zap, bar: 'bg-poe-lightning', text: 'text-poe-lightning' }
                                    : { icon: Skull, bar: 'bg-poe-chaos', text: 'text-poe-chaos' };
                            const Icon = meta.icon;
                            const pct = Math.max(0, Math.min(100, (r.afterCurrent / 75) * 100));
                            const changed = r.deltaTotal !== 0;
                            return (
                              <div key={r.element} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className={`inline-flex items-center gap-1.5 font-medium ${meta.text}`}>
                                    <Icon className="h-3.5 w-3.5" />
                                    {r.label}
                                  </span>
                                  <div className="flex items-center gap-1.5 font-mono">
                                    <span className={changed ? 'text-zinc-500' : 'text-zinc-200'}>
                                      {r.beforeCurrent}%
                                      {r.beforeOvercap > 0 ? ` (+${r.beforeOvercap})` : ''}
                                    </span>
                                    {changed && (
                                      <>
                                        <ArrowRight className="h-3 w-3 text-zinc-500" />
                                        <span className={r.afterCurrent >= 75 ? 'font-semibold text-emerald-300' : 'font-semibold text-amber-200'}>
                                          {r.afterCurrent}%
                                          {r.afterOvercap > 0 ? ` (+${r.afterOvercap})` : ''}
                                        </span>
                                        <span
                                          className={`rounded px-1 py-px text-[9px] font-semibold ${
                                            r.deltaTotal > 0
                                              ? 'bg-emerald-500/20 text-emerald-300'
                                              : 'bg-red-500/20 text-red-300'
                                          }`}
                                        >
                                          {r.deltaTotal > 0 ? '+' : ''}
                                          {r.deltaTotal}%
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                                  <div
                                    className={`h-full rounded-full transition-all ${meta.bar}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Core vitals */}
                        <div className="grid grid-cols-2 gap-2">
                          {statsComparison.vitals.map((v) => {
                            const changed = v.delta !== 0;
                            const suffix = v.key === 'ms' ? '%' : '';
                            return (
                              <div
                                key={v.key}
                                className="rounded-lg border border-poe-border/70 bg-poe-panel/70 px-3 py-2"
                              >
                                <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                                  {v.label}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                                  <span className={changed ? 'text-zinc-500' : 'font-semibold text-zinc-100'}>
                                    {v.before.toLocaleString()}
                                    {suffix}
                                  </span>
                                  {changed && (
                                    <>
                                      <ArrowRight className="h-3 w-3 text-zinc-500" />
                                      <span className={`font-semibold ${v.delta > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                                        {v.after.toLocaleString()}
                                        {suffix}
                                      </span>
                                      <span
                                        className={`rounded px-1 py-px text-[9px] font-semibold ${
                                          v.delta > 0
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : 'bg-red-500/20 text-red-300'
                                        }`}
                                      >
                                        {v.delta > 0 ? '+' : ''}
                                        {v.delta.toLocaleString()}
                                        {suffix}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Fortalezas
                      </div>
                      <ul className="space-y-1 text-[11px] text-zinc-300">
                        {report.strengths.map((s, idx) => (
                          <li key={idx}>• {s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Debilidades
                      </div>
                      <ul className="space-y-1 text-[11px] text-zinc-300">
                        {report.weaknesses.map((w, idx) => (
                          <li key={idx}>• {w}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                        <Zap className="h-3.5 w-3.5" />
                        Mejoras rápidas
                      </div>
                      <ul className="space-y-1 text-[11px] text-zinc-300">
                        {report.quickWins.map((q, idx) => (
                          <li key={idx}>• {q}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* 1. Mejoras de Equipo (inline chevron expansion) */}
                <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-poe-gold">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4" />
                      <h4 className="text-sm font-semibold uppercase tracking-wider">
                        Mejoras de Equipo ({report.equipmentRecommendations.length})
                      </h4>
                    </div>
                    <span className="text-[11px] text-zinc-500">
                      Despliega con el chevron para ver el cambio exacto
                    </span>
                  </div>

                  {report.equipmentRecommendations.length === 0 ? (
                    <p className="text-xs text-zinc-500">Sin recomendaciones de equipo.</p>
                  ) : (
                    <div className="space-y-3">
                      {report.equipmentRecommendations.map((rec, idx) => {
                        const pri = PRIORITY_STYLE[rec.priority];
                        const cardKey = `eq-${idx}`;
                        const isExpanded = Boolean(expandedCards[cardKey]);
                        const slot = matchEquipmentSlot(rec.target);
                        const diff = slot
                          ? patch.equipmentDiffs.find((d) => d.slot === slot)
                          : undefined;
                        const currentItem = slot ? currentEquipment[slot] : null;

                        return (
                          <div
                            key={cardKey}
                            className="rounded-lg border border-poe-border bg-poe-bg p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${pri.badge}`}
                                  >
                                    {pri.label}
                                  </span>
                                  {rec.source === 'chat' && (
                                    <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                                      Chat IA
                                    </span>
                                  )}
                                  <span className="font-semibold text-zinc-100">{rec.title}</span>
                                  {slot && (
                                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                      {SLOT_LABELS[slot]}
                                    </span>
                                  )}
                                  {diff && (
                                    <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-px text-[10px] font-medium text-emerald-300">
                                      Vista previa lista
                                    </span>
                                  )}
                                </div>
                              </div>

                              {slot && (
                                <button
                                  type="button"
                                  onClick={() => toggleCard(cardKey)}
                                  aria-expanded={isExpanded}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-poe-border bg-poe-panel px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-poe-gold/60 hover:text-poe-goldBright"
                                >
                                  <span>{isExpanded ? 'Ocultar cambio' : 'Ver cambio'}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>

                            {rec.currentIssue && (
                              <p className="mt-2 text-[11px] text-zinc-400">
                                <strong className="text-zinc-300">Situación actual:</strong>{' '}
                                {rec.currentIssue}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] text-zinc-200">
                              <strong className="text-poe-goldBright">Recomendación:</strong>{' '}
                              {rec.recommendedChange}
                            </p>
                            {rec.expectedImpact && (
                              <p className="mt-1 text-[11px] text-emerald-300/90">
                                <strong>Impacto esperado:</strong> {rec.expectedImpact}
                              </p>
                            )}
                            {rec.validationWarnings && rec.validationWarnings.length > 0 && (
                              <div className="mt-2 space-y-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                                {rec.validationWarnings.map((warn, wIdx) => (
                                  <div key={wIdx} className="flex items-start gap-1.5">
                                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" />
                                    <span>
                                      <strong>Validador local:</strong> {warn}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {isExpanded && slot && (
                              <InlineEquipmentPreview
                                slot={slot}
                                currentItem={currentItem}
                                diff={diff}
                                recommendationText={`${rec.title} ${rec.recommendedChange}`}
                                overcappedElements={overcappedElements}
                                craftingBudgetTier={
                                  selectedPreferences.includes('low_budget')
                                    ? 'basic'
                                    : selectedPreferences.includes('endgame_minmax')
                                      ? 'minmax'
                                      : 'balanced'
                                }
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Mejoras del Árbol de Pasivas + Interactive Preview right inside Informe */}
                <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
                  <div className="mb-3 flex items-center gap-2 text-poe-gold">
                    <GitBranch className="h-4 w-4" />
                    <h4 className="text-sm font-semibold uppercase tracking-wider">
                      Mejoras del Árbol de Pasivas ({report.passiveTreeRecommendations.length})
                    </h4>
                  </div>

                  {report.passiveTreeRecommendations.length > 0 && (
                    <div className="space-y-3">
                      {report.passiveTreeRecommendations.map((rec, idx) => {
                        const pri = PRIORITY_STYLE[rec.priority];
                        return (
                          <div
                            key={`pt-${idx}`}
                            className="rounded-lg border border-poe-border bg-poe-bg p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${pri.badge}`}
                              >
                                {pri.label}
                              </span>
                              {rec.source === 'chat' && (
                                <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                                  Chat IA
                                </span>
                              )}
                              <span className="font-semibold text-zinc-100">{rec.title}</span>
                              {rec.target && (
                                <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                  {rec.target}
                                </span>
                              )}
                            </div>
                            {rec.currentIssue && (
                              <p className="mt-2 text-[11px] text-zinc-400">
                                <strong className="text-zinc-300">Situación actual:</strong>{' '}
                                {rec.currentIssue}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] text-zinc-200">
                              <strong className="text-poe-goldBright">Recomendación:</strong>{' '}
                              {rec.recommendedChange}
                            </p>
                            {rec.expectedImpact && (
                              <p className="mt-1 text-[11px] text-emerald-300/90">
                                <strong>Impacto esperado:</strong> {rec.expectedImpact}
                              </p>
                            )}
                            {rec.validationWarnings && rec.validationWarnings.length > 0 && (
                              <div className="mt-2 space-y-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                                {rec.validationWarnings.map((warn, wIdx) => (
                                  <div key={wIdx} className="flex items-start gap-1.5">
                                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" />
                                    <span>
                                      <strong>Validador local:</strong> {warn}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Embedded Interactive Tree Preview with Level/Respec Planner */}
                  <div className="mt-4 border-t border-poe-border/70 pt-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="text-xs font-semibold text-zinc-200">
                          Vista del árbol ({treeViewMode === 'after' ? 'Después' : 'Antes'})
                        </div>
                        {treePlan && (
                          <span className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-[10px] text-zinc-300">
                            Lvl {treePlan.currentLevel} · {treePlan.currentMainPoints}/{treePlan.maxMainPoints} Main ·{' '}
                            <strong className="text-poe-goldBright">
                              {treePlan.pointsAvailableByLevel} pts hasta Lvl 100
                            </strong>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Respec vs Leveling mode toggle */}
                        <div className="flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setTreePlanMode('respec');
                              setTreeViewMode('after');
                            }}
                            className={`rounded-md px-2 py-1 font-medium transition ${
                              treePlanMode === 'respec'
                                ? 'bg-orange-500/20 text-orange-200'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            Respec ahora (quitar naranja)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTreePlanMode('leveling');
                              setTreeViewMode('after');
                            }}
                            className={`rounded-md px-2 py-1 font-medium transition ${
                              treePlanMode === 'leveling'
                                ? 'bg-purple-500/20 text-purple-200'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            Al subir nivel (Lvl {build.level}→100)
                          </button>
                        </div>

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
                                ? 'bg-purple-500/20 text-purple-200'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            Después (+{effectiveAddedNodes.length} / −{effectiveRemovedNodes.length}
                            {effectiveLevelingNodes.length > 0
                              ? ` / ↗${effectiveLevelingNodes.length}`
                              : ''}
                            )
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsTreeModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/40 bg-poe-gold/10 px-2.5 py-1 text-xs font-medium text-poe-goldBright transition hover:bg-poe-gold/20"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                          Pantalla completa
                        </button>
                      </div>
                    </div>

                    {(effectiveAddedNodes.length > 0 ||
                      effectiveRemovedNodes.length > 0 ||
                      effectiveLevelingNodes.length > 0 ||
                      patch.attributeChanges.length > 0 ||
                      treePlan?.summary) && (
                      <div className="mb-3 space-y-2 rounded-lg border border-poe-border bg-poe-bg p-3 text-[11px]">
                        {treePlan?.summary && (
                          <div className="flex flex-wrap items-center gap-2 text-zinc-200">
                            <span>{treePlan.summary}</span>
                            {treePlan.source === 'planner' && (
                              <span className="rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-px text-[10px] text-sky-300">
                                Ruta real GGG calculada
                              </span>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {effectiveAddedNodes.map((n) => (
                            <span
                              key={`add-n-${n.id}`}
                              title={n.stats.join('\n')}
                              className="inline-flex items-center gap-1 rounded border border-purple-400/50 bg-purple-500/15 px-2 py-0.5 text-purple-200"
                            >
                              <Plus className="h-3 w-3" />
                              {n.name}
                            </span>
                          ))}
                          {effectiveRemovedNodes.map((n) => (
                            <span
                              key={`rem-n-${n.id}`}
                              title={n.stats.join('\n')}
                              className="inline-flex items-center gap-1 rounded border border-orange-400/50 bg-orange-500/15 px-2 py-0.5 text-orange-200 line-through"
                            >
                              <Minus className="h-3 w-3" />
                              {n.name}
                            </span>
                          ))}
                          {effectiveLevelingNodes.map((n, idx) => (
                            <span
                              key={`lvl-n-${n.id}`}
                              title={`Paso ${idx + 1} al subir de nivel\n${n.stats.join('\n')}`}
                              className="inline-flex items-center gap-1 rounded border border-cyan-400/50 bg-cyan-500/15 px-2 py-0.5 text-cyan-200"
                            >
                              <span className="font-mono text-[9px] text-cyan-300">
                                {idx + 1}.
                              </span>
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
                      onExpand={() => setIsTreeModalOpen(true)}
                      addedNodeIds={
                        treeViewMode === 'after' ? effectiveAddedNodes.map((n) => n.id) : undefined
                      }
                      removedNodeIds={
                        treeViewMode === 'after' ? effectiveRemovedNodes.map((n) => n.id) : undefined
                      }
                      levelingNodeIds={
                        treeViewMode === 'after'
                          ? effectiveLevelingNodes.map((n) => n.id)
                          : undefined
                      }
                    />
                  </div>
                </div>

                {/* 3. Mejoras de Gemas y Soportes (inline chevron expansion) */}
                <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-poe-gold">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4" />
                      <h4 className="text-sm font-semibold uppercase tracking-wider">
                        Mejoras de Gemas y Soportes ({report.gemsRecommendations.length})
                      </h4>
                    </div>
                    <span className="text-[11px] text-zinc-500">
                      Despliega con el chevron para ver soportes antes y después
                    </span>
                  </div>

                  {!detectedGemUpgrades.hasAnyKnownQuality &&
                    detectedGemUpgrades.damagingSkills.length > 0 && (
                      <div className="mb-3 flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span>
                          <strong>Calidad de gemas no incluida en la build:</strong> además de
                          cambiar soportes, verifica que tus habilidades de daño (
                          {detectedGemUpgrades.damagingSkills.map((s) => s.name).join(', ')}) estén
                          al <strong>20% de calidad</strong> usando{' '}
                          <em>Gemcutter&apos;s Prism</em> para ganar DPS adicional.
                        </span>
                      </div>
                    )}

                  {report.gemsRecommendations.length === 0 ? (
                    <p className="text-xs text-zinc-500">Sin recomendaciones de gemas.</p>
                  ) : (
                    <div className="space-y-3">
                      {report.gemsRecommendations.map((rec, idx) => {
                        const pri = PRIORITY_STYLE[rec.priority];
                        const cardKey = `gem-${idx}`;
                        const isExpanded = Boolean(expandedCards[cardKey]);
                        const targetLower = (rec.target ?? rec.title).toLowerCase();
                        const matchedSkill = build.skills.find((s) =>
                          targetLower.includes(s.name.toLowerCase())
                        );
                        const recommendationText = `${rec.title} ${rec.recommendedChange}`;
                        const diff = findMatchingSkillDiff(
                          matchedSkill,
                          patch.skillDiffs,
                          recommendationText
                        );
                        const enrichedDiff = buildEnrichedProposedSkillDiff({
                          skill: matchedSkill,
                          baseDiff: diff,
                          recommendationText,
                        });
                        const cardDpsEvo = estimateSkillDpsDelta({
                          build,
                          skillName: matchedSkill?.name ?? enrichedDiff?.skillName,
                          diff: enrichedDiff,
                          skillDpsMap,
                        });
                        const upgradeNotice = matchedSkill
                          ? inspectSkillUpgradeability(matchedSkill)
                          : null;
                        const isDamageSkill = Boolean(
                          matchedSkill && (skillDpsMap[matchedSkill.name]?.dps ?? 0) > 0
                        );
                        const newSkillProposal =
                          !matchedSkill && !diff
                            ? extractProposedNewSkillVisual(
                                build,
                                rec.target,
                                recommendationText
                              )
                            : null;

                        return (
                          <div
                            key={cardKey}
                            className="rounded-lg border border-poe-border bg-poe-bg p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${pri.badge}`}
                                >
                                  {pri.label}
                                </span>
                                {rec.source === 'chat' && (
                                  <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                                    Chat IA
                                  </span>
                                )}
                                <span className="font-semibold text-zinc-100">{rec.title}</span>
                                {rec.target && (
                                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                    {rec.target}
                                  </span>
                                )}
                                {cardDpsEvo && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                      cardDpsEvo.trend === 'up'
                                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                        : cardDpsEvo.trend === 'down'
                                          ? 'border-red-500/40 bg-red-500/15 text-red-300'
                                          : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
                                    }`}
                                  >
                                    {cardDpsEvo.trend === 'up' && (
                                      <TrendingUp className="h-3 w-3" />
                                    )}
                                    {cardDpsEvo.trend === 'down' && (
                                      <TrendingDown className="h-3 w-3" />
                                    )}
                                    {cardDpsEvo.currentDps.toLocaleString()} →{' '}
                                    {cardDpsEvo.estimatedDps.toLocaleString()} DPS (
                                    {cardDpsEvo.deltaPct > 0 ? '+' : ''}
                                    {cardDpsEvo.deltaPct}%)
                                  </span>
                                )}
                                {isDamageSkill &&
                                  upgradeNotice?.qualityStatus === 'below_max' && (
                                    <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                                      <Sparkles className="h-2.5 w-2.5" />
                                      Calidad {upgradeNotice.currentQuality}% → 20%
                                    </span>
                                  )}
                                {isDamageSkill && upgradeNotice?.needsLevel && (
                                  <span className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-200">
                                    Lv {upgradeNotice.currentLevel} → 20
                                  </span>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {(matchedSkill || diff || newSkillProposal) && (
                                  <button
                                    type="button"
                                    onClick={() => toggleCard(cardKey)}
                                    aria-expanded={isExpanded}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-poe-border bg-poe-panel px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-poe-gold/60 hover:text-poe-goldBright"
                                  >
                                    <span>{isExpanded ? 'Ocultar cambio' : 'Ver cambio'}</span>
                                    {isExpanded ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                                {rec.source === 'chat' && (
                                  <button
                                    type="button"
                                    title="Quitar esta recomendación del informe"
                                    onClick={() => void handleDeleteChatRecommendation('gems', rec.title)}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-poe-border bg-poe-panel text-zinc-400 transition hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {rec.currentIssue && (
                              <p className="mt-2 text-[11px] text-zinc-400">
                                <strong className="text-zinc-300">Situación actual:</strong>{' '}
                                {rec.currentIssue}
                              </p>
                            )}
                            <p className="mt-1 text-[11px] text-zinc-200">
                              <strong className="text-poe-goldBright">Recomendación:</strong>{' '}
                              {rec.recommendedChange}
                            </p>
                            {rec.expectedImpact && (
                              <p className="mt-1 text-[11px] text-emerald-300/90">
                                <strong>Impacto esperado:</strong> {rec.expectedImpact}
                              </p>
                            )}
                            {rec.validationWarnings && rec.validationWarnings.length > 0 && (
                              <div className="mt-2 space-y-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
                                {rec.validationWarnings.map((warn, wIdx) => (
                                  <div key={wIdx} className="flex items-start gap-1.5">
                                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-300" />
                                    <span>
                                      <strong>Validador local:</strong> {warn}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Show visual preview automatically for new-gem Chat IA cards, or on expand for existing skills */}
                            {newSkillProposal && (rec.source === 'chat' || isExpanded) ? (
                              <InlineNewSkillPreview proposal={newSkillProposal} />
                            ) : isExpanded ? (
                              <InlineSkillPreview
                                build={build}
                                skill={matchedSkill}
                                diff={diff}
                                recommendationText={recommendationText}
                                skillDpsMap={skillDpsMap}
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {detectedGemUpgrades.upgrades.length > 0 && (
                    <div className="mt-4 border-t border-poe-border/70 pt-3.5">
                      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        Mejoras directas de calidad y nivel detectadas
                      </div>
                      <div className="space-y-2">
                        {detectedGemUpgrades.upgrades.map(({ skill, notice, dpsEvo }) => (
                          <div
                            key={`auto-upg-${skill.name}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <GemIcon name={skill.name} size="sm" />
                              <span className="font-semibold text-zinc-100">{skill.name}</span>
                              {notice.qualityStatus === 'below_max' && (
                                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-px text-[10px] text-amber-200">
                                  Subir calidad {notice.currentQuality}% → 20% (Gemcutter&apos;s Prism)
                                </span>
                              )}
                              {notice.needsLevel && (
                                <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-px text-[10px] text-sky-200">
                                  Subir nivel Lv {notice.currentLevel} → 20 (Uncut Skill Gems)
                                </span>
                              )}
                            </div>

                            {dpsEvo && (
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                  dpsEvo.trend === 'up'
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                    : 'border-zinc-700 bg-zinc-800/80 text-zinc-300'
                                }`}
                              >
                                <TrendingUp className="h-3 w-3" />
                                {dpsEvo.currentDps.toLocaleString()} →{' '}
                                {dpsEvo.estimatedDps.toLocaleString()} DPS (+{dpsEvo.deltaPct}%)
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <PassiveTreeModal
            build={activePreviewBuild}
            isOpen={isTreeModalOpen}
            onClose={() => setIsTreeModalOpen(false)}
            addedNodeIds={
              treeViewMode === 'after' ? effectiveAddedNodes.map((n) => n.id) : undefined
            }
            removedNodeIds={
              treeViewMode === 'after' ? effectiveRemovedNodes.map((n) => n.id) : undefined
            }
            levelingNodeIds={
              treeViewMode === 'after' ? effectiveLevelingNodes.map((n) => n.id) : undefined
            }
          />
        </div>
      )}
    </div>
  );
}

