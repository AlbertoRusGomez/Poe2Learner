import rawGemIcons from '../../../data/gem-icons.json';

export type GemColor = 'red' | 'green' | 'blue' | 'white';
export type GemKind = 'skill' | 'spirit' | 'support';

export interface GemIconEntry {
  url: string;
  color: GemColor;
  kind: GemKind;
}

const GEM_ICON_MAP = rawGemIcons as Record<string, GemIconEntry>;

/**
 * Aliases for gems that were renamed, split, or consolidated across PoE2 patches
 * so older build exports (like sample-build.json) still resolve to real artwork.
 */
const GEM_ALIASES: Record<string, string> = {
  'arcane tempo': 'rapid casting',
  'cast on shock': 'cast on elemental ailment',
  'cast on freeze': 'cast on elemental ailment',
  'cast on ignite': 'cast on elemental ailment',
  conductivity: 'elemental weakness',
  flammability: 'elemental weakness',
  frostbite: 'elemental weakness',
  deceleration: 'heavy projectiles',
  ingenuity: 'cooldown recovery',
  inspiration: 'efficiency',
  persistence: 'prolonged duration',
  'strip away': 'potent exposure',
  // Common PoE1 / generic names LLMs output -> real PoE2 support gems
  'increased critical hit chance': 'pinpoint critical',
  'increased critical strikes': 'pinpoint critical',
  'critical strike': 'pinpoint critical',
  'critical strikes': 'pinpoint critical',
  'critical chance': 'pinpoint critical',
  'increased critical hit damage': 'supercritical',
  'increased critical damage': 'supercritical',
  'critical damage': 'supercritical',
  'critical multiplier': 'supercritical',
  'concentrated effect': 'concentrated area',
  'faster attacks': 'rapid attacks',
  'attack speed': 'rapid attacks',
  'faster casting': 'rapid casting',
  'cast speed': 'rapid casting',
  'melee physical damage': 'heft',
  'increased area of effect': 'magnified area',
};

function toTitleCase(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((w) => {
      if (/^(i|ii|iii|iv|v|vi)$/i.test(w)) return w.toUpperCase();
      if (w === 'of' || w === 'the' || w === 'on' || w === 'to') return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

export interface ResolvedSupportGem {
  /** Canonical PoE2 gem name (mapped from PoE1/generic alias when needed). */
  canonicalName: string;
  /** Original raw name suggested by the LLM (set when remapped). */
  originalName?: string;
  /** True when the gem exists in our local PoE2DB catalog (`gem-icons.json`). */
  isVerifiedPoE2: boolean;
  /** PoE2DB reference URL for inspecting exact gem effects. */
  poe2dbUrl: string;
  entry: GemIconEntry | null;
}

/**
 * Resolves a suggested support gem name against our local PoE2DB catalog (1,193 real PoE2 gems),
 * translating common PoE1/generic names (e.g. "Increased Critical Hit Chance" -> "Pinpoint Critical").
 */
export function resolveRealPoE2SupportGem(name: string): ResolvedSupportGem {
  const cleaned = name.trim().replace(/\s+/g, ' ');
  const normalized = normalizeGemName(cleaned);
  const base = stripTierSuffix(normalized);
  const mappedKey = GEM_ALIASES[normalized] ?? GEM_ALIASES[base];

  const exactEntry = GEM_ICON_MAP[normalized] ?? GEM_ICON_MAP[base] ?? null;
  const mappedEntry = mappedKey ? GEM_ICON_MAP[mappedKey] ?? null : null;

  if (exactEntry && !mappedKey) {
    const slug = toTitleCase(normalized).replace(/\s+/g, '_');
    return {
      canonicalName: cleaned,
      isVerifiedPoE2: true,
      poe2dbUrl: `https://poe2db.tw/us/${encodeURIComponent(slug)}`,
      entry: exactEntry,
    };
  }

  if (mappedKey) {
    const canonicalName = toTitleCase(mappedKey);
    const slug = canonicalName.replace(/\s+/g, '_');
    return {
      canonicalName,
      originalName: cleaned,
      isVerifiedPoE2: Boolean(mappedEntry),
      poe2dbUrl: `https://poe2db.tw/us/${encodeURIComponent(slug)}`,
      entry: mappedEntry,
    };
  }

  const slug = toTitleCase(normalized).replace(/\s+/g, '_');
  return {
    canonicalName: cleaned,
    isVerifiedPoE2: false,
    poe2dbUrl: `https://poe2db.tw/us/${encodeURIComponent(slug)}`,
    entry: null,
  };
}

function normalizeGemName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function stripTierSuffix(normalized: string): string {
  return normalized.replace(/\s+(?:i|ii|iii|iv|v|vi)$/i, '').trim();
}

export function resolveGemIcon(
  name: string,
  explicitUrl?: string,
): GemIconEntry | null {
  const trimmedUrl = explicitUrl?.trim();
  if (trimmedUrl) {
    const base = lookupGemEntry(name);
    return {
      url: trimmedUrl,
      color: base?.color ?? 'white',
      kind: base?.kind ?? 'skill',
    };
  }

  return lookupGemEntry(name);
}

function lookupGemEntry(name: string): GemIconEntry | null {
  const normalized = normalizeGemName(name);
  if (!normalized) {
    return null;
  }

  const candidates = new Set<string>([normalized]);
  const base = stripTierSuffix(normalized);
  if (base) {
    candidates.add(base);
  }

  const alias = GEM_ALIASES[normalized] ?? GEM_ALIASES[base];
  if (alias) {
    candidates.add(alias);
  }

  for (const key of candidates) {
    const entry = GEM_ICON_MAP[key];
    if (entry) {
      return entry;
    }
  }

  return null;
}
