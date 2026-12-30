import rawUniques from '../../../data/poe2-uniques-catalog.json';
import rawRunes from '../../../data/poe2-runes-catalog.json';
import type { EquipmentSlot } from '../../types/build';

export interface UniqueCatalogEntry {
  name: string;
  baseType: string;
  category: string;
  league?: string;
  implicits?: string[];
  mods?: string[];
  grantedSkills?: string[];
}

export interface RuneCatalogEntry {
  name: string;
  kind: 'rune' | 'soul_core';
  /** Slot-specific effects from PoB2 ModRunes.lua (`weapon`, `armour`, `helmet`, `boots`, `gloves`, `wand`, `staff`, etc.). */
  effects: Record<string, string>;
  limit?: number;
  levelReq?: number;
}

const UNIQUES = rawUniques as Record<string, UniqueCatalogEntry>;
const RUNES = rawRunes as Record<string, RuneCatalogEntry>;

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function lookupUnique(name: string): UniqueCatalogEntry | null {
  const norm = normalize(name);
  if (!norm) return null;
  if (UNIQUES[norm]) return UNIQUES[norm];
  // Handle parenthetical suffixes like "Agnar (Two-Hand)"
  const stripped = norm.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return UNIQUES[stripped] ?? null;
}

export function searchUniques(
  query: string,
  opts?: { category?: string; limit?: number }
): UniqueCatalogEntry[] {
  const q = normalize(query);
  const limit = Math.max(1, Math.min(20, opts?.limit ?? 8));
  if (!q) return [];
  const cat = opts?.category?.trim().toLowerCase();
  const tokens = q.split(' ').filter(Boolean);
  const scored: Array<{ score: number; entry: UniqueCatalogEntry }> = [];

  for (const [key, entry] of Object.entries(UNIQUES)) {
    if (cat && entry.category.toLowerCase() !== cat) continue;
    let score = 0;
    if (key === q) score = 100;
    else if (key.startsWith(q)) score = 70;
    else if (key.includes(q)) score = 50;
    else {
      const hay = `${key} ${entry.baseType.toLowerCase()} ${(entry.implicits ?? []).join(' ').toLowerCase()} ${(entry.mods ?? []).join(' ').toLowerCase()} ${(entry.grantedSkills ?? []).join(' ').toLowerCase()}`;
      if (tokens.every((t) => hay.includes(t))) score = 25;
      else continue;
    }
    scored.push({ score, entry });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map((s) => s.entry);
}

export function lookupRune(name: string): RuneCatalogEntry | null {
  const norm = normalize(name);
  if (!norm) return null;
  return RUNES[norm] ?? null;
}

function slotToRuneKeys(slot?: EquipmentSlot | string): string[] {
  const s = (slot ?? '').toLowerCase();
  if (s === 'weapon1' || s === 'weapon2' || s === 'weapon') {
    return ['weapon', 'martial weapon', 'wand', 'staff', 'shield'];
  }
  if (s === 'helm' || s === 'helmet') return ['helmet', 'armour'];
  if (s === 'body') return ['body armour', 'armour'];
  if (s === 'gloves') return ['gloves', 'armour'];
  if (s === 'boots') return ['boots', 'armour'];
  if (s === 'amulet' || s === 'ring1' || s === 'ring2' || s === 'belt') {
    return [s, 'jewellery', 'armour'];
  }
  return ['weapon', 'armour', 'helmet', 'body armour', 'gloves', 'boots'];
}

export function getRuneEffectForSlot(
  runeName: string,
  slot?: EquipmentSlot | string
): string | null {
  const entry = lookupRune(runeName);
  if (!entry) return null;
  const keys = slotToRuneKeys(slot);
  for (const k of keys) {
    if (entry.effects[k]) return entry.effects[k];
  }
  // Fallback: first listed effect
  const first = Object.values(entry.effects)[0];
  return first ?? null;
}

export function searchRunes(
  query: string,
  opts?: { slot?: EquipmentSlot | string; limit?: number }
): Array<{ name: string; kind: 'rune' | 'soul_core'; effect?: string; effects: Record<string, string>; limit?: number }> {
  const q = normalize(query);
  const limit = Math.max(1, Math.min(20, opts?.limit ?? 8));
  if (!q) return [];
  const tokens = q.split(' ').filter(Boolean);
  const scored: Array<{ score: number; entry: RuneCatalogEntry; matchedEffect?: string }> = [];

  for (const [key, entry] of Object.entries(RUNES)) {
    const slotEffect = opts?.slot ? getRuneEffectForSlot(entry.name, opts.slot) : null;
    const effText = slotEffect ?? Object.values(entry.effects).join(' | ');
    let score = 0;
    if (key === q) score = 100;
    else if (key.startsWith(q)) score = 70;
    else if (key.includes(q)) score = 50;
    else {
      const hay = `${key} ${effText.toLowerCase()}`;
      if (tokens.every((t) => hay.includes(t))) score = 25;
      else continue;
    }
    scored.push({ score, entry, matchedEffect: slotEffect ?? undefined });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map((s) => ({
    name: s.entry.name,
    kind: s.entry.kind,
    ...(s.matchedEffect ? { effect: s.matchedEffect } : {}),
    effects: s.entry.effects,
    ...(s.entry.limit ? { limit: s.entry.limit } : {}),
  }));
}
