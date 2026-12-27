import type { ActiveWeaponSet, CharacterStats, EquipmentSlot } from './build';
import type { EquippedItem } from './item';

export type UpgradePriority = 'critical' | 'high' | 'medium' | 'low' | 'solid';

export type SlotIssueKind =
  | 'empty_slot'
  | 'two_hand_occupied'
  | 'open_prefix'
  | 'open_suffix'
  | 'low_tier'
  | 'overcap_res'
  | 'low_ilvl'
  | 'missing_rune'
  | 'low_movement_speed'
  | 'low_chaos_res'
  | 'uncapped_res'
  | 'unique_item';

export type IssueSeverity = 'high' | 'medium' | 'low' | 'info';

export interface SlotIssue {
  kind: SlotIssueKind;
  severity: IssueSeverity;
  title: string;
  detail: string;
  penalty: number;
}

export interface SlotScoreBreakdown {
  baseScore: number;
  tierPenalty: number;
  openAffixPenalty: number;
  overcapPenalty: number;
  ilvlPenalty: number;
  runePenalty: number;
  slotHeuristicPenalty: number;
}

export interface SlotAnalysis {
  slot: EquipmentSlot;
  weaponSet?: ActiveWeaponSet;
  item: EquippedItem | null;
  score: number;
  tierScore: number;
  fillScore: number;
  efficiencyScore: number;
  avgTier: number | null;
  openPrefixes: number;
  openSuffixes: number;
  filledRunes: number;
  totalRuneSockets: number;
  emptyRuneSockets: number;
  priority: UpgradePriority;
  isUnique: boolean;
  isTwoHandOccupied: boolean;
  excludedFromAverage: boolean;
  issues: SlotIssue[];
  suggestions: string[];
  breakdown: SlotScoreBreakdown;
}

export type ResistanceElement = 'fire' | 'cold' | 'lightning' | 'chaos';

export type ResistanceStatus = 'uncapped' | 'critical_low' | 'optimal' | 'overcapped';

export interface ResistanceContributor {
  slot: EquipmentSlot;
  itemName: string;
  source: 'affix' | 'implicit' | 'rune';
  text: string;
  value: number;
}

export interface ResistanceReport {
  element: ResistanceElement;
  label: string;
  current: number;
  overcap: number;
  totalUncapped: number;
  capTarget: number;
  overcapThreshold: number;
  gapToCap: number;
  excessOverThreshold: number;
  status: ResistanceStatus;
  gearTotal: number;
  contributors: ResistanceContributor[];
}

export interface PassiveNodeSummary {
  id: number;
  name: string;
  kind: string;
  stats: string[];
  ascendancyName?: string;
}

export interface PassiveTreeAnalysis {
  score: number;
  totalAllocated: number;
  mainCount: number;
  weaponSet1Count: number;
  weaponSet2Count: number;
  ascendancyCount: number;
  keystoneCount: number;
  notableCount: number;
  jewelSocketCount: number;
  socketedJewelCount: number;
  attributeCounts: {
    str: number;
    dex: number;
    int: number;
  };
  enrichedWithGgg: boolean;
  keystones: PassiveNodeSummary[];
  notables: PassiveNodeSummary[];
  ascendancyNodes: PassiveNodeSummary[];
  nearbySuggestions: PassiveNodeSummary[];
  issues: SlotIssue[];
  suggestions: string[];
}

export interface GemGroupAnalysis {
  name: string;
  level: number;
  supportCount: number;
  supports: string[];
  score: number;
  issues: SlotIssue[];
  suggestions: string[];
}

export interface GemsAnalysis {
  score: number;
  totalActiveSkills: number;
  totalSupports: number;
  avgLevel: number;
  underleveledCount: number;
  lowLinkCount: number;
  groups: GemGroupAnalysis[];
  issues: SlotIssue[];
  suggestions: string[];
}

export interface BuildAnalysisSummary {
  buildId: string;
  buildName: string;
  analyzedAt: string;
  activeWeaponSet: ActiveWeaponSet;
  hasSet3: boolean;
  overallScore: number;
  totalEquipped: number;
  rareCount: number;
  magicCount: number;
  uniqueCount: number;
  emptySlots: number;
  totalOpenPrefixes: number;
  totalOpenSuffixes: number;
  totalEmptyRuneSockets: number;
  topPrioritySlots: EquipmentSlot[];
  resistances: Record<ResistanceElement, ResistanceReport>;
  globalAlerts: SlotIssue[];
  slots: SlotAnalysis[];
  effectiveStats: CharacterStats;
  passiveTreeAnalysis?: PassiveTreeAnalysis;
  gemsAnalysis?: GemsAnalysis;
}

export interface StatDelta {
  key: string;
  label: string;
  current: number;
  other: number;
  delta: number;
  unit?: string;
}

export interface SlotComparisonEntry {
  slot: EquipmentSlot;
  currentItemName: string | null;
  otherItemName: string | null;
  currentRarity: EquippedItem['rarity'] | null;
  otherRarity: EquippedItem['rarity'] | null;
  currentScore: number;
  otherScore: number;
  scoreDelta: number;
  currentExcluded: boolean;
  otherExcluded: boolean;
}

export interface BuildComparisonResult {
  currentBuildName: string;
  otherBuildName: string;
  currentClass: string;
  otherClass: string;
  currentLevel: number;
  otherLevel: number;
  currentOverallScore: number;
  otherOverallScore: number;
  overallScoreDelta: number;
  currentPassives: number;
  otherPassives: number;
  passivesDelta: number;
  currentSkills: number;
  otherSkills: number;
  skillsDelta: number;
  statDeltas: StatDelta[];
  resistanceDeltas: StatDelta[];
  slots: SlotComparisonEntry[];
}
