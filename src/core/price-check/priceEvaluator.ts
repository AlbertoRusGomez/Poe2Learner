import type {
  OverlayTradeStatus,
  ParsedPoE2Item,
  PriceCheckResult,
  PriceListingSample,
  PriceVerdict,
} from '../../types/priceOverlay';

/**
 * Reference exchange ratios to normalize PoE2 currencies into Exalted Orb equivalents
 * for NPC vs Market threshold comparison.
 */
export const CURRENCY_TO_EXALTED: Record<string, number> = {
  mirror: 12000,
  divine: 65,
  'perfect-exalted': 15,
  exalted: 1,
  'exalted-orb': 1,
  chaos: 2.2,
  annul: 12,
  chance: 0.8,
  regal: 0.15,
  alchemy: 0.25,
  alch: 0.25,
  vaal: 0.6,
  aug: 0.02,
  transmute: 0.02,
};

export function normalizePriceToExalted(amount: number, currency: string): number {
  const key = currency.trim().toLowerCase();
  const rate = CURRENCY_TO_EXALTED[key] ?? 0.5;
  return Math.round(amount * rate * 100) / 100;
}

export function formatCurrencyLabel(currency: string): string {
  const map: Record<string, string> = {
    divine: 'Divino',
    'divine-orb': 'Divino',
    exalted: 'Exaltado',
    'exalted-orb': 'Exaltado',
    'greater-exalted': 'Exaltado sup.',
    'perfect-exalted': 'Exaltado perf.',
    chaos: 'Caos',
    'chaos-orb': 'Caos',
    chance: 'Orbe de suerte',
    'orb-of-chance': 'Orbe de suerte',
    regal: 'Regio',
    'regal-orb': 'Regio',
    alch: 'Alquimia',
    alchemy: 'Alquimia',
    vaal: 'Vaal',
    annul: 'Anulación',
    aug: 'Aumento',
    transmute: 'Transmutación',
    mirror: 'Espejo',
  };
  return map[currency.toLowerCase()] ?? currency;
}

const CURRENCY_ICON_MAP: Record<string, string> = {
  chance: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeToUnique.webp',
  'orb-of-chance': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeToUnique.webp',
  exalted: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToRare.webp',
  'exalted-orb': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToRare.webp',
  'greater-exalted': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToRare.webp',
  'perfect-exalted': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToRare.webp',
  divine: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyModValues.webp',
  'divine-orb': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyModValues.webp',
  chaos: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyRerollRare.webp',
  'chaos-orb': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyRerollRare.webp',
  regal: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeMagicToRare.webp',
  'regal-orb': 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeMagicToRare.webp',
  alch: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeToRare.webp',
  alchemy: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeToRare.webp',
  vaal: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyVaal.webp',
  annul: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/AnnullOrb.webp',
  mirror: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyDuplicate.webp',
  aug: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToMagic.webp',
  transmute: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeToMagic.webp',
};

export function getCurrencyIconUrl(currency: string): string | null {
  return CURRENCY_ICON_MAP[currency.trim().toLowerCase()] ?? null;
}

export interface BuiltTradeSearch {
  payload: Record<string, unknown>;
  url: string;
  apiHost: string;
  filterLabels: string[];
}

/**
 * Builds an official PoE2 Trade2 search payload and clickable browser URL for a parsed item.
 * Uses English host (`www.pathofexile.com`) with language-independent `stat_*` hashes and
 * mapped English base type when available so both EN and ES game clients work reliably.
 */
export function buildTrade2SearchForParsedItem(
  item: ParsedPoE2Item,
  league: string,
  status: OverlayTradeStatus,
  preferSpanishHost = false
): BuiltTradeSearch {
  const filterLabels: string[] = [];
  const filters: Record<string, unknown> = {};
  const useEsHost = preferSpanishHost && item.locale === 'es';
  const apiHost = useEsHost ? 'es.pathofexile.com' : 'www.pathofexile.com';

  if (item.tradeCategory || item.rarity === 'unique' || item.rarity === 'rare') {
    const typeFilters: Record<string, unknown> = {};
    if (item.tradeCategory) {
      typeFilters.category = { option: item.tradeCategory };
    }
    if (item.rarity === 'unique' || item.rarity === 'rare' || item.rarity === 'magic' || item.rarity === 'normal') {
      typeFilters.rarity = { option: item.rarity };
    }
    if (Object.keys(typeFilters).length > 0) {
      filters.type_filters = { filters: typeFilters };
    }
  }

  const query: Record<string, unknown> = {
    status: { option: status },
    filters,
  };

  const resolvedBase = useEsHost ? item.baseType : item.baseTypeEn;

  if (item.rarity === 'unique') {
    if (useEsHost || item.locale !== 'es') {
      query.name = item.name;
    } else if (resolvedBase) {
      query.type = resolvedBase;
    }
    filterLabels.push(item.name, 'Unique');
  } else if (item.rarity === 'currency' || item.rarity === 'gem') {
    if (resolvedBase) {
      query.type = resolvedBase;
    }
    filterLabels.push(item.baseType);
  } else {
    filterLabels.push(item.itemClass, item.rarity.toUpperCase());
    if (item.ilvl >= 75) {
      filters.misc_filters = {
        filters: {
          ilvl: { min: Math.min(82, item.ilvl) },
        },
      };
      filterLabels.push(`iLvl ${Math.min(82, item.ilvl)}+`);
    }

    const statFilters = item.mods
      .filter((m) => m.statId && (m.value ?? 0) > 0)
      .slice(0, 4)
      .map((m) => ({
        id: m.statId!,
        value: { min: Math.max(1, Math.floor((m.value ?? 1) * 0.85)) },
        disabled: false,
      }));

    if (statFilters.length > 0) {
      query.stats = [{ type: 'and', filters: statFilters }];
      if (resolvedBase && item.locale === 'es' && !useEsHost) {
        query.type = resolvedBase;
      }
      for (const sf of statFilters) {
        const modText = item.mods.find((m) => m.statId === sf.id)?.text ?? sf.id;
        filterLabels.push(`${modText.replace(/^\+?\d+%?\s*/, '')} ≥${sf.value.min}`);
      }
    } else if (resolvedBase) {
      query.type = resolvedBase;
      filterLabels.push(resolvedBase);
    }
  }

  const payload = {
    query,
    sort: { price: 'asc' },
  };

  const url = `https://${apiHost}/trade2/search/poe2/${encodeURIComponent(
    league
  )}?q=${encodeURIComponent(JSON.stringify(payload))}`;

  return { payload, url, apiHost, filterLabels };
}

export function classifyPriceVerdict(params: {
  item: ParsedPoE2Item;
  totalListings: number;
  minExalted?: number;
  medianExalted?: number;
  minMarketValueExalted: number;
}): { verdict: PriceVerdict; reason: string } {
  const { item, totalListings, minExalted, medianExalted, minMarketValueExalted } = params;

  if (totalListings === 0 || minExalted === undefined) {
    if (item.rarity === 'unique' || (item.rarity === 'rare' && item.ilvl >= 81)) {
      return {
        verdict: 'high_value',
        reason: 'Sin listados exactos: puede ser raro/escaso o con rolls altos. Revísalo manualmente en Trade2.',
      };
    }
    return {
      verdict: 'npc',
      reason: 'Sin demanda clara en mercado con estos filtros: candidato a vender/desencantar en NPC.',
    };
  }

  const ref = medianExalted ?? minExalted;
  if (minExalted >= 40) {
    return {
      verdict: 'high_value',
      reason: `Alto valor estimado (~${minExalted} Ex eq. mín.). Revisa rolls exactos antes de poner precio.`,
    };
  }

  if (minExalted >= minMarketValueExalted) {
    return {
      verdict: 'market',
      reason: `Precio mínimo (~${minExalted} Ex eq.) supera tu umbral de ${minMarketValueExalted} Ex.`,
    };
  }

  return {
    verdict: 'npc',
    reason: `Precio mínimo (~${minExalted} Ex eq., mediana ~${ref} Ex) por debajo de tu umbral (${minMarketValueExalted} Ex).`,
  };
}

/**
 * Produces a realistic local preview verdict when running outside Electron (Vite browser mode)
 * where direct browser CORS blocks live Trade2 POST calls.
 */
export function estimateItemLocallyForPreview(
  item: ParsedPoE2Item,
  league: string,
  status: OverlayTradeStatus,
  minMarketValueExalted: number
): PriceCheckResult {
  const search = buildTrade2SearchForParsedItem(item, league, status);
  let samples: PriceListingSample[] = [];
  let totalListings = 0;

  if (item.rarity === 'unique') {
    const isMeta = /headhunter|astramentis|from nothing|agnar|ingenuity/i.test(item.name);
    if (isMeta) {
      samples = [
        { amount: 2, currency: 'divine', normalizedExalted: 130 },
        { amount: 2.5, currency: 'divine', normalizedExalted: 162.5 },
        { amount: 3, currency: 'divine', normalizedExalted: 195 },
      ];
      totalListings = 14;
    } else {
      samples = [
        { amount: 1, currency: 'exalted', normalizedExalted: 1 },
        { amount: 2, currency: 'exalted', normalizedExalted: 2 },
        { amount: 3, currency: 'exalted', normalizedExalted: 3 },
      ];
      totalListings = 42;
    }
  } else {
    const statMods = item.mods.filter((m) => m.statId);
    const hasHighMs = item.mods.some(
      (m) => m.statId === 'explicit.stat_2250533757' && (m.value ?? 0) >= 30
    );
    const hasChaosRes = item.mods.some(
      (m) => m.statId === 'explicit.stat_2923486259' && (m.value ?? 0) >= 18
    );

    if (hasHighMs && hasChaosRes) {
      samples = [
        { amount: 25, currency: 'exalted', normalizedExalted: 25 },
        { amount: 35, currency: 'exalted', normalizedExalted: 35 },
        { amount: 50, currency: 'exalted', normalizedExalted: 50 },
      ];
      totalListings = 9;
    } else if (hasHighMs || (hasChaosRes && statMods.length >= 2)) {
      samples = [
        { amount: 8, currency: 'exalted', normalizedExalted: 8 },
        { amount: 12, currency: 'exalted', normalizedExalted: 12 },
        { amount: 18, currency: 'exalted', normalizedExalted: 18 },
      ];
      totalListings = 21;
    } else if (statMods.length >= 2 && item.ilvl >= 78) {
      samples = [
        { amount: 2, currency: 'exalted', normalizedExalted: 2 },
        { amount: 3, currency: 'exalted', normalizedExalted: 3 },
      ];
      totalListings = 38;
    } else {
      samples = [
        { amount: 1, currency: 'regal', normalizedExalted: 0.15 },
        { amount: 2, currency: 'regal', normalizedExalted: 0.3 },
      ];
      totalListings = 90;
    }
  }

  const minPrice = samples[0];
  const medianPrice = samples[Math.floor(samples.length / 2)];
  const maxPrice = samples.length > 1 ? samples[samples.length - 1] : undefined;
  const { verdict, reason } = classifyPriceVerdict({
    item,
    totalListings,
    minExalted: minPrice?.normalizedExalted,
    medianExalted: medianPrice?.normalizedExalted,
    minMarketValueExalted,
  });

  return {
    fingerprint: item.fingerprint,
    item,
    league,
    status,
    verdict,
    verdictReason: `${reason} (Estimación local en modo navegador; en Electron consulta PoE2 Trade2 en vivo).`,
    totalListings,
    minPrice,
    medianPrice,
    maxPrice,
    samples,
    tradeUrl: search.url,
    source: 'estimated',
    checkedAt: new Date().toISOString(),
    appliedFilterLabels: search.filterLabels,
  };
}

export const SAMPLE_CLIPBOARD_ITEMS = [
  {
    id: 'good-boots',
    label: 'Botas Raras (Mercado)',
    text: `Item Class: Boots
Rarity: Rare
Gale Pace
Daggerfoot Shoes
--------
Evasion Rating: 145
Energy Shield: 54
--------
Item Level: 82
--------
35% increased Movement Speed
+102 to maximum Life
+36% to Fire Resistance
+24% to Chaos Resistance`,
  },
  {
    id: 'meta-unique',
    label: 'Único Alto Valor (Headhunter)',
    text: `Item Class: Belts
Rarity: Unique
Headhunter
Heavy Belt
--------
Item Level: 80
--------
+29 to Strength (implicit)
--------
+50 to maximum Life
+48 to Strength
+46 to Dexterity`,
  },
  {
    id: 'vendor-trash',
    label: 'Raro Básico (NPC)',
    text: `Item Class: Gloves
Rarity: Rare
Worn Grip
Sombre Gloves
--------
Energy Shield: 31
--------
Item Level: 62
--------
+18 to maximum Mana
+14% to Cold Resistance`,
  },
] as const;
