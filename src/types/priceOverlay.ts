import type { ItemRarity } from './item';

export type PriceVerdict = 'npc' | 'market' | 'high_value' | 'unknown';

export type TradeCurrencyCode = 'divine' | 'exalted' | 'chaos' | 'regal' | 'alch' | 'aug' | 'transmute' | 'other';

export type OverlayTradeStatus = 'securable' | 'available' | 'any';

export interface ParsedPoE2Mod {
  text: string;
  isImplicit: boolean;
  statId?: string;
  value?: number;
}

export interface ParsedPoE2Item {
  rawText: string;
  itemClass: string;
  rarity: ItemRarity | 'currency' | 'gem' | 'unknown';
  name: string;
  baseType: string;
  ilvl: number;
  quality: number;
  runeSockets: number;
  corrupted: boolean;
  unidentified: boolean;
  mods: ParsedPoE2Mod[];
  tradeCategory?: string;
  locale?: 'en' | 'es';
  baseTypeEn?: string;
  fingerprint: string;
}

export interface TradeLeagueOption {
  id: string;
  text: string;
  isChallenge: boolean;
}

export interface PriceListingSample {
  amount: number;
  currency: string;
  normalizedExalted: number;
  accountName?: string;
  indexed?: string;
}

export interface PriceCheckResult {
  fingerprint: string;
  item: ParsedPoE2Item;
  league: string;
  status: OverlayTradeStatus;
  verdict: PriceVerdict;
  verdictReason: string;
  totalListings: number;
  minPrice?: { amount: number; currency: string; normalizedExalted: number };
  medianPrice?: { amount: number; currency: string; normalizedExalted: number };
  maxPrice?: { amount: number; currency: string; normalizedExalted: number };
  samples: PriceListingSample[];
  tradeUrl: string;
  source: 'live_trade2' | 'cache' | 'estimated';
  checkedAt: string;
  appliedFilterLabels: string[];
  error?: string;
}

export type OverlayPositionMode =
  | 'screen_top_right'
  | 'tooltip_top_right'
  | 'below_cursor';

export interface OverlaySettings {
  enabled: boolean;
  league: string;
  status: OverlayTradeStatus;
  minMarketValueExalted: number;
  shortcut: string;
  positionMode: OverlayPositionMode;
  offsetX: number;
  anchorOffsetY: number;
  opacity: number;
  clipboardWatch: boolean;
  autoHover: boolean;
  hoverDelayMs: number;
}

export interface SessionDropSummary {
  itemCount: number;
  marketCount: number;
  totalExalted: number;
  topDrop?: {
    name: string;
    amount: number;
    currency: string;
    normalizedExalted: number;
  };
  startedAt: string;
}

export interface OverlayStatePayload {
  settings: OverlaySettings;
  lastResult: PriceCheckResult | null;
  statusMessage?: string;
  isChecking: boolean;
  screenX?: number;
  screenY?: number;
  sessionSummary?: SessionDropSummary;
}

export interface PinnedInventoryItem {
  slotKey: string; // `${col}-${row}` in 12x5 grid
  col: number;
  row: number;
  result: PriceCheckResult;
}

export const FALLBACK_POE2_LEAGUES: readonly TradeLeagueOption[] = [
  { id: 'Conquerors of Wraeclast', text: 'Conquerors of Wraeclast (Actual)', isChallenge: true },
  { id: 'HC Conquerors of Wraeclast', text: 'HC Conquerors of Wraeclast', isChallenge: true },
  { id: 'Standard', text: 'Standard', isChallenge: false },
  { id: 'Hardcore', text: 'Hardcore', isChallenge: false },
] as const;

export const DEFAULT_OVERLAY_SETTINGS: OverlaySettings = {
  enabled: false,
  league: 'Conquerors of Wraeclast',
  status: 'securable',
  minMarketValueExalted: 1,
  shortcut: '',
  positionMode: 'screen_top_right',
  offsetX: 0,
  anchorOffsetY: 0,
  opacity: 0.95,
  clipboardWatch: true,
  autoHover: true,
  hoverDelayMs: 450,
};
