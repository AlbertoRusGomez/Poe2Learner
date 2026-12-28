import type { EquipmentSlot } from './build';

export type CraftingBudgetTier = 'basic' | 'balanced' | 'minmax';

export interface CraftingHandoff {
  slot: EquipmentSlot;
  baseType?: string;
  ilvl?: number;
  budgetTier?: CraftingBudgetTier;
  targetModTexts?: string[];
  sourceItemName?: string;
}

export interface CraftingFailurePlan {
  action: string;
  currencyUsed: string;
  omenUsed?: string;
  returnToStep?: number;
}

export interface CraftingStep {
  order: number;
  phase?: 'base' | 'magic' | 'rare' | 'desecrate' | 'anoint' | 'lock' | 'finish' | 'runes';
  action: string;
  currencyUsed: string;
  omenUsed?: string;
  expectedMod: string;
  probability: number;
  estimatedAttempts: number;
  notes?: string;
  onFail?: CraftingFailurePlan;
}

export interface AffixPoolEntry {
  id: string;
  group: string;
  label: string;
  type: 'prefix' | 'suffix';
  tier: number;
  minIlvl: number;
  weight: number;
  probabilityPct: number;
  minVal: number;
  maxVal: number;
  tags: string[];
  isDesired: boolean;
  isBlockedByIlvl: boolean;
}

export interface IlvlAnalysis {
  chosenIlvl: number;
  minRequiredForTargets: number;
  optimalIlvl: number;
  blockedDilutionCount: number;
  blockedDilutionWeight: number;
  explanation: string;
}

export interface CraftingPlan {
  targetSlot: EquipmentSlot;
  targetBase: string;
  targetItemClass?: string;
  budgetTier?: CraftingBudgetTier;
  requiredIlvl: number;
  optimalIlvl?: number;
  desiredAffixes: string[];
  desiredAffixIds?: string[];
  totalPrefixWeight?: number;
  totalSuffixWeight?: number;
  desiredPrefixProbability?: number;
  desiredSuffixProbability?: number;
  expectedTotalAttempts?: number;
  ilvlAnalysis?: IlvlAnalysis;
  affixPool?: AffixPoolEntry[];
  steps: CraftingStep[];
  alternativeTips?: string[];
  tradeBaseUrl?: string;
}
