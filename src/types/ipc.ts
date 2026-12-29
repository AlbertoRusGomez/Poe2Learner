import type { AffixDefinition } from './affix';
import type {
  AiAnalysisReport,
  AiAnalyzeRequest,
  AiChatRequest,
  AiChatStepRequest,
  AiChatStepResponse,
  AiProvider,
  AiSettingsPublic,
  AiSettingsUpdate,
} from './ai';
import type { BuildAnalysisSummary } from './analysis';
import type {
  ActiveWeaponSet,
  CharacterBuild,
  EquipmentSlot,
  SavedBuildSummary,
} from './build';
import type { CraftingPlan } from './crafting';
import type { BaseItemDefinition } from './item';
import type {
  OverlaySettings,
  OverlayStatePayload,
  PriceCheckResult,
  TradeLeagueOption,
} from './priceOverlay';

export type AppSection =
  | 'character'
  | 'importer'
  | 'optimizer'
  | 'crafting'
  | 'market'
  | 'price_overlay'
  | 'tools';

export interface IpcResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface Pob2EngineStatus {
  available: boolean;
  pobPath?: string;
  luajitPath?: string;
  reason?: string;
}

export interface Pob2DpsResult {
  totalDps: number;
  skillDps: Record<string, number>;
  source: 'pob2';
}

export interface MarketPriceQuote {
  totalListings: number;
  minExalted: number;
  medianExalted: number;
  minDisplay: string;
  medianDisplay: string;
  tradeUrl: string;
  source: 'live_trade2' | 'cache';
  checkedAt: string;
  error?: string;
}

export interface Pob2LocalBuildEntry {
  name: string;
  filePath: string;
  folder: string;
  sizeBytes: number;
  modifiedAt: string;
  source: 'pob2' | 'game_planner';
}

export interface Poe2ApiBridge {
  builds: {
    list: () => Promise<IpcResult<SavedBuildSummary[]>>;
    get: (id: string) => Promise<IpcResult<CharacterBuild | null>>;
    save: (build: CharacterBuild) => Promise<IpcResult<SavedBuildSummary>>;
    delete: (id: string) => Promise<IpcResult<boolean>>;
    loadSample: () => Promise<IpcResult<CharacterBuild>>;
  };
  db: {
    getBaseItems: (slot?: EquipmentSlot) => Promise<IpcResult<BaseItemDefinition[]>>;
    getAffixes: (slot?: EquipmentSlot) => Promise<IpcResult<AffixDefinition[]>>;
    getStatsCount: () => Promise<
      IpcResult<{ builds: number; baseItems: number; affixes: number }>
    >;
  };
  analysis: {
    ping: () => Promise<IpcResult<{ status: string; phase: number }>>;
    analyze: (
      build: CharacterBuild,
      weaponSet?: ActiveWeaponSet
    ) => Promise<IpcResult<BuildAnalysisSummary>>;
  };
  ai: {
    getSettings: () => Promise<IpcResult<AiSettingsPublic>>;
    saveSettings: (update: AiSettingsUpdate) => Promise<IpcResult<AiSettingsPublic>>;
    clearKey: (provider: AiProvider) => Promise<IpcResult<AiSettingsPublic>>;
    getLatestReport: (
      buildId: string,
      weaponSet: ActiveWeaponSet
    ) => Promise<IpcResult<AiAnalysisReport | null>>;
    saveReport: (report: AiAnalysisReport) => Promise<IpcResult<AiAnalysisReport>>;
    analyze: (request: AiAnalyzeRequest) => Promise<IpcResult<AiAnalysisReport>>;
    chat: (request: AiChatRequest) => Promise<IpcResult<{ reply: string; provider: AiProvider; model: string }>>;
    chatStep: (request: AiChatStepRequest) => Promise<IpcResult<AiChatStepResponse>>;
    transcribeAudio: (params: {
      audioBase64: string;
      mimeType: string;
      language?: string;
    }) => Promise<IpcResult<{ text: string; provider: 'groq' }>>;
  };
  crafting: {
    ping: () => Promise<IpcResult<{ status: string; phase: number }>>;
    previewPlaceholder: (slot: EquipmentSlot) => Promise<IpcResult<CraftingPlan | null>>;
    generatePlan: (params: {
      targetSlot: EquipmentSlot;
      baseItemId: string;
      desiredAffixIds: string[];
      chosenIlvl?: number;
      build?: CharacterBuild | null;
    }) => Promise<IpcResult<CraftingPlan>>;
  };
  price: {
    getLeagues: () => Promise<IpcResult<TradeLeagueOption[]>>;
    getSettings: () => Promise<IpcResult<OverlaySettings>>;
    saveSettings: (update: Partial<OverlaySettings>) => Promise<IpcResult<OverlaySettings>>;
    setOverlayEnabled: (enabled: boolean) => Promise<IpcResult<OverlayStatePayload>>;
    getOverlayState: () => Promise<IpcResult<OverlayStatePayload>>;
    checkItemText: (
      rawText: string,
      options?: { league?: string; status?: OverlaySettings['status']; forceRefresh?: boolean }
    ) => Promise<IpcResult<PriceCheckResult>>;
    checkClipboard: () => Promise<IpcResult<PriceCheckResult | null>>;
    getHistory: () => Promise<IpcResult<PriceCheckResult[]>>;
    resetSession: () => Promise<IpcResult<OverlayStatePayload>>;
    checkMarketQuery: (params: {
      league: string;
      status: OverlaySettings['status'];
      query: Record<string, unknown>;
      cacheKey: string;
    }) => Promise<IpcResult<MarketPriceQuote>>;
    onOverlayUpdate: (callback: (payload: OverlayStatePayload) => void) => () => void;
  };
  pob2: {
    getStatus: () => Promise<IpcResult<Pob2EngineStatus>>;
    calculateBuildDps: (
      build: CharacterBuild,
      weaponSet?: ActiveWeaponSet
    ) => Promise<IpcResult<Pob2DpsResult>>;
    listLocalBuilds: () => Promise<IpcResult<Pob2LocalBuildEntry[]>>;
    readBuildFile: (filePath: string) => Promise<IpcResult<{ name: string; content: string }>>;
    decodeCode: (code: string) => Promise<IpcResult<string>>;
  };
  tracker?: {
    getState: () => Promise<IpcResult<SessionTrackerState>>;
    start: () => Promise<IpcResult<SessionTrackerState>>;
    stop: () => Promise<IpcResult<SessionTrackerState>>;
    reset: () => Promise<IpcResult<SessionTrackerState>>;
    pickLogFile: () => Promise<IpcResult<SessionTrackerState | null>>;
    onUpdate: (callback: (state: SessionTrackerState) => void) => () => void;
  };
  cheatsheet?: {
    toggle: () => Promise<IpcResult<{ visible: boolean; shortcut: string; registered: boolean }>>;
    hide: () => Promise<IpcResult<boolean>>;
    getState: () => Promise<IpcResult<{ visible: boolean; shortcut: string; registered: boolean }>>;
    setShortcut: (accelerator: string) => Promise<IpcResult<{ shortcut: string; registered: boolean }>>;
  };
  perf?: {
    detect: (customConfigPath?: string | null) => Promise<IpcResult<PerformanceEnvironmentDto>>;
    pickConfig: () => Promise<IpcResult<PerformanceEnvironmentDto | null>>;
    applySettings: (params: {
      configPath: string;
      settings: Record<string, string>;
    }) => Promise<IpcResult<{ updatedKeys: string[]; env: PerformanceEnvironmentDto }>>;
    restoreBackup: (configPath: string) => Promise<IpcResult<PerformanceEnvironmentDto>>;
    clearShaderCache: (configPath?: string | null) => Promise<IpcResult<{ freedMb: number; removedDirs: string[]; skippedLocked?: number; env: PerformanceEnvironmentDto }>>;
  };
}

export interface SystemHardwareDto {
  cpuModel: string;
  cpuCores: number;
  cpuThreads: number;
  totalRamGb: number;
  freeRamGb: number;
  ramUsedPct: number;
  gpuName: string;
  vramGb: number | null;
  vramSource: 'nvidia-smi' | 'inferred' | 'unknown';
}

export interface CacheLocationDto {
  id: string;
  label: string;
  path: string;
  sizeMb: number;
  kind: 'poe2' | 'nvidia' | 'amd' | 'd3d';
}

export interface Poe2ConfigSnapshotDto {
  found: boolean;
  configPath: string | null;
  gameRunning: boolean;
  hasBackup: boolean;
  backupAt: string | null;
  settings: Record<string, string>;
  shaderCacheMb: number;
  cacheLocations: CacheLocationDto[];
}

export interface PerformanceEnvironmentDto {
  hardware: SystemHardwareDto;
  config: Poe2ConfigSnapshotDto;
}

export interface SessionTrackerEvent {
  id: string;
  timestamp: string;
  kind: 'area' | 'death' | 'level_up';
  label: string;
  area?: string;
}

export interface SessionTrackerState {
  running: boolean;
  logPath: string | null;
  logFound: boolean;
  startedAt: string | null;
  elapsedSeconds: number;
  currentArea: string | null;
  currentAreaEnteredAt: string | null;
  mapsCompleted: number;
  avgMapSeconds: number;
  deaths: number;
  levelUps: number;
  events: SessionTrackerEvent[];
}
