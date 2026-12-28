import { create } from 'zustand';
import type { EquipmentSlot } from '@/types';
import { FALLBACK_POE2_LEAGUES } from '@/types/priceOverlay';

export interface WishlistItem {
  id: string;
  slot: EquipmentSlot;
  itemName: string;
  baseType: string;
  ilvl: number;
  targetModTexts: string[];
  tradeUrl: string;
  sourceBuildName?: string;
  purchased: boolean;
  addedAt: string;
  quotedMin?: string;
  quotedMedian?: string;
}

const STORAGE_KEY = 'poe2.market.wishlist.v1';
const LEAGUE_STORAGE_KEY = 'poe2.market.league.v1';

function readActiveLeague(): string {
  try {
    const raw = window.localStorage.getItem(LEAGUE_STORAGE_KEY);
    if (raw && raw.trim()) return raw.trim();
  } catch {
    // ignore storage errors
  }
  return FALLBACK_POE2_LEAGUES[0].id;
}

function writeActiveLeague(league: string): void {
  try {
    window.localStorage.setItem(LEAGUE_STORAGE_KEY, league);
  } catch {
    // ignore quota errors
  }
}

function readWishlist(): WishlistItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WishlistItem[]) : [];
  } catch {
    return [];
  }
}

function writeWishlist(items: WishlistItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

interface MarketStoreState {
  wishlist: WishlistItem[];
  activeLeague: string;
  setActiveLeague: (league: string) => void;
  addItem: (item: Omit<WishlistItem, 'id' | 'purchased' | 'addedAt'>) => void;
  removeItem: (id: string) => void;
  togglePurchased: (id: string) => void;
  setQuote: (id: string, minDisplay: string, medianDisplay: string) => void;
  clearPurchased: () => void;
  hasItemKey: (slot: EquipmentSlot, itemName: string) => boolean;
}

export const useMarketStore = create<MarketStoreState>((set, get) => ({
  wishlist: readWishlist(),
  activeLeague: readActiveLeague(),

  setActiveLeague: (league) => {
    const trimmed = league.trim();
    if (!trimmed) return;
    writeActiveLeague(trimmed);
    set({ activeLeague: trimmed });
  },

  addItem: (entry) => {
    const current = get().wishlist;
    const dup = current.some(
      (i) =>
        i.slot === entry.slot &&
        i.itemName.trim().toLowerCase() === entry.itemName.trim().toLowerCase()
    );
    if (dup) return;

    const next: WishlistItem[] = [
      {
        ...entry,
        id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        purchased: false,
        addedAt: new Date().toISOString(),
      },
      ...current,
    ];
    writeWishlist(next);
    set({ wishlist: next });
  },

  removeItem: (id) => {
    const next = get().wishlist.filter((i) => i.id !== id);
    writeWishlist(next);
    set({ wishlist: next });
  },

  togglePurchased: (id) => {
    const next = get().wishlist.map((i) =>
      i.id === id ? { ...i, purchased: !i.purchased } : i
    );
    writeWishlist(next);
    set({ wishlist: next });
  },

  setQuote: (id, minDisplay, medianDisplay) => {
    const next = get().wishlist.map((i) =>
      i.id === id ? { ...i, quotedMin: minDisplay, quotedMedian: medianDisplay } : i
    );
    writeWishlist(next);
    set({ wishlist: next });
  },

  clearPurchased: () => {
    const next = get().wishlist.filter((i) => !i.purchased);
    writeWishlist(next);
    set({ wishlist: next });
  },

  hasItemKey: (slot, itemName) =>
    get().wishlist.some(
      (i) =>
        i.slot === slot &&
        i.itemName.trim().toLowerCase() === itemName.trim().toLowerCase()
    ),
}));
