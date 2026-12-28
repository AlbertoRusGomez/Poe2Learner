import type { EquipmentSlot, EquippedItem } from '@/types';
import { FALLBACK_POE2_LEAGUES } from '@/types/priceOverlay';
import type { AppliedEquipmentDiff } from '@/core/optimizer/buildPatcher';

export interface TradeFilterEntry {
  id: string;
  label: string;
  min?: number;
}

export type TradeStatusOption = 'securable' | 'available' | 'any';

export interface TradeLinkResult {
  url: string;
  league: string;
  status: TradeStatusOption;
  filterLabels: string[];
  queryPayload: Record<string, unknown>;
}

const SLOT_TO_TRADE_CATEGORY: Record<EquipmentSlot, string> = {
  helm: 'armour.helmet',
  body: 'armour.chest',
  gloves: 'armour.gloves',
  boots: 'armour.boots',
  belt: 'accessory.belt',
  amulet: 'accessory.amulet',
  ring1: 'accessory.ring',
  ring2: 'accessory.ring',
  weapon1: 'weapon',
  weapon2: 'weapon',
};

const SLOT_TRADE_LABEL: Record<EquipmentSlot, string> = {
  helm: 'Helmet',
  body: 'Body Armour',
  gloves: 'Gloves',
  boots: 'Boots',
  belt: 'Belt',
  amulet: 'Amulet',
  ring1: 'Ring',
  ring2: 'Ring',
  weapon1: 'Weapon',
  weapon2: 'Offhand/Weapon',
};

/**
 * Verified official Path of Exile 2 Trade2 explicit stat hashes.
 */
const VERIFIED_STAT_MATCHERS: Array<{
  id: string;
  label: string;
  patterns: RegExp[];
  statKeys: string[];
}> = [
  {
    id: 'explicit.stat_2250533757',
    label: 'Movement Speed',
    patterns: [/(\d+)\s*%\s*(?:increased\s+)?(?:movement\s+speed|ms\b|velocidad\s+de\s+movimiento)/i],
    statKeys: ['movement_speed_pct'],
  },
  {
    id: 'explicit.stat_2923486259',
    label: 'Chaos Res',
    patterns: [/\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+)?(?:chaos|caos)\s*(?:resistance|resistencia|res\b)/i],
    statKeys: ['chaos_resistance'],
  },
  {
    id: 'explicit.stat_3372524247',
    label: 'Fire Res',
    patterns: [/\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+)?(?:fire|fuego)\s*(?:resistance|resistencia|res\b)/i],
    statKeys: ['fire_resistance'],
  },
  {
    id: 'explicit.stat_4220027924',
    label: 'Cold Res',
    patterns: [/\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+|a\s+)?(?:cold|fr[íi]o)\s*(?:resistance|resistencia|res\b)/i],
    statKeys: ['cold_resistance'],
  },
  {
    id: 'explicit.stat_1671376347',
    label: 'Lightning Res',
    patterns: [/\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+)?(?:lightning|electricidad|rayo)\s*(?:resistance|resistencia|res\b)/i],
    statKeys: ['lightning_resistance'],
  },
  {
    id: 'explicit.stat_2901986750',
    label: 'All Elemental Res',
    patterns: [/\+?(\d+)\s*%?\s*(?:to\s+)?all\s+elemental\s+resistances?/i],
    statKeys: ['all_elemental_resistances', 'elemental_resistance'],
  },
  {
    id: 'explicit.stat_3299347043',
    label: 'Max Life',
    patterns: [/\+?(\d+)\s+(?:to\s+)?maximum\s+life/i],
    statKeys: ['flat_life'],
  },
  {
    id: 'explicit.stat_1050105434',
    label: 'Max Mana',
    patterns: [/\+?(\d+)\s+(?:to\s+)?maximum\s+mana/i],
    statKeys: ['flat_mana'],
  },
  {
    id: 'explicit.stat_3489782002',
    label: 'Max Energy Shield',
    patterns: [/\+?(\d+)\s+(?:to\s+)?maximum\s+energy\s+shield/i],
    statKeys: ['local_flat_es', 'flat_es'],
  },
  {
    id: 'explicit.stat_4080418644',
    label: 'Strength',
    patterns: [/\+?(\d+)\s+(?:to\s+)?strength\b/i],
    statKeys: ['strength'],
  },
  {
    id: 'explicit.stat_3261801346',
    label: 'Dexterity',
    patterns: [/\+?(\d+)\s+(?:to\s+)?dexterity\b/i],
    statKeys: ['dexterity'],
  },
  {
    id: 'explicit.stat_328541901',
    label: 'Intelligence',
    patterns: [/\+?(\d+)\s+(?:to\s+)?intelligence\b/i],
    statKeys: ['intelligence'],
  },
];

function extractFiltersFromText(text: string): TradeFilterEntry[] {
  const found: TradeFilterEntry[] = [];
  for (const matcher of VERIFIED_STAT_MATCHERS) {
    for (const pattern of matcher.patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const val = Number(match[1]);
        if (Number.isFinite(val) && val > 0) {
          found.push({ id: matcher.id, label: matcher.label, min: val });
          break;
        }
      }
    }
  }
  return found;
}

function mergeFilter(map: Map<string, TradeFilterEntry>, entry: TradeFilterEntry): void {
  const existing = map.get(entry.id);
  if (!existing) {
    map.set(entry.id, entry);
    return;
  }
  // Prefer the higher explicit target value (e.g. 35% MS from AI recommendation over old 20% MS)
  if ((entry.min ?? 0) > (existing.min ?? 0)) {
    map.set(entry.id, entry);
  }
}

/**
 * Builds a pre-filtered official Path of Exile 2 Trade2 URL for an equipment upgrade.
 * Uses only verified Trade2 query keys and explicit stat hashes.
 */
export function buildPoE2TradeUrl(params: {
  slot: EquipmentSlot;
  item: EquippedItem;
  diff?: AppliedEquipmentDiff;
  recommendationText?: string;
  league?: string;
  status?: TradeStatusOption;
}): TradeLinkResult {
  const {
    slot,
    item,
    diff,
    recommendationText = '',
    league = FALLBACK_POE2_LEAGUES[0].id,
    status = 'securable',
  } = params;
  const filterLabels: string[] = [];

  const filters: Record<string, unknown> = {
    type_filters: {
      filters: {
        category: { option: SLOT_TO_TRADE_CATEGORY[slot] },
        rarity: { option: item.rarity === 'unique' ? 'unique' : 'rare' },
      },
    },
  };

  const query: Record<string, unknown> = {
    status: { option: status },
    filters,
  };

  if (item.rarity === 'unique') {
    const cleanName = item.name.replace(/\s*\([^)]*\)\s*/g, '').trim();
    query.name = cleanName;
    filterLabels.push(cleanName, 'Unique');
  } else {
    filterLabels.push(SLOT_TRADE_LABEL[slot], 'Rare');

    // Only include base `type` when it matches the slot's actual category.
    // Never leak "Amethyst Ring" from recommendationText onto boots/body/helm/gloves!
    const isRingSlot = slot === 'ring1' || slot === 'ring2';
    const isAmuletSlot = slot === 'amulet';
    const isBeltSlot = slot === 'belt';

    if (isRingSlot) {
      if (/amethyst ring/i.test(recommendationText) || /amethyst ring/i.test(item.baseType)) {
        query.type = 'Amethyst Ring';
        filterLabels.push('Amethyst Ring');
      } else if (/sapphire ring|ruby ring|topaz ring|prismatic ring|breach ring/i.test(item.baseType)) {
        query.type = item.baseType;
        filterLabels.push(item.baseType);
      }
    } else if (isAmuletSlot && /gold amulet|azure amulet|lapis amulet/i.test(item.baseType)) {
      query.type = item.baseType;
      filterLabels.push(item.baseType);
    } else if (isBeltSlot && /heavy belt|fine belt|mail belt/i.test(item.baseType)) {
      query.type = item.baseType;
      filterLabels.push(item.baseType);
    }

    const minIlvl = Math.max(1, item.ilvl);
    filters.misc_filters = {
      filters: {
        ilvl: { min: minIlvl },
      },
    };
    filterLabels.push(`iLvl ${minIlvl}+`);

    // Gather verified stat filters from:
    // 1. Item's current prefixes/suffixes (excluding mods explicitly removed by the diff)
    // 2. Added mods from structured AI diff
    // 3. Explicit target stats mentioned in recommendationText (e.g. "35% MS", "+31% Chaos Res")
    const statMap = new Map<string, TradeFilterEntry>();
    const removedNeedles = [
      ...(diff?.removedPrefixes ?? []),
      ...(diff?.removedSuffixes ?? []),
    ].map((s) => s.toLowerCase());

    const keptMods = [...item.prefixes, ...item.suffixes].filter((mod) => {
      const modLower = mod.text.toLowerCase();
      return !removedNeedles.some(
        (needle) => needle && (modLower.includes(needle) || needle.includes(modLower))
      );
    });

    for (const mod of keptMods) {
      const statKeyLower = mod.statKey.toLowerCase();
      const matcher = VERIFIED_STAT_MATCHERS.find((m) =>
        m.statKeys.includes(statKeyLower)
      );
      if (matcher && mod.value > 0) {
        mergeFilter(statMap, {
          id: matcher.id,
          label: matcher.label,
          // Use slightly forgiving minimum (85% rounded down) so real market results appear
          min: Math.max(1, Math.floor(mod.value * 0.85)),
        });
      }
    }

    for (const text of [...(diff?.addedPrefixes ?? []), ...(diff?.addedSuffixes ?? [])]) {
      for (const entry of extractFiltersFromText(text)) {
        mergeFilter(statMap, entry);
      }
    }

    if (recommendationText) {
      for (const entry of extractFiltersFromText(recommendationText)) {
        mergeFilter(statMap, entry);
      }
    }

    const statFilters = Array.from(statMap.values()).slice(0, 5);
    if (statFilters.length > 0) {
      query.stats = [
        {
          type: 'and',
          filters: statFilters.map((f) => ({
            id: f.id,
            value: f.min !== undefined ? { min: f.min } : {},
            disabled: false,
          })),
        },
      ];
      for (const f of statFilters) {
        filterLabels.push(f.min !== undefined ? `${f.label} ≥${f.min}` : f.label);
      }
    }
  }

  const queryPayload = {
    query,
    sort: { price: 'asc' },
  };

  const url = `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(
    league
  )}?q=${encodeURIComponent(JSON.stringify(queryPayload))}`;

  return {
    url,
    league,
    status,
    filterLabels,
    queryPayload,
  };
}
