import rawGemCatalog from '../../../data/poe2-gem-catalog.json';

export type GemCatalogKind = 'skill' | 'spirit' | 'meta' | 'support';
export type GemCatalogColor = 'str' | 'dex' | 'int' | 'white';

export interface GemCatalogEntry {
  name: string;
  kind: GemCatalogKind;
  color: GemCatalogColor;
  /** Exact flat Spirit reservation from PathOfBuilding-PoE2 (`spiritReservationFlat`). */
  spiritCost?: number;
  /** True when PoB2 marks the skill `fromItem = true` (granted innately by an item). */
  fromItem?: boolean;
  /** True for default weapon attacks (`SkillGemPlayerDefault*`), Parry, Raise Shield. */
  isBasicOrInnate?: boolean;
  /** Attribute requirement weight (0–100) from PoB2 `Gems.lua` (`reqStr`/`reqDex`/`reqInt`). */
  reqStr?: number;
  reqDex?: number;
  reqInt?: number;
  maxLevel?: number;
  tagString?: string;
  skillTypes?: string[];
  requireSkillTypes?: string[];
  excludeSkillTypes?: string[];
  /** Character level requirement at Lv 20 (or its base level). */
  lv20Req?: number;
  description?: string;
}

const CATALOG = rawGemCatalog as Record<string, GemCatalogEntry>;

const CATALOG_ALIASES: Record<string, string> = {
  'increased area of effect': 'magnified area',
  'concentrated effect': 'concentrated area',
  'increased critical hit chance': 'pinpoint critical',
  'increased critical strikes': 'pinpoint critical',
  'increased critical hit damage': 'supercritical',
  'increased critical damage': 'supercritical',
  'faster attacks': 'rapid attacks',
  'faster casting': 'rapid casting',
  'melee physical damage': 'heft',
  'cast on shock': 'cast on elemental ailment',
  'cast on freeze': 'cast on elemental ailment',
  'cast on ignite': 'cast on elemental ailment',
  'arcane tempo': 'rapid casting',
  inspiration: 'efficiency',
  persistence: 'prolonged duration',
  ingenuity: 'cooldown recovery',
};

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Looks up an authoritative PoE2 gem entry synced from PathOfBuilding-PoE2.
 * Falls back cleanly across aliases and tier suffixes (`I`/`II`/`III`).
 */
export function lookupGem(name: string): GemCatalogEntry | null {
  const norm = normalize(name);
  if (!norm) return null;

  if (CATALOG[norm]) return CATALOG[norm];

  const aliased = CATALOG_ALIASES[norm];
  if (aliased && CATALOG[aliased]) return CATALOG[aliased];

  // Try stripping or appending common PoE2 support tiers ("II", "I", "III")
  const base = norm.replace(/\s+(?:i|ii|iii|iv|v)$/i, '').trim();
  if (base && CATALOG[base]) return CATALOG[base];
  if (base && CATALOG_ALIASES[base] && CATALOG[CATALOG_ALIASES[base]]) {
    return CATALOG[CATALOG_ALIASES[base]];
  }
  for (const suffix of [' i', ' ii', ' iii']) {
    if (CATALOG[`${base}${suffix}`]) return CATALOG[`${base}${suffix}`];
  }

  return null;
}

/**
 * Searches the local PoE2 gem catalog by name/tag/description (for AI tool-calling & UI).
 */
export function searchGems(
  query: string,
  opts?: { kind?: GemCatalogKind; limit?: number }
): GemCatalogEntry[] {
  const q = normalize(query);
  const limit = Math.max(1, Math.min(25, opts?.limit ?? 10));
  if (!q) return [];

  const tokens = q.split(' ').filter(Boolean);
  const scored: Array<{ score: number; entry: GemCatalogEntry }> = [];

  for (const [key, entry] of Object.entries(CATALOG)) {
    if (opts?.kind && entry.kind !== opts.kind) continue;

    let score = 0;
    if (key === q) score = 100;
    else if (key.startsWith(q)) score = 70;
    else if (key.includes(q)) score = 50;
    else {
      const hay = `${key} ${(entry.tagString ?? '').toLowerCase()} ${(entry.description ?? '').toLowerCase()}`;
      if (tokens.every((t) => hay.includes(t))) score = 25;
      else continue;
    }

    // Prefer craftable/equippable gems slightly over item-only duplicates
    if (!entry.fromItem) score += 2;
    scored.push({ score, entry });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return scored.slice(0, limit).map((s) => s.entry);
}

/**
 * Returns the exact PoB2 flat Spirit reservation cost for a gem (0 for non-Spirit/basic skills).
 */
export function getExactSpiritCost(name: string): number {
  const entry = lookupGem(name);
  if (!entry || entry.isBasicOrInnate) return 0;
  return entry.spiritCost ?? 0;
}

export function isCatalogSpiritGem(name: string): boolean {
  const entry = lookupGem(name);
  if (!entry || entry.isBasicOrInnate) return false;
  return entry.kind === 'spirit' || entry.kind === 'meta' || (entry.spiritCost ?? 0) > 0;
}

export function isCatalogMetaGem(name: string): boolean {
  const entry = lookupGem(name);
  return entry?.kind === 'meta';
}

export function isCatalogFromItem(name: string): boolean {
  const entry = lookupGem(name);
  return Boolean(entry?.fromItem);
}

/**
 * Estimates PoE2 STR/DEX/INT requirements for a gem at a target gem level using PoB2's
 * `reqStr`/`reqDex`/`reqInt` attribute weights (0–100) and `lv20Req`.
 */
export function estimateGemAttributeReq(
  entry: GemCatalogEntry,
  targetLevel = 20
): { str: number; dex: number; int: number; levelReq: number } {
  const maxLv = entry.maxLevel ?? 20;
  const clampedLv = Math.max(1, Math.min(maxLv, Math.round(targetLevel)));
  const baseLvReq = entry.lv20Req ?? 90;
  const levelReq =
    maxLv > 1 ? Math.max(1, Math.round((baseLvReq * clampedLv) / maxLv)) : baseLvReq;

  // PoE2 scales single-attribute Lv20 gems up to ~150-205 req at level 90,
  // and dual-attribute (50/50) gems up to ~80-115 in each.
  const reqAtLevel = (weight: number | undefined): number => {
    if (!weight || weight <= 0) return 0;
    const scale = 2.28 * (weight / 100);
    return Math.max(1, Math.round((levelReq * scale) / 1) );
  };

  return {
    str: reqAtLevel(entry.reqStr),
    dex: reqAtLevel(entry.reqDex),
    int: reqAtLevel(entry.reqInt),
    levelReq,
  };
}

/**
 * Checks whether a PoE2 support gem is compatible with an active skill gem using
 * PoB2's `requireSkillTypes` and `excludeSkillTypes` rules.
 * Uses conservative OR matching for `requireSkillTypes` (matches PoB2 semantics) so
 * complex compound tags don't trigger false-positive rejections.
 */
export function checkSupportCompatibility(
  supportName: string,
  skillName: string
): { compatible: boolean; reason?: string } {
  const sup = lookupGem(supportName);
  const skill = lookupGem(skillName);

  if (!sup) {
    return {
      compatible: false,
      reason: `La gema de soporte "${supportName}" no existe en el catálogo oficial de PoE2.`,
    };
  }
  if (sup.kind !== 'support') {
    return {
      compatible: false,
      reason: `"${sup.name}" es de tipo "${sup.kind}", NO una gema de soporte.`,
    };
  }
  if (!skill) {
    return { compatible: true };
  }
  if (skill.kind === 'meta') {
    // Meta-gems host both triggered Spells and supports affecting the trigger/energy loop
    return { compatible: true };
  }
  if (!skill.skillTypes || skill.skillTypes.length === 0) {
    return { compatible: true };
  }

  const skillTypeSet = new Set(skill.skillTypes);

  if (sup.excludeSkillTypes && sup.excludeSkillTypes.length > 0) {
    for (const ex of sup.excludeSkillTypes) {
      if (skillTypeSet.has(ex)) {
        return {
          compatible: false,
          reason: `"${sup.name}" no es compatible con "${skill.name}" (excluye tag ${ex}).`,
        };
      }
    }
  }

  if (sup.requireSkillTypes && sup.requireSkillTypes.length > 0) {
    // PoB2's requireSkillTypes list uses RPN logic (with OR/AND/NOT operators stripped in our flat array),
    // so check whether ANY required tag matches (only flag when NONE of them exist).
    const hasMatch = sup.requireSkillTypes.some((req) => skillTypeSet.has(req));
    if (!hasMatch) {
      return {
        compatible: false,
        reason: `"${sup.name}" requiere tags [${sup.requireSkillTypes.join(' / ')}], pero "${skill.name}" tiene [${skill.tagString ?? skill.skillTypes.slice(0, 6).join(', ')}].`,
      };
    }
  }

  return { compatible: true };
}
