import type { ActiveWeaponSet, AttributeChoice, EquipmentSlot } from './build';
import type { ItemRarity } from './item';

export type AiProvider = 'groq' | 'gemini';

export type AiOptimizationPreference =
  | 'aoe_clear'
  | 'single_target'
  | 'survivability'
  | 'mapping_speed'
  | 'chaos_res'
  | 'low_budget'
  | 'endgame_minmax'
  | 'crit_scaling';

export interface AiPreferenceOption {
  id: AiOptimizationPreference;
  label: string;
  description: string;
}

export const AI_PREFERENCE_OPTIONS: readonly AiPreferenceOption[] = [
  {
    id: 'aoe_clear',
    label: 'Daño en área (AoE)',
    description: 'Priorizar limpieza de packs, alcance y proliferación',
  },
  {
    id: 'single_target',
    label: 'Single Target / Bosses',
    description: 'Maximizar DPS sostenido contra jefes y raros duros',
  },
  {
    id: 'survivability',
    label: 'Supervivencia',
    description: 'Vida, ES, evasión, defensas y mitigación de daño',
  },
  {
    id: 'mapping_speed',
    label: 'Velocidad de mapping',
    description: 'Velocidad de movimiento, ataque y fluidez en mapas',
  },
  {
    id: 'chaos_res',
    label: 'Cap de Chaos Res',
    description: 'Acercar la resistencia al caos al 50–75% sin perder caps elementales',
  },
  {
    id: 'low_budget',
    label: 'Presupuesto bajo',
    description: 'Mejoras baratas y de mayor impacto por coste',
  },
  {
    id: 'endgame_minmax',
    label: 'Min-max Endgame',
    description: 'Afijos T1, bases iLvl 81–82+ y optimización máxima',
  },
  {
    id: 'crit_scaling',
    label: 'Crítico',
    description: 'Probabilidad de crítico y multiplicador crítico',
  },
] as const;

export interface AiEquipmentDiff {
  slot: EquipmentSlot;
  action: 'replace' | 'craft' | 'add_rune' | 'swap_mod';
  newName?: string;
  newBaseType?: string;
  newRarity?: ItemRarity;
  newIlvl?: number;
  addPrefixes: string[];
  removePrefixes: string[];
  addSuffixes: string[];
  removeSuffixes: string[];
  addRunes: string[];
  removeRunes: string[];
  reason?: string;
}

export interface AiSkillDiff {
  skillName: string;
  newLevel?: number;
  newQuality?: number;
  addSupports: string[];
  removeSupports: string[];
  reason?: string;
}

export interface AiAttributeDiff {
  nodeId: number;
  choice: AttributeChoice;
}

export interface AiPassiveTreeDiff {
  addNodeIds: number[];
  removeNodeIds: number[];
  attributeChanges: AiAttributeDiff[];
  summary?: string;
}

export interface AiProposedChanges {
  equipmentChanges: AiEquipmentDiff[];
  skillChanges: AiSkillDiff[];
  passiveTreeChanges: AiPassiveTreeDiff;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  /** Optional list of local PoE2/PoB2 tools invoked to ground this reply. */
  toolsUsed?: string[];
}

export interface AiChatRequest {
  provider?: AiProvider;
  model?: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiToolDeclarationParam {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface AiToolCallPayload {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AiChatStepMessage {
  role: 'user' | 'assistant' | 'tool';
  content?: string;
  toolCalls?: AiToolCallPayload[];
  toolCallId?: string;
  toolName?: string;
  toolResult?: Record<string, unknown>;
  /** Raw Gemini model parts preserved verbatim for thoughtSignature compatibility. */
  rawParts?: unknown[];
}

export interface AiChatStepRequest {
  provider?: AiProvider;
  model?: string;
  systemPrompt: string;
  messages: AiChatStepMessage[];
  tools?: AiToolDeclarationParam[];
  temperature?: number;
  jsonMode?: boolean;
}

export interface AiChatStepResponse {
  reply?: string;
  toolCalls?: AiToolCallPayload[];
  rawParts?: unknown[];
  provider: AiProvider;
  model: string;
  toolsUnsupported?: boolean;
}

export type AiRecommendationCategory =
  | 'equipment'
  | 'passive_tree'
  | 'gems'
  | 'synergy';

export type AiRecommendationPriority = 'critical' | 'high' | 'medium' | 'low';

export interface AiSettingsPublic {
  defaultProvider: AiProvider;
  groqModel: string;
  geminiModel: string;
  hasGroqKey: boolean;
  hasGeminiKey: boolean;
  groqKeyHint?: string;
  geminiKeyHint?: string;
  storageMode: 'safeStorage' | 'sqlite_plain' | 'localStorage' | 'none';
}

export interface AiSettingsUpdate {
  defaultProvider?: AiProvider;
  groqModel?: string;
  geminiModel?: string;
  groqApiKey?: string;
  geminiApiKey?: string;
}

export interface AiRecommendation {
  title: string;
  priority: AiRecommendationPriority;
  category: AiRecommendationCategory;
  target?: string;
  currentIssue: string;
  recommendedChange: string;
  expectedImpact: string;
  validationWarnings?: string[];
  /** Optional provenance marker when appended from an interactive Chat IA reply. */
  source?: 'ai' | 'chat';
}

export interface AiValidationSummary {
  checked: boolean;
  filteredCount: number;
  flaggedCount: number;
  usedGggTree: boolean;
}

export interface AiAnalysisReport {
  id: string;
  buildId: string;
  weaponSet: ActiveWeaponSet;
  provider: AiProvider;
  model: string;
  createdAt: string;
  executiveSummary: string;
  strengths: string[];
  weaknesses: string[];
  quickWins: string[];
  equipmentRecommendations: AiRecommendation[];
  passiveTreeRecommendations: AiRecommendation[];
  gemsRecommendations: AiRecommendation[];
  groundedContextSummary: {
    allocatedNodes: number;
    notableCount: number;
    keystoneCount: number;
    skillCount: number;
    usedGggData: boolean;
  };
  preferences?: AiOptimizationPreference[];
  customGoal?: string;
  proposedChanges?: AiProposedChanges;
  validationSummary?: AiValidationSummary;
}

export interface AiAnalyzeRequest {
  buildId: string;
  weaponSet: ActiveWeaponSet;
  provider?: AiProvider;
  model?: string;
  systemPrompt: string;
  userPrompt: string;
  preferences?: AiOptimizationPreference[];
  customGoal?: string;
  groundedContextSummary: AiAnalysisReport['groundedContextSummary'];
}

export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export const GROQ_MODEL_OPTIONS = [
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
] as const;

export const DEPRECATED_GROQ_MODELS = new Set<string>([
  'mixtral-8x7b-32768',
  'gemma-7b-it',
  'llama3-70b-8192',
  'llama3-8b-8192',
]);

/**
 * Normalizes Groq model IDs: strips optional `groq/` router prefix and
 * automatically migrates decommissioned models to `DEFAULT_GROQ_MODEL`.
 */
export function normalizeGroqModel(model?: string | null): string {
  const cleaned = (model ?? '').trim().replace(/^groq\//i, '');
  if (!cleaned || DEPRECATED_GROQ_MODELS.has(cleaned.toLowerCase())) {
    return DEFAULT_GROQ_MODEL;
  }
  return cleaned;
}

export const GEMINI_MODEL_OPTIONS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
] as const;
