import type { EquipmentSlot } from '@/types';

export type MarketBudgetTier = 'low' | 'medium' | 'high';

export interface ProfitCraftOpportunity {
  id: string;
  title: string;
  tier: MarketBudgetTier;
  slot: EquipmentSlot;
  baseType: string;
  minIlvl: number;
  demandLabel: 'Muy alta' | 'Alta' | 'Media';
  riskLabel: 'Bajo' | 'Medio' | 'Alto';
  estimatedCostEx: number;
  estimatedSaleEx: number;
  targetModTexts: string[];
  currenciesHint: string[];
  strategyNote: string;
  tradeQuery: Record<string, unknown>;
}

export interface MarketFlipOpportunity {
  id: string;
  name: string;
  category: 'Base iLvl 82' | 'Rune / Soul Core' | 'Unique meta';
  tier: MarketBudgetTier;
  slot?: EquipmentSlot;
  demandLabel: 'Muy alta' | 'Alta' | 'Media';
  typicalBuyEx: number;
  typicalSellEx: number;
  tip: string;
  tradeQuery: Record<string, unknown>;
}

const makeTradeStatus = (status = 'securable') => ({ option: status });

export const PROFIT_CRAFT_OPPORTUNITIES: ProfitCraftOpportunity[] = [
  // LOW BUDGET
  {
    id: 'craft-boots-ms-low',
    title: 'Botas 30% MS + Vida + Resistencia',
    tier: 'low',
    slot: 'boots',
    baseType: 'Quickslip Shoes',
    minIlvl: 78,
    demandLabel: 'Muy alta',
    riskLabel: 'Bajo',
    estimatedCostEx: 12,
    estimatedSaleEx: 45,
    targetModTexts: [
      '30% increased Movement Speed',
      '+85 to maximum Life',
      '+30% to Fire Resistance',
    ],
    currenciesHint: ['Orb of Transmutation', 'Orb of Augmentation', 'Regal Orb', 'Exalted Orb'],
    strategyNote:
      'Empieza con botas mágicas 30% MS (o usa Augmentation), sube con Regal y cierra con Exalted. Siempre se venden rápido en mapping.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Quickslip Shoes',
      filters: {
        misc_filters: { filters: { ilvl: { min: 78 } } },
      },
    },
  },
  {
    id: 'craft-ring-chaos-low',
    title: 'Amethyst Ring · Vida + Resistencias',
    tier: 'low',
    slot: 'ring1',
    baseType: 'Amethyst Ring',
    minIlvl: 75,
    demandLabel: 'Muy alta',
    riskLabel: 'Bajo',
    estimatedCostEx: 8,
    estimatedSaleEx: 35,
    targetModTexts: [
      '+70 to maximum Life',
      '+30% to Cold Resistance',
      '+25% to Chaos Resistance',
    ],
    currenciesHint: ['Orb of Transmutation', 'Regal Orb', 'Exalted Orb', 'Catalysts'],
    strategyNote:
      'Los anillos con Chaos Res doble (implícito + sufijo) son el arreglo más pedido para cerrar el cap de 75%.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Amethyst Ring',
      filters: {
        misc_filters: { filters: { ilvl: { min: 75 } } },
      },
    },
  },
  {
    id: 'craft-helm-es-low',
    title: 'Kamasan Tiara · ES alto + Resistencia',
    tier: 'low',
    slot: 'helm',
    baseType: 'Kamasan Tiara',
    minIlvl: 78,
    demandLabel: 'Alta',
    riskLabel: 'Bajo',
    estimatedCostEx: 15,
    estimatedSaleEx: 55,
    targetModTexts: [
      '80% increased Energy Shield',
      '+85 to maximum Life',
      '+28% to Lightning Resistance',
    ],
    currenciesHint: ["Armourer's Scrap", 'Regal Orb', 'Exalted Orb'],
    strategyNote:
      'Sube calidad antes de cerrar; las tiaras ES/EV-ES con vida + resistencia se venden muy bien para builds híbridas.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Kamasan Tiara',
      filters: {
        misc_filters: { filters: { ilvl: { min: 78 } } },
      },
    },
  },

  // MEDIUM BUDGET
  {
    id: 'craft-boots-ms35-mid',
    title: 'Botas 35% MS + Doble Res + Vida',
    tier: 'medium',
    slot: 'boots',
    baseType: 'Daggerfoot Shoes',
    minIlvl: 82,
    demandLabel: 'Muy alta',
    riskLabel: 'Medio',
    estimatedCostEx: 70,
    estimatedSaleEx: 210,
    targetModTexts: [
      '35% increased Movement Speed',
      '+95 to maximum Life',
      '+35% to Fire Resistance',
      '+35% to Cold Resistance',
    ],
    currenciesHint: ['Greater Essence', 'Omen of Dextral Coronation', 'Exalted Orb', 'Orb of Annulment'],
    strategyNote:
      'Necesitas iLvl 82 obligatorio para 35% MS. Si falla el sufijo en el cierre, usa Annulment con Omen antes de reiniciar la base.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Daggerfoot Shoes',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 } } },
      },
    },
  },
  {
    id: 'craft-body-eves-mid',
    title: 'Sleek Jacket · EV/ES alto + Resistencias',
    tier: 'medium',
    slot: 'body',
    baseType: 'Sleek Jacket',
    minIlvl: 81,
    demandLabel: 'Alta',
    riskLabel: 'Medio',
    estimatedCostEx: 85,
    estimatedSaleEx: 240,
    targetModTexts: [
      '100% increased Evasion and Energy Shield',
      '+110 to maximum Life',
      '+35% to Chaos Resistance',
    ],
    currenciesHint: ["Armourer's Scrap", "Artificer's Orb", 'Greater Essence', 'Exalted Orb'],
    strategyNote:
      'Aplica 2 sockets de runas + Iron Runes si vas a listar como producto terminado; sube mucho el filtro de compradores.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Sleek Jacket',
      filters: {
        misc_filters: { filters: { ilvl: { min: 81 } } },
      },
    },
  },
  {
    id: 'craft-amulet-skills-mid',
    title: 'Gold Amulet · +Skills + Spirit / Crit',
    tier: 'medium',
    slot: 'amulet',
    baseType: 'Gold Amulet',
    minIlvl: 80,
    demandLabel: 'Muy alta',
    riskLabel: 'Medio',
    estimatedCostEx: 95,
    estimatedSaleEx: 280,
    targetModTexts: [
      '+2 to Level of all Melee Skills',
      '+35 to Spirit',
      '+30% to Critical Damage Bonus',
    ],
    currenciesHint: ['Greater Essence', 'Exalted Orb', 'Catalysts', 'Chaos Orb'],
    strategyNote:
      'Los amuletos con Spirit + niveles de habilidad mantienen altísima demanda durante toda la liga.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Gold Amulet',
      filters: {
        misc_filters: { filters: { ilvl: { min: 80 } } },
      },
    },
  },

  // HIGH BUDGET
  {
    id: 'craft-ring-minmax-high',
    title: 'Prismatic Ring · Flat DMG + Life + Chaos Res T1',
    tier: 'high',
    slot: 'ring1',
    baseType: 'Prismatic Ring',
    minIlvl: 82,
    demandLabel: 'Muy alta',
    riskLabel: 'Alto',
    estimatedCostEx: 320,
    estimatedSaleEx: 850,
    targetModTexts: [
      'Adds 20 to 35 Physical Damage to Attacks',
      '+90 to maximum Life',
      '+35% to Chaos Resistance',
      '+14% to all Elemental Resistances',
    ],
    currenciesHint: ['Greater Essence', 'Omen', 'Orb of Annulment', 'Divine Orb', 'Catalysts'],
    strategyNote:
      'Craft de alto margen para endgame: exige base iLvl 82 limpia y disciplina al usar Annulment/Omen si falla un sufijo.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Prismatic Ring',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 } } },
      },
    },
  },
  {
    id: 'craft-weapon-high',
    title: 'Exquisite Blade · Phys/Crit Endgame',
    tier: 'high',
    slot: 'weapon1',
    baseType: 'Exquisite Blade',
    minIlvl: 82,
    demandLabel: 'Alta',
    riskLabel: 'Alto',
    estimatedCostEx: 480,
    estimatedSaleEx: 1300,
    targetModTexts: [
      '140% increased Physical Damage',
      '+30% to Critical Damage Bonus',
      '22% increased Attack Speed',
    ],
    currenciesHint: ["Blacksmith's Whetstone", 'Greater Essence', 'Omen', 'Orb of Annulment', 'Divine Orb'],
    strategyNote:
      'Los rollos T1 combinados de daño físico + attack speed + crit se revenden en múltiples Divine Orbs.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Exquisite Blade',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 } } },
      },
    },
  },
];

export const MARKET_FLIP_OPPORTUNITIES: MarketFlipOpportunity[] = [
  {
    id: 'flip-base-quickslip-82',
    name: 'Quickslip Shoes (iLvl 82)',
    category: 'Base iLvl 82',
    tier: 'low',
    slot: 'boots',
    demandLabel: 'Muy alta',
    typicalBuyEx: 3,
    typicalSellEx: 15,
    tip: 'Compra bases limpias sin corromper por 1–4 Ex y véndelas en lote a crafters de 35% MS.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Quickslip Shoes',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 }, corrupted: { option: 'false' } } },
      },
    },
  },
  {
    id: 'flip-base-kamasan-82',
    name: 'Kamasan Tiara (iLvl 82)',
    category: 'Base iLvl 82',
    tier: 'low',
    slot: 'helm',
    demandLabel: 'Alta',
    typicalBuyEx: 4,
    typicalSellEx: 18,
    tip: 'Base top para ES puro; los jugadores endgame la pagan muy bien cuando está blanca/mágica.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Kamasan Tiara',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 }, corrupted: { option: 'false' } } },
      },
    },
  },
  {
    id: 'flip-core-citaqualotl',
    name: 'Soul Core of Citaqualotl',
    category: 'Rune / Soul Core',
    tier: 'medium',
    demandLabel: 'Muy alta',
    typicalBuyEx: 35,
    typicalSellEx: 60,
    tip: 'Altísima rotación en armas elementales y pecheras; ideal para comprar picos bajos y revender en hora punta.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Soul Core of Citaqualotl',
    },
  },
  {
    id: 'flip-rune-saqawal',
    name: "Saqawal's Rune of the Sky",
    category: 'Rune / Soul Core',
    tier: 'medium',
    demandLabel: 'Alta',
    typicalBuyEx: 60,
    typicalSellEx: 95,
    tip: 'Una de las runas de arma más demandadas para builds de daño elemental/cargas.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: "Saqawal's Rune of the Sky",
    },
  },
  {
    id: 'flip-unique-pandemonius',
    name: 'The Pandemonius',
    category: 'Unique meta',
    tier: 'high',
    slot: 'amulet',
    demandLabel: 'Muy alta',
    typicalBuyEx: 240,
    typicalSellEx: 380,
    tip: 'Busca rollos altos de Cold Resistance (85%+) listados al precio mínimo del floor.',
    tradeQuery: {
      status: makeTradeStatus(),
      name: 'The Pandemonius',
      type: 'Lapis Amulet',
    },
  },
  {
    id: 'flip-unique-cowards-legacy',
    name: "Coward's Legacy",
    category: 'Unique meta',
    tier: 'high',
    slot: 'belt',
    demandLabel: 'Alta',
    typicalBuyEx: 180,
    typicalSellEx: 310,
    tip: 'Prioriza unidades con 3 Charm Slots y buen roll de Dexterity (+26+).',
    tradeQuery: {
      status: makeTradeStatus(),
      name: "Coward's Legacy",
      type: 'Mail Belt',
    },
  },
];

export function buildDirectTrade2Url(
  league: string,
  query: Record<string, unknown>,
  status: 'securable' | 'available' | 'any' = 'securable'
): string {
  const payload = {
    query: {
      ...query,
      status: { option: status },
    },
    sort: { price: 'asc' },
  };
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(
    league
  )}?q=${encodeURIComponent(JSON.stringify(payload))}`;
}
