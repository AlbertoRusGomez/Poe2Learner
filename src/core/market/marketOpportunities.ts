import type { EquipmentSlot } from '@/types';

export type MarketBudgetTier = 'low' | 'medium' | 'high';

export type MarketFlipCategory =
  | 'Base iLvl 82'
  | 'Fractured Base'
  | 'Abyssal Bone'
  | 'Omen'
  | 'Perfect Essence'
  | 'Liquid Emotion'
  | 'Rune / Soul Core'
  | 'Unique meta';

export interface ProfitCraftOpportunity {
  id: string;
  title: string;
  tier: MarketBudgetTier;
  slot: EquipmentSlot;
  baseType: string;
  minIlvl: number;
  mechanicTag: string;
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
  category: MarketFlipCategory;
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
    mechanicTag: 'Essence + Exalt',
    demandLabel: 'Muy alta',
    riskLabel: 'Bajo',
    estimatedCostEx: 12,
    estimatedSaleEx: 45,
    targetModTexts: [
      '30% increased Movement Speed',
      '+85 to maximum Life',
      '+30% to Fire Resistance',
    ],
    currenciesHint: [
      'Orb of Transmutation',
      'Orb of Augmentation',
      'Greater Essence of Insulation',
      'Exalted Orb',
    ],
    strategyNote:
      'No existe Essence de Movement Speed: busca/tira botas mágicas con 30% MS, sube a rara con Greater Essence of Insulation (Fire Res) y cierra con Exalted Orb.',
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
    title: 'Amethyst Ring · Vida + Doble Chaos Res',
    tier: 'low',
    slot: 'ring1',
    baseType: 'Amethyst Ring',
    minIlvl: 75,
    mechanicTag: 'Essence + Exalt',
    demandLabel: 'Muy alta',
    riskLabel: 'Bajo',
    estimatedCostEx: 10,
    estimatedSaleEx: 42,
    targetModTexts: [
      '+70 to maximum Life',
      '+30% to Cold Resistance',
      '+25% to Chaos Resistance',
    ],
    currenciesHint: [
      'Orb of Transmutation',
      'Orb of Augmentation',
      'Greater Essence of Ruin',
      'Exalted Orb',
    ],
    strategyNote:
      'Asegura el sufijo de caos con Greater Essence of Ruin sobre mágica con Vida y remata con Exalted Orb. NO uses Flesh Catalyst en presupuesto bajo salvo que ya lo tengas: su precio en el Currency Exchange suele superar el coste del propio anillo.',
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
    mechanicTag: 'Essence + Runas',
    demandLabel: 'Alta',
    riskLabel: 'Bajo',
    estimatedCostEx: 15,
    estimatedSaleEx: 58,
    targetModTexts: [
      '80% increased Energy Shield',
      '+85 to maximum Life',
      '+28% to Lightning Resistance',
    ],
    currenciesHint: [
      "Armourer's Scrap",
      'Greater Essence of Enhancement',
      'Exalted Orb',
      'Iron Rune',
    ],
    strategyNote:
      'Sube calidad al 20%, asegura % Defences con Greater Essence of Enhancement y engarza Iron Rune si la listas como pieza terminada.',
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
    title: 'Botas 35% MS + Doble Res + Mod Abyss',
    tier: 'medium',
    slot: 'boots',
    baseType: 'Daggerfoot Shoes',
    minIlvl: 82,
    mechanicTag: 'Abyss Desecration',
    demandLabel: 'Muy alta',
    riskLabel: 'Medio',
    estimatedCostEx: 80,
    estimatedSaleEx: 245,
    targetModTexts: [
      '35% increased Movement Speed',
      '+95 to maximum Life',
      '+35% to Fire Resistance',
      '+35% to Cold Resistance',
    ],
    currenciesHint: [
      'Greater Essence of Thawing',
      'Omen of Dextral Coronation',
      'Preserved Rib',
      'Omen of Light',
    ],
    strategyNote:
      'Requiere iLvl 82 obligatorio para 35% MS. Completa resistencias y remata con Preserved Rib en el Well of Souls; si sale un mod Profanado malo, límpialo sin riesgo con Omen of Light + Orb of Annulment.',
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
    title: 'Sleek Jacket · EV/ES + Chaos Res + Abyss',
    tier: 'medium',
    slot: 'body',
    baseType: 'Sleek Jacket',
    minIlvl: 81,
    mechanicTag: 'Essence + Preserved Rib',
    demandLabel: 'Alta',
    riskLabel: 'Medio',
    estimatedCostEx: 95,
    estimatedSaleEx: 270,
    targetModTexts: [
      '100% increased Evasion and Energy Shield',
      '+110 to maximum Life',
      '+35% to Chaos Resistance',
    ],
    currenciesHint: [
      "Armourer's Scrap",
      "Artificer's Orb",
      'Greater Essence of Ruin',
      'Preserved Rib',
      'Iron Rune',
    ],
    strategyNote:
      'Asegura Chaos Res con Greater Essence of Ruin, remata un mod exclusivo con Preserved Rib y entrega con 2 sockets + Iron Rune.',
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
    title: 'Gold Amulet · +Skills + Anoint + Abyss',
    tier: 'medium',
    slot: 'amulet',
    baseType: 'Gold Amulet',
    minIlvl: 80,
    mechanicTag: 'Desecrate + Anoint',
    demandLabel: 'Muy alta',
    riskLabel: 'Medio',
    estimatedCostEx: 110,
    estimatedSaleEx: 320,
    targetModTexts: [
      '+2 to Level of all Melee Skills',
      '+35 to Spirit',
      '+30% to Critical Damage Bonus',
    ],
    currenciesHint: [
      'Greater Essence of the Mind',
      'Preserved Collarbone',
      'Adaptive Catalyst',
      'Diluted Liquid Ire',
      'Diluted Liquid Guilt',
      'Diluted Liquid Greed',
    ],
    strategyNote:
      'Añade un mod exclusivo de joyería con Preserved Collarbone e instila una Notable meta con Liquid Emotions antes de listar: el comprador ahorra pasos y paga sobreprecio.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Gold Amulet',
      filters: {
        misc_filters: { filters: { ilvl: { min: 80 } } },
      },
    },
  },
  {
    id: 'craft-ring-abyss-mid',
    title: 'Breach / Prismatic Ring · Catalysed + Abyss',
    tier: 'medium',
    slot: 'ring1',
    baseType: 'Prismatic Ring',
    minIlvl: 81,
    mechanicTag: 'Preserved Collarbone',
    demandLabel: 'Muy alta',
    riskLabel: 'Medio',
    estimatedCostEx: 90,
    estimatedSaleEx: 260,
    targetModTexts: [
      '+80 to maximum Life',
      '+30% to Chaos Resistance',
      '+32% to Fire Resistance',
    ],
    currenciesHint: [
      'Greater Essence of Ruin',
      'Preserved Collarbone',
      'Omen of Light',
      'Flesh Catalyst',
    ],
    strategyNote:
      'Los anillos con 1 mod Profanado útil (Well of Souls) + Chaos Res se venden muy rápido para builds de endgame sin llegar a presupuesto Divine.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Prismatic Ring',
      filters: {
        misc_filters: { filters: { ilvl: { min: 81 } } },
      },
    },
  },

  // HIGH BUDGET
  {
    id: 'craft-ring-minmax-high',
    title: 'Prismatic Ring · Fractured + Catalysing Exalt + Abyss',
    tier: 'high',
    slot: 'ring1',
    baseType: 'Prismatic Ring',
    minIlvl: 82,
    mechanicTag: 'Fracture + Homogenise',
    demandLabel: 'Muy alta',
    riskLabel: 'Alto',
    estimatedCostEx: 360,
    estimatedSaleEx: 980,
    targetModTexts: [
      'Adds 20 to 35 Physical Damage to Attacks',
      '+90 to maximum Life',
      '+35% to Chaos Resistance',
      '+14% to all Elemental Resistances',
    ],
    currenciesHint: [
      'Fracturing Orb',
      'Greater Essence of Ruin',
      'Omen of Catalysing Exaltation',
      'Ancient Collarbone',
      'Omen of Sanctification',
      'Reaver Catalyst',
    ],
    strategyNote:
      'Parte de un mod T1 bloqueado con Fracturing Orb, usa Reaver Catalyst + Omen of Catalysing Exaltation para dirigir daño de ataque, remata con Ancient Collarbone y sella con Omen of Sanctification + Divine Orb.',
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
    title: 'Imperial Sword · Perfect Essence + Ancient Jawbone',
    tier: 'high',
    slot: 'weapon1',
    baseType: 'Imperial Sword',
    minIlvl: 82,
    mechanicTag: 'Perfect + Abyssal',
    demandLabel: 'Alta',
    riskLabel: 'Alto',
    estimatedCostEx: 520,
    estimatedSaleEx: 1450,
    targetModTexts: [
      '140% increased Physical Damage',
      '+2 to Level of all Attack Skills',
      '22% increased Attack Speed',
    ],
    currenciesHint: [
      "Blacksmith's Whetstone",
      'Fracturing Orb',
      'Perfect Essence of Battle',
      'Omen of Homogenising Exaltation',
      'Ancient Jawbone',
      'Omen of Abyssal Echoes',
      'Soul Core of Citaqualotl',
    ],
    strategyNote:
      'Fractura % Phys T1, aplica Perfect Essence of Battle (+2 Attack Skills en 1H), fuerza tags físicos/ataque con Omen of Homogenising Exaltation y remata con Ancient Jawbone + Omen of Abyssal Echoes.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Imperial Sword',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 } } },
      },
    },
  },
  {
    id: 'craft-body-recomb-high',
    title: 'Sleek Jacket · Recombinator + Perfect Essence of the Body',
    tier: 'high',
    slot: 'body',
    baseType: 'Sleek Jacket',
    minIlvl: 82,
    mechanicTag: 'Recombinator + Perfect',
    demandLabel: 'Alta',
    riskLabel: 'Alto',
    estimatedCostEx: 410,
    estimatedSaleEx: 1120,
    targetModTexts: [
      '8–10% increased maximum Life',
      '100% increased Evasion and Energy Shield',
      '+35% to Chaos Resistance',
    ],
    currenciesHint: [
      'Recombinator',
      'Perfect Essence of the Body',
      'Omen of Sinistral Erasure',
      'Ancient Rib',
      'Omen of Light',
    ],
    strategyNote:
      'Fusiona en el Recombinator dos pecheras con 1–2 mods T1 limpios cada una, aplica Perfect Essence of the Body (Vida % signature) y cierra con Ancient Rib + Omen of Light como red de seguridad.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Sleek Jacket',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 } } },
      },
    },
  },
  {
    id: 'craft-amulet-sanctified-high',
    title: 'Gold Amulet · Infinite + Anointed + Sanctified',
    tier: 'high',
    slot: 'amulet',
    baseType: 'Gold Amulet',
    minIlvl: 82,
    mechanicTag: 'Anoint + Sanctified',
    demandLabel: 'Muy alta',
    riskLabel: 'Alto',
    estimatedCostEx: 450,
    estimatedSaleEx: 1280,
    targetModTexts: [
      '7–10% increased Strength, Dexterity or Intelligence',
      '+2 to Level of all Melee Skills',
      '+35 to Spirit',
    ],
    currenciesHint: [
      'Perfect Essence of the Infinite',
      'Omen of Catalysing Exaltation',
      'Adaptive Catalyst',
      'Concentrated Liquid Isolation',
      'Omen of Sanctification',
      'Divine Orb',
    ],
    strategyNote:
      'Instila SIEMPRE las 3 Liquid Emotions antes de usar Omen of Sanctification + Divine Orb (0.78×–1.22×). Un roll alto sobre +Skills y % Attributes vale múltiples Divines.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Gold Amulet',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 } } },
      },
    },
  },
];

export const MARKET_FLIP_OPPORTUNITIES: MarketFlipOpportunity[] = [
  // LOW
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
    tip: 'Base top para ES puro; muy buscada blanca o mágica para Recombinator.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Kamasan Tiara',
      filters: {
        misc_filters: { filters: { ilvl: { min: 82 }, corrupted: { option: 'false' } } },
      },
    },
  },
  {
    id: 'flip-bone-preserved-rib',
    name: 'Preserved Rib',
    category: 'Abyssal Bone',
    tier: 'low',
    demandLabel: 'Muy alta',
    typicalBuyEx: 6,
    typicalSellEx: 14,
    tip: 'El hueso de armadura más consumido en el Well of Souls; gran rotación comprando sueltos y vendiendo en lotes.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Preserved Rib',
    },
  },
  {
    id: 'flip-bone-preserved-collarbone',
    name: 'Preserved Collarbone',
    category: 'Abyssal Bone',
    tier: 'low',
    demandLabel: 'Alta',
    typicalBuyEx: 8,
    typicalSellEx: 19,
    tip: 'Alta demanda en anillos y amuletos de presupuesto medio antes del salto a Ancient Collarbone.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Preserved Collarbone',
    },
  },

  // MEDIUM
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
    id: 'flip-omen-light',
    name: 'Omen of Light',
    category: 'Omen',
    tier: 'medium',
    demandLabel: 'Muy alta',
    typicalBuyEx: 55,
    typicalSellEx: 85,
    tip: 'Imprescindible para borrar únicamente el mod Desecrated con Orb of Annulment sin romper el resto del ítem.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Omen of Light',
    },
  },
  {
    id: 'flip-omen-homogenising',
    name: 'Omen of Homogenising Exaltation',
    category: 'Omen',
    tier: 'medium',
    demandLabel: 'Muy alta',
    typicalBuyEx: 70,
    typicalSellEx: 110,
    tip: 'Sube fuerte cuando los crafters arman armas y joyas con tags compartidos (Fire/Phys/Attack).',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Omen of Homogenising Exaltation',
    },
  },
  {
    id: 'flip-bone-preserved-jawbone',
    name: 'Preserved Jawbone',
    category: 'Abyssal Bone',
    tier: 'medium',
    demandLabel: 'Alta',
    typicalBuyEx: 20,
    typicalSellEx: 38,
    tip: 'Clave para rematar armas físicas/elementales y quivers en el Well of Souls.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Preserved Jawbone',
    },
  },
  {
    id: 'flip-emotion-paranoia',
    name: 'Liquid Paranoia',
    category: 'Liquid Emotion',
    tier: 'medium',
    demandLabel: 'Alta',
    typicalBuyEx: 18,
    typicalSellEx: 34,
    tip: 'Aprovecha la receta 3→1 en el Reforging Bench (3x Liquid Greed → 1x Liquid Paranoia) cuando haya arbitraje.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Liquid Paranoia',
    },
  },

  // HIGH
  {
    id: 'flip-fracturing-orb',
    name: 'Fracturing Orb',
    category: 'Fractured Base',
    tier: 'high',
    demandLabel: 'Muy alta',
    typicalBuyEx: 320,
    typicalSellEx: 430,
    tip: 'Suele tocar mínimos justo después de sesiones de farmeo de bosses y subir los fines de semana de crafteo.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Fracturing Orb',
    },
  },
  {
    id: 'flip-perfect-battle',
    name: 'Perfect Essence of Battle',
    category: 'Perfect Essence',
    tier: 'high',
    demandLabel: 'Muy alta',
    typicalBuyEx: 180,
    typicalSellEx: 265,
    tip: 'La Perfect Essence estrella para armas (+2 / +3 Attack Skills); compra en valle y revende en hora punta.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Perfect Essence of Battle',
    },
  },
  {
    id: 'flip-bone-ancient-jawbone',
    name: 'Ancient Jawbone',
    category: 'Abyssal Bone',
    tier: 'high',
    demandLabel: 'Alta',
    typicalBuyEx: 190,
    typicalSellEx: 280,
    tip: 'Garantiza mods Desecrated de mayor nivel en armas endgame y se mueve en lotes de min-max.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Ancient Jawbone',
    },
  },
  {
    id: 'flip-omen-sanctification',
    name: 'Omen of Sanctification',
    category: 'Omen',
    tier: 'high',
    demandLabel: 'Alta',
    typicalBuyEx: 260,
    typicalSellEx: 360,
    tip: 'Usado con Divine Orb para multiplicar rolls 0.78×–1.22× al cerrar ítems espejo o casi-espejo.',
    tradeQuery: {
      status: makeTradeStatus(),
      type: 'Omen of Sanctification',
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

export function buildCurrencyTrade2Url(
  league: string,
  currencyName: string,
  status: 'securable' | 'available' | 'any' = 'securable'
): string {
  const cleanName = currencyName.replace(/\s*\(opcional\)\s*/gi, '').trim();
  return buildDirectTrade2Url(league, { type: cleanName }, status);
}
