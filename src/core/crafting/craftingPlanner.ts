import type { AffixDefinition } from '../../types/affix';
import type { CharacterBuild, EquipmentSlot } from '../../types/build';
import type {
  AffixPoolEntry,
  CraftingBudgetTier,
  CraftingPlan,
  CraftingStep,
  IlvlAnalysis,
} from '../../types/crafting';
import type { BaseItemDefinition } from '../../types/item';
import { FALLBACK_POE2_LEAGUES } from '../../types/priceOverlay';

const STAT_KEY_LABELS: Record<string, string> = {
  flat_life: 'Maximum Life',
  flat_mana: 'Maximum Mana',
  local_flat_es: 'Maximum Energy Shield',
  local_es_pct: '% Energy Shield',
  evasion_flat: 'Evasion Rating',
  local_evasion_es_pct: '% Evasion & ES',
  movement_speed_pct: '% Movement Speed',
  global_defences_pct: '% Global Defences',
  flat_phys_attack: 'Added Phys Damage',
  flat_cold_attack: 'Added Cold Damage',
  local_phys_pct: '% Physical Damage',
  spell_damage_pct: '% Spell Damage',
  lightning_damage_pct: '% Lightning Damage',
  item_rarity_pct: '% Item Rarity',
  fire_resistance: 'Fire Resistance',
  cold_resistance: 'Cold Resistance',
  lightning_resistance: 'Lightning Resistance',
  chaos_resistance: 'Chaos Resistance',
  all_elemental_resistances: 'All Elemental Res',
  strength: 'Strength',
  dexterity: 'Dexterity',
  intelligence: 'Intelligence',
  crit_chance_pct: '% Crit Chance',
  attack_speed_pct: '% Attack Speed',
  melee_gem_level: '+Level Melee Skills',
  stun_threshold: 'Stun Threshold',
  chill_duration_pct: '% Reduced Chill Dur.',
  flask_charges_pct: '% Flask Charges',
};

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

export function formatAffixLabel(affix: AffixDefinition): string {
  const baseLabel = STAT_KEY_LABELS[affix.statKey] ?? affix.group;
  const range =
    affix.minVal === affix.maxVal ? `${affix.minVal}` : `${affix.minVal}–${affix.maxVal}`;
  const isPct = baseLabel.startsWith('%') || affix.statKey.includes('resistance');
  if (baseLabel.startsWith('%')) {
    return `${range}% ${baseLabel.slice(1).trim()}`;
  }
  return `+${range}${isPct ? '%' : ''} ${baseLabel}`;
}

export function getApplicableAffixesForSlot(
  allAffixes: AffixDefinition[],
  slot: EquipmentSlot
): AffixDefinition[] {
  return allAffixes.filter((a) => a.applicableSlots.includes(slot));
}

export function getBaseItemsForSlot(
  allBases: BaseItemDefinition[],
  slot: EquipmentSlot
): BaseItemDefinition[] {
  const exact = allBases.filter((b) => b.slot === slot);
  if (exact.length > 0) return exact;
  // Ring1 & Ring2 share ring bases
  if (slot === 'ring1' || slot === 'ring2') {
    return allBases.filter((b) => b.slot === 'ring1' || b.slot === 'ring2');
  }
  return allBases;
}

function resolveExactPoE2Essence(
  affix: AffixDefinition | undefined,
  slot: EquipmentSlot
): { name: string; note: string } | null {
  if (!affix) return null;
  const hay = `${affix.group} ${formatAffixLabel(affix)} ${affix.tags.join(' ')}`.toLowerCase();
  const isWeapon = slot === 'weapon1' || slot === 'weapon2';

  // In PoE2 there is NO Essence that guarantees Movement Speed on boots
  if (hay.includes('movement speed')) return null;

  if (isWeapon) {
    if (/cold\s+damage/.test(hay)) {
      return { name: 'Greater Essence of Ice', note: 'garantiza daño plano de Hielo en armas' };
    }
    if (/fire\s+damage/.test(hay)) {
      return { name: 'Greater Essence of Flames', note: 'garantiza daño plano de Fuego en armas' };
    }
    if (/lightning\s+damage/.test(hay)) {
      return {
        name: 'Greater Essence of Electricity',
        note: 'garantiza daño plano de Rayo en armas',
      };
    }
    if (/physical\s+damage/.test(hay)) {
      return {
        name: 'Greater Essence of Abrasion',
        note: 'garantiza daño físico plano en armas',
      };
    }
    if (/attack\s+speed/.test(hay)) {
      return {
        name: 'Greater Essence of Haste',
        note: 'garantiza velocidad de ataque en armas',
      };
    }
    if (/spell\s+damage|spell\s+skills/.test(hay)) {
      return {
        name: 'Greater Essence of Sorcery',
        note: 'garantiza daño de hechizos en varitas/bastones/focus',
      };
    }
    if (/critical/.test(hay)) {
      return {
        name: 'Greater Essence of Seeking',
        note: 'garantiza probabilidad de crítico en armas',
      };
    }
    return null;
  }

  // Armour, Belts & Jewellery
  if (/cold\s+res/.test(hay)) {
    return {
      name: 'Greater Essence of Thawing',
      note: 'garantiza +31–35% Cold Resistance (sufijo)',
    };
  }
  if (/fire\s+res/.test(hay)) {
    return {
      name: 'Greater Essence of Insulation',
      note: 'garantiza +31–35% Fire Resistance (sufijo)',
    };
  }
  if (/lightning\s+res/.test(hay)) {
    return {
      name: 'Greater Essence of Grounding',
      note: 'garantiza +31–35% Lightning Resistance (sufijo)',
    };
  }
  if (/chaos\s+res/.test(hay)) {
    return {
      name: 'Greater Essence of Ruin',
      note: 'garantiza Chaos Resistance (sufijo)',
    };
  }
  if (/maximum\s+life/.test(hay)) {
    return {
      name: 'Greater Essence of the Body',
      note: 'garantiza Vida máxima plana (prefijo)',
    };
  }
  if (/maximum\s+mana/.test(hay)) {
    return {
      name: 'Greater Essence of the Mind',
      note: 'garantiza Maná máximo plano (prefijo)',
    };
  }
  if (/armour|evasion|energy\s+shield/.test(hay)) {
    return {
      name: 'Greater Essence of Enhancement',
      note: 'garantiza % defensas (Armour/Evasion/ES) en armadura',
    };
  }
  if (/strength|dexterity|intelligence/.test(hay)) {
    return {
      name: 'Greater Essence of the Infinite',
      note: 'garantiza +25–27 Strength/Dexterity/Intelligence',
    };
  }
  return null;
}

/**
 * Perfect Essences in PoE2 apply to RARE items, replacing 1 random modifier
 * with a signature endgame modifier.
 */
function resolveExactPerfectEssence(
  slot: EquipmentSlot,
  desiredDefs: AffixDefinition[]
): { name: string; effect: string } | null {
  const keys = new Set(desiredDefs.map((d) => d.statKey));

  if (slot === 'weapon1' || slot === 'weapon2') {
    if (keys.has('melee_gem_level')) {
      return {
        name: 'Perfect Essence of Battle',
        effect: '+2 Attack Skills (1H/Bow) o +3 Attack Skills (2H)',
      };
    }
    if (keys.has('attack_speed_pct')) {
      return {
        name: 'Perfect Essence of Haste',
        effect: '20–25% chance to gain Onslaught on Killing Hits',
      };
    }
    if (keys.has('flat_cold_attack')) {
      return {
        name: 'Perfect Essence of Ice',
        effect: 'Gain 15–20% of Damage as Extra Cold',
      };
    }
    return {
      name: 'Perfect Essence of Abrasion',
      effect: 'Gain 15–20% of Damage as Extra Physical',
    };
  }

  if (slot === 'body') {
    if (keys.has('flat_life')) {
      return {
        name: 'Perfect Essence of the Body',
        effect: '8–10% increased maximum Life',
      };
    }
    return {
      name: 'Perfect Essence of Seeking',
      effect: 'Hits against you have 40–50% reduced Critical Damage Bonus',
    };
  }

  if (slot === 'amulet') {
    if (keys.has('strength') || keys.has('dexterity') || keys.has('intelligence')) {
      return {
        name: 'Perfect Essence of the Infinite',
        effect: '7–10% increased Strength, Dexterity or Intelligence',
      };
    }
    return {
      name: 'Perfect Essence of Enhancement',
      effect: '20–30% increased Global Armour, Evasion and Energy Shield',
    };
  }

  return null;
}

function resolveExactAbyssalBone(
  slot: EquipmentSlot,
  budgetTier: CraftingBudgetTier
): { name: string; targetLabel: string } {
  const prefix = budgetTier === 'minmax' ? 'Ancient' : 'Preserved';
  if (slot === 'weapon1' || slot === 'weapon2') {
    return { name: `${prefix} Jawbone`, targetLabel: 'arma / quiver' };
  }
  if (slot === 'ring1' || slot === 'ring2' || slot === 'amulet' || slot === 'belt') {
    return { name: `${prefix} Collarbone`, targetLabel: 'anillo / amuleto / cinturón' };
  }
  return { name: `${prefix} Rib`, targetLabel: 'armadura (helm/body/gloves/boots)' };
}

function resolveExactCatalyst(
  slot: EquipmentSlot,
  desiredDefs: AffixDefinition[]
): { name: string; enhances: string } {
  const keys = new Set(desiredDefs.map((d) => d.statKey));
  if (keys.has('flat_life')) {
    return { name: 'Flesh Catalyst', enhances: 'Life' };
  }
  if (keys.has('flat_mana')) {
    return { name: 'Neural Catalyst', enhances: 'Mana' };
  }
  if (
    keys.has('local_flat_es') ||
    keys.has('local_es_pct') ||
    keys.has('evasion_flat') ||
    keys.has('global_defences_pct')
  ) {
    return { name: 'Carapace Catalyst', enhances: 'Defences (Armour/Evasion/ES)' };
  }
  if (keys.has('flat_phys_attack') || keys.has('flat_cold_attack') || keys.has('attack_speed_pct')) {
    return { name: 'Reaver Catalyst', enhances: 'Attack' };
  }
  if (keys.has('strength') || keys.has('dexterity') || keys.has('intelligence')) {
    return { name: 'Adaptive Catalyst', enhances: 'Attributes' };
  }
  return slot === 'amulet'
    ? { name: 'Adaptive Catalyst', enhances: 'Attributes' }
    : { name: 'Flesh Catalyst', enhances: 'Life' };
}

function resolveExactRuneOrCore(
  slot: EquipmentSlot,
  build: CharacterBuild | null,
  budgetTier: CraftingBudgetTier
): { currency: string; description: string } {
  const chaosLow = build ? build.computedStats.resistances.chaos.current < 50 : false;
  if (slot === 'weapon1' || slot === 'weapon2') {
    if (budgetTier === 'minmax') {
      return {
        currency: 'Soul Core of Citaqualotl',
        description: "Soul Core of Citaqualotl o Saqawal's Rune of the Sky (si escalas elemental/cargas)",
      };
    }
    return {
      currency: 'Iron Rune',
      description: 'Iron Rune (+20% daño físico local) o Glacial Rune / Storm Rune',
    };
  }
  if (chaosLow) {
    const res = build!.computedStats.resistances;
    const lowest = (['fire', 'cold', 'lightning'] as Array<'fire' | 'cold' | 'lightning'>).sort(
      (a, b) => res[a].overcap - res[b].overcap
    )[0];
    if (lowest === 'fire') {
      return {
        currency: 'Desert Rune',
        description: 'Desert Rune (Fire Res) para liberar sufijo y meter Chaos Resistance',
      };
    }
    if (lowest === 'cold') {
      return {
        currency: 'Glacial Rune',
        description: 'Glacial Rune (Cold Res) para liberar sufijo y meter Chaos Resistance',
      };
    }
    return {
      currency: 'Storm Rune',
      description: 'Storm Rune (Lightning Res) para liberar sufijo y meter Chaos Resistance',
    };
  }
  return {
    currency: 'Iron Rune',
    description: 'Iron Rune (+20% defensas locales) o Body Rune (+25 maximum Life)',
  };
}

function findSharedTag(
  existingMods: AffixDefinition[],
  targetMod: AffixDefinition | undefined
): string | null {
  if (!targetMod || targetMod.tags.length === 0) return null;
  const existingTags = new Set(existingMods.flatMap((m) => m.tags));
  for (const tag of targetMod.tags) {
    if (existingTags.has(tag)) return tag;
  }
  return null;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildNormalBaseTradeUrl(
  slot: EquipmentSlot,
  baseName: string,
  minIlvl: number,
  league = FALLBACK_POE2_LEAGUES[0].id
): string {
  const payload = {
    query: {
      status: { option: 'securable' },
      type: baseName,
      filters: {
        type_filters: {
          filters: {
            category: { option: SLOT_TO_TRADE_CATEGORY[slot] },
            rarity: { option: 'normal' },
          },
        },
        misc_filters: {
          filters: {
            ilvl: { min: minIlvl },
          },
        },
      },
    },
    sort: { price: 'asc' },
  };
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(
    league
  )}?q=${encodeURIComponent(JSON.stringify(payload))}`;
}

/**
 * Recommends up to 3 useful desired affixes for a given slot based on the active build's weaknesses.
 */
export function suggestDesiredAffixIdsForBuild(
  slot: EquipmentSlot,
  allAffixes: AffixDefinition[],
  build: CharacterBuild | null
): string[] {
  const slotAffixes = getApplicableAffixesForSlot(allAffixes, slot);
  const picked: string[] = [];
  const pickedGroups = new Set<string>();

  const pickBest = (statKey: string) => {
    const candidates = slotAffixes
      .filter((a) => a.statKey === statKey && !pickedGroups.has(a.group))
      .sort((a, b) => a.tier - b.tier);
    if (candidates[0]) {
      picked.push(candidates[0].id);
      pickedGroups.add(candidates[0].group);
    }
  };

  if (slot === 'boots') pickBest('movement_speed_pct');
  if (build && build.computedStats.resistances.chaos.current < 55) {
    pickBest('chaos_resistance');
  }
  if (slot === 'amulet') {
    pickBest('melee_gem_level');
    pickBest('local_es_pct');
  } else if (slot === 'weapon1') {
    pickBest('local_phys_pct');
    pickBest('crit_chance_pct');
    pickBest('attack_speed_pct');
  } else if (slot === 'body' || slot === 'helm') {
    pickBest('flat_life');
    pickBest('local_flat_es');
  } else if (slot === 'ring1' || slot === 'ring2') {
    pickBest('flat_life');
    pickBest('flat_phys_attack');
  } else if (slot === 'gloves') {
    pickBest('attack_speed_pct');
    pickBest('flat_life');
  }

  if (build) {
    const resOrder = (['fire', 'lightning', 'cold'] as const)
      .filter((el) => build.computedStats.resistances[el].overcap <= 28)
      .sort(
        (a, b) =>
          build.computedStats.resistances[a].overcap -
          build.computedStats.resistances[b].overcap
      );
    for (const el of resOrder) {
      if (picked.length >= 3) break;
      pickBest(`${el}_resistance`);
    }
  }

  for (const fallback of ['flat_life', 'chaos_resistance', 'fire_resistance', 'crit_chance_pct']) {
    if (picked.length >= 3) break;
    pickBest(fallback);
  }

  return picked;
}

/**
 * Generates a full mathematical PoE2 1.0 crafting plan using exact affix weights,
 * iLvl blocking, Greater/Perfect Essences, Ritual & Abyss Omens (Homogenising,
 * Catalysing, Erasure, Whittling, Necromancy, Abyssal Echoes, Light, Sanctification),
 * Fracturing Orbs, Abyssal Desecration bones, Amulet Liquid Emotions and exact Runes.
 */
export function generateCraftingPlan(params: {
  targetSlot: EquipmentSlot;
  baseItem: BaseItemDefinition;
  allAffixes: AffixDefinition[];
  desiredAffixIds: string[];
  chosenIlvl?: number;
  budgetTier?: CraftingBudgetTier;
  build?: CharacterBuild | null;
  league?: string;
}): CraftingPlan {
  const {
    targetSlot,
    baseItem,
    allAffixes,
    desiredAffixIds,
    budgetTier = 'balanced',
    build = null,
    league = FALLBACK_POE2_LEAGUES[0].id,
  } = params;

  const slotAffixes = getApplicableAffixesForSlot(allAffixes, targetSlot);
  const desiredSet = new Set(desiredAffixIds);
  const desiredDefs = slotAffixes.filter((a) => desiredSet.has(a.id));

  const minRequiredForTargets =
    desiredDefs.length > 0
      ? Math.max(...desiredDefs.map((d) => d.minIlvl))
      : Math.max(baseItem.requiredLevel, 80);

  const chosenIlvl = Math.max(1, Math.min(84, params.chosenIlvl ?? minRequiredForTargets));
  const optimalIlvl = minRequiredForTargets;

  const availablePrefixes = slotAffixes.filter(
    (a) => a.type === 'prefix' && a.minIlvl <= chosenIlvl
  );
  const availableSuffixes = slotAffixes.filter(
    (a) => a.type === 'suffix' && a.minIlvl <= chosenIlvl
  );

  const totalPrefixWeight = availablePrefixes.reduce((acc, a) => acc + a.weight, 0);
  const totalSuffixWeight = availableSuffixes.reduce((acc, a) => acc + a.weight, 0);

  const affixPool: AffixPoolEntry[] = slotAffixes
    .map((a) => {
      const isBlockedByIlvl = a.minIlvl > chosenIlvl;
      const poolTotal = a.type === 'prefix' ? totalPrefixWeight : totalSuffixWeight;
      const probabilityPct =
        !isBlockedByIlvl && poolTotal > 0 ? roundPct((a.weight / poolTotal) * 100) : 0;

      return {
        id: a.id,
        group: a.group,
        label: formatAffixLabel(a),
        type: a.type,
        tier: a.tier,
        minIlvl: a.minIlvl,
        weight: a.weight,
        probabilityPct,
        minVal: a.minVal,
        maxVal: a.maxVal,
        tags: a.tags,
        isDesired: desiredSet.has(a.id),
        isBlockedByIlvl,
      };
    })
    .sort((a, b) => {
      if (a.isDesired !== b.isDesired) return a.isDesired ? -1 : 1;
      if (a.isBlockedByIlvl !== b.isBlockedByIlvl) return a.isBlockedByIlvl ? 1 : -1;
      if (a.type !== b.type) return a.type === 'prefix' ? -1 : 1;
      return a.tier - b.tier;
    });

  const blockedAtOptimal = slotAffixes.filter(
    (a) => a.minIlvl > chosenIlvl && !desiredSet.has(a.id)
  );
  const blockedDilutionWeight = blockedAtOptimal.reduce((acc, a) => acc + a.weight, 0);

  const ilvlAnalysis: IlvlAnalysis = {
    chosenIlvl,
    minRequiredForTargets,
    optimalIlvl,
    blockedDilutionCount: blockedAtOptimal.length,
    blockedDilutionWeight,
    explanation:
      chosenIlvl < minRequiredForTargets
        ? `iLvl ${chosenIlvl} bloquea ${desiredDefs.filter((d) => d.minIlvl > chosenIlvl).length
        } afijo(s) deseado(s). Sube al menos a iLvl ${minRequiredForTargets}.`
        : blockedAtOptimal.length > 0
          ? `Con iLvl ${chosenIlvl} bloqueas ${blockedAtOptimal.length} afijo(s) innecesario(s) (−${blockedDilutionWeight} weight de dilución).`
          : `iLvl ${chosenIlvl} desbloquea todo el pool de afijos para ${baseItem.name}.`,
  };

  const desiredPrefixes = desiredDefs.filter(
    (d) => d.type === 'prefix' && d.minIlvl <= chosenIlvl
  );
  const desiredSuffixes = desiredDefs.filter(
    (d) => d.type === 'suffix' && d.minIlvl <= chosenIlvl
  );

  const desiredPrefixWeight = desiredPrefixes.reduce((acc, d) => acc + d.weight, 0);
  const desiredSuffixWeight = desiredSuffixes.reduce((acc, d) => acc + d.weight, 0);

  const desiredPrefixProbability =
    totalPrefixWeight > 0 && desiredPrefixWeight > 0
      ? roundPct((desiredPrefixWeight / totalPrefixWeight) * 100)
      : 0;
  const desiredSuffixProbability =
    totalSuffixWeight > 0 && desiredSuffixWeight > 0
      ? roundPct((desiredSuffixWeight / totalSuffixWeight) * 100)
      : 0;

  const hardestPrefix = [...desiredPrefixes].sort((a, b) => a.weight - b.weight)[0];
  const hardestSuffix = [...desiredSuffixes].sort((a, b) => a.weight - b.weight)[0];

  const probForAffix = (affix?: AffixDefinition): number => {
    if (!affix || affix.minIlvl > chosenIlvl) return 0;
    const pool = affix.type === 'prefix' ? totalPrefixWeight : totalSuffixWeight;
    return pool > 0 ? affix.weight / pool : 0;
  };

  const pFallbackTransmute =
    desiredPrefixes.length > 0
      ? desiredPrefixWeight / Math.max(1, totalPrefixWeight)
      : desiredSuffixWeight > 0
        ? desiredSuffixWeight / Math.max(1, totalSuffixWeight)
        : 0.5;

  const attemptsFor = (p: number) => (p > 0 ? Math.max(1, Math.round(1 / p)) : 99);

  const isJewellery =
    targetSlot === 'ring1' ||
    targetSlot === 'ring2' ||
    targetSlot === 'amulet' ||
    targetSlot === 'belt';
  const isRingOrAmulet = targetSlot === 'ring1' || targetSlot === 'ring2' || targetSlot === 'amulet';

  const firstMod = desiredDefs[0];
  const secondMod = desiredDefs[1];
  const usedIds = new Set([firstMod?.id, secondMod?.id].filter(Boolean));
  const finishMod =
    desiredDefs[2] ?? [hardestSuffix, hardestPrefix].find((m) => m && !usedIds.has(m.id));

  const firstModLabel = firstMod ? formatAffixLabel(firstMod) : '1º mod clave (ej. Vida / MS)';
  const secondModLabel = secondMod ? formatAffixLabel(secondMod) : '2º mod complementario';
  const finishModLabel = finishMod ? formatAffixLabel(finishMod) : 'Afijo restante T1–T2';

  const pStep3 = firstMod ? probForAffix(firstMod) : pFallbackTransmute;
  const firstModBlocked = Boolean(firstMod && firstMod.minIlvl > chosenIlvl);

  const pStep4 = secondMod ? probForAffix(secondMod) : 0.25;
  const secondModBlocked = Boolean(secondMod && secondMod.minIlvl > chosenIlvl);
  const step4PoolTotal = secondMod
    ? secondMod.type === 'prefix'
      ? totalPrefixWeight
      : totalSuffixWeight
    : 0;

  // In PoE2, Greater Essences upgrade Magic -> Rare (never Normal -> Magic)
  const step4Essence =
    budgetTier !== 'basic' && secondMod && !secondModBlocked && pStep4 > 0 && pStep4 < 0.25
      ? resolveExactPoE2Essence(secondMod, targetSlot)
      : null;
  const useGreaterEssenceStep4 = Boolean(step4Essence);
  const useOmenStep4 = Boolean(
    budgetTier === 'minmax' && !useGreaterEssenceStep4 && secondMod && !secondModBlocked
  );
  const step4Omen = useOmenStep4
    ? secondMod!.type === 'prefix'
      ? 'Omen of Sinistral Coronation'
      : 'Omen of Dextral Coronation'
    : undefined;

  const pStep5 = finishMod ? probForAffix(finishMod) : 0.2;
  const finishModBlocked = Boolean(finishMod && finishMod.minIlvl > chosenIlvl);
  const step5PoolTotal = finishMod
    ? finishMod.type === 'prefix'
      ? totalPrefixWeight
      : totalSuffixWeight
    : 0;

  const sharedExaltTag = findSharedTag(
    [firstMod, secondMod].filter((m): m is AffixDefinition => Boolean(m)),
    finishMod
  );
  const catalyst = resolveExactCatalyst(targetSlot, desiredDefs);
  const runeChoice = resolveExactRuneOrCore(targetSlot, build, budgetTier);
  const abyssBone = resolveExactAbyssalBone(targetSlot, budgetTier);
  const perfectEssence = resolveExactPerfectEssence(targetSlot, desiredDefs);

  const useCatalysingExalt = Boolean(
    budgetTier === 'minmax' && isRingOrAmulet && finishMod && !finishModBlocked
  );
  const useHomogenisingExalt = Boolean(
    budgetTier === 'minmax' && !useCatalysingExalt && sharedExaltTag && finishMod && !finishModBlocked
  );
  const useDirectionalExalt = Boolean(
    !useCatalysingExalt &&
    !useHomogenisingExalt &&
    finishMod &&
    !finishModBlocked &&
    (budgetTier === 'minmax' || (budgetTier === 'balanced' && pStep5 < 0.25))
  );

  const exaltOmen = useCatalysingExalt
    ? 'Omen of Catalysing Exaltation'
    : useHomogenisingExalt
      ? 'Omen of Homogenising Exaltation'
      : useDirectionalExalt
        ? finishMod!.type === 'prefix'
          ? 'Omen of Sinistral Exaltation'
          : 'Omen of Dextral Exaltation'
        : undefined;

  const erasureOmen =
    finishMod?.type === 'prefix' ? 'Omen of Sinistral Erasure' : 'Omen of Dextral Erasure';

  const steps: CraftingStep[] = [];
  let nextOrder = 1;
  const pushStep = (step: Omit<CraftingStep, 'order'>): number => {
    const order = nextOrder++;
    steps.push({ order, ...step });
    return order;
  };

  // 1. Base
  const baseStepOrder = pushStep({
    phase: 'base',
    action: `Conseguir base normal "${baseItem.name}" (iLvl ${chosenIlvl}+)`,
    currencyUsed: 'PoE2 Trade2 / Drop',
    expectedMod: baseItem.implicitText
      ? `Implícito: ${baseItem.implicitText}`
      : `Base limpia ${chosenIlvl}+`,
    probability: 100,
    estimatedAttempts: 1,
    notes: ilvlAnalysis.explanation,
  });

  // 2. Quality / Sockets / Catalysts
  if (isJewellery) {
    pushStep({
      phase: 'base',
      action:
        budgetTier === 'minmax' && isRingOrAmulet
          ? `Aplicar 20% calidad con ${catalyst.name} antes del Exalt catalizado`
          : budgetTier === 'basic'
            ? 'Saltar Catalysts en modo Básico y pasar directo al paso mágico'
            : `Preparar base de joyería (opcional: ${catalyst.name} al final)`,
      currencyUsed:
        budgetTier === 'minmax' && isRingOrAmulet
          ? catalyst.name
          : 'PoE2 Trade2 / Drop',
      expectedMod:
        budgetTier === 'minmax' && isRingOrAmulet
          ? `Potencia afijos de ${catalyst.enhances} (+20% calidad)`
          : 'Base lista sin gastar Catalysts caros',
      probability: 100,
      estimatedAttempts: 1,
      notes:
        budgetTier === 'minmax' && isRingOrAmulet
          ? `En Min-max puedes consumir la calidad de ${catalyst.name} con Omen of Catalysing Exaltation para sesgar el Exalted Orb hacia ${catalyst.enhances}.`
          : `Los Catalysts (como ${catalyst.name}) suelen ser caros en el Currency Exchange y varían mucho por liga: compruébalos en Trade2 antes de usarlos.`,
    });
  } else {
    pushStep({
      phase: 'base',
      action:
        budgetTier === 'basic'
          ? 'Subir calidad al 20% en base normal (sockets opcionales)'
          : 'Subir calidad al 20% y abrir sockets de runa en base normal',
      currencyUsed:
        targetSlot === 'weapon1' || targetSlot === 'weapon2'
          ? budgetTier === 'basic'
            ? "Blacksmith's Whetstone"
            : "Blacksmith's Whetstone + Artificer's Orb"
          : budgetTier === 'basic'
            ? "Armourer's Scrap"
            : "Armourer's Scrap + Artificer's Orb",
      expectedMod:
        budgetTier === 'basic'
          ? '20% Quality lista (añade sockets cuando salga mejora)'
          : '20% Quality + huecos de runa listos',
      probability: 100,
      estimatedAttempts: 1,
      notes:
        budgetTier === 'basic'
          ? "Ahorra Artificer's Orb hasta confirmar que la pieza merece quedarse equipada."
          : 'En PoE2 conviene preparar calidad/sockets antes de gastar currency rara.',
    });
  }

  // 3. Magic base (Transmute + Augment)
  const magicStepOrder = pushStep({
    phase: 'magic',
    action: `Tirar Orb of Transmutation + Orb of Augmentation buscando "${firstModLabel}"`,
    currencyUsed: 'Orb of Transmutation + Orb of Augmentation',
    expectedMod: firstModLabel,
    probability: roundPct(pStep3 * 100),
    estimatedAttempts: firstModBlocked ? 0 : attemptsFor(pStep3),
    notes: firstModBlocked
      ? `"${firstModLabel}" requiere iLvl ${firstMod?.minIlvl}+ y está bloqueado con iLvl ${chosenIlvl}.`
      : /movement speed/i.test(firstModLabel)
        ? `No existe Essence de Movement Speed en PoE2: tira Transmutation/Augmentation sobre bases iLvl ${chosenIlvl}+ o compra directamente la base mágica ya con "${firstModLabel}". Peso ${firstMod?.weight} / pool ${totalPrefixWeight}.`
        : budgetTier === 'basic' && firstMod && pStep3 < 0.2
          ? `Modo básico: prob. natural ${roundPct(pStep3 * 100)}%. Quédate con cualquier tier útil que mejore tu pieza actual.`
          : firstMod
            ? `En PoE2 las Greater Essences suben de Mágico → Raro (paso siguiente), así que asegura primero el mod clave en mágico. Peso ${firstMod.weight} / pool ${firstMod.type === 'prefix' ? totalPrefixWeight : totalSuffixWeight
            } (${firstMod.type === 'prefix' ? 'prefijo' : 'sufijo'}).`
            : `Probabilidad estimada sobre el pool disponible (${chosenIlvl}).`,
    onFail:
      !firstModBlocked && roundPct(pStep3 * 100) < 100
        ? budgetTier === 'basic'
          ? {
            action:
              'En PoE2 no existe Orb of Scouring: si el Augment no te sirve, vende la base y empieza en otra normal limpia.',
            currencyUsed: 'PoE2 Trade2 / Drop',
            returnToStep: baseStepOrder,
          }
          : {
            action:
              'Si el otro mod sí es bueno, usa Orb of Annulment para limpiarlo y repite Orb of Augmentation (si borra el mod bueno, vuelve al paso 1).',
            currencyUsed: 'Orb of Annulment',
            returnToStep: nextOrder,
          }
        : undefined,
  });

  // 4. Magic -> Rare (Greater Essence or Regal Orb)
  pushStep({
    phase: 'rare',
    action: step4Essence
      ? `Subir a Rare garantizando "${secondModLabel}" con ${step4Essence.name}`
      : useOmenStep4
        ? `Subir a Rare dirigiendo "${secondModLabel}" con Regal Orb + ${step4Omen}`
        : `Subir a Rare buscando "${secondModLabel}" con Regal Orb`,
    currencyUsed: step4Essence ? step4Essence.name : 'Regal Orb',
    omenUsed: step4Omen,
    expectedMod: secondModLabel,
    probability: step4Essence ? 100 : roundPct(pStep4 * 100),
    estimatedAttempts: secondModBlocked ? 0 : step4Essence ? 1 : attemptsFor(pStep4),
    notes: secondModBlocked
      ? `"${secondModLabel}" requiere iLvl ${secondMod?.minIlvl}+ y está bloqueado con iLvl ${chosenIlvl}.`
      : step4Essence
        ? `Usa ${step4Essence.name} (${step4Essence.note}) sobre el ítem mágico — no necesitas Regal Orb ni Omen. Prob. natural era ${roundPct(
          pStep4 * 100
        )}%, así ahorras ~${attemptsFor(pStep4)} intentos.`
        : useOmenStep4
          ? `Activa ${step4Omen} en tu inventario antes de tirar Regal Orb para forzar que añada un ${secondMod?.type === 'prefix' ? 'prefijo' : 'sufijo'
          }. Peso ${secondMod?.weight} / pool ${step4PoolTotal}.`
          : secondMod
            ? `Usa Regal Orb (no hay Greater Essence exacta para este afijo o estás en modo Básico). Peso ${secondMod.weight} / pool ${step4PoolTotal} (${secondMod.type === 'prefix' ? 'prefijo' : 'sufijo'
            }).`
            : 'Usa Regal Orb para convertir la base mágica en rara.',
    onFail:
      !useGreaterEssenceStep4 && !secondModBlocked && roundPct(pStep4 * 100) < 100
        ? budgetTier === 'basic'
          ? {
            action:
              'Si no mejora tu equipo actual, guárdala/véndela y vuelve a empezar en otra base normal limpia.',
            currencyUsed: 'PoE2 Trade2 / Drop',
            returnToStep: baseStepOrder,
          }
          : budgetTier === 'minmax'
            ? {
              action: `Activa ${secondMod?.type === 'prefix'
                ? 'Omen of Sinistral Annulment'
                : 'Omen of Dextral Annulment'
                } + Orb of Annulment para retirar el mod malo y repite este paso (si vuelve a mágica, tira Regal Orb).`,
              currencyUsed: 'Orb of Annulment',
              omenUsed:
                secondMod?.type === 'prefix'
                  ? 'Omen of Sinistral Annulment'
                  : 'Omen of Dextral Annulment',
              returnToStep: magicStepOrder + 1,
            }
            : {
              action:
                'Tira Orb of Annulment para intentar quitar el mod malo y repetir el paso anterior (si elimina el mod bueno, reinicia en el paso 1).',
              currencyUsed: 'Orb of Annulment',
              returnToStep: magicStepOrder + 1,
            }
        : undefined,
  });

  // 5. Optional Fracturing Orb lock (Min-max only)
  if (budgetTier === 'minmax') {
    pushStep({
      phase: 'lock',
      action: `(Opcional recomendado) Bloquear el mod T1 clave con Fracturing Orb`,
      currencyUsed: 'Fracturing Orb',
      expectedMod: `1 afijo bloqueado permanente (${firstModLabel})`,
      probability: 25,
      estimatedAttempts: 1,
      notes:
        'Un Fracturing Orb bloquea 1 afijo aleatorio en un Rare (no se borra con Chaos Orb, Orb of Annulment ni Perfect Essence). Úsalo aquí si ya clavaste un T1 difícil; si prefieres no arriesgar la base, salta al paso siguiente.',
      onFail: {
        action:
          'Si fractura un mod basura, vende la base o úsala como material de Recombinator y arranca con una base limpia.',
        currencyUsed: 'Recombinator',
        returnToStep: baseStepOrder,
      },
    });
  }

  // 6. Exalt step (with Homogenising / Catalysing / Directional Omen)
  const exaltStepOrder = pushStep({
    phase: 'rare',
    action: exaltOmen
      ? `Añadir "${finishModLabel}" con Exalted Orb + ${exaltOmen}`
      : `Añadir "${finishModLabel}" con Exalted Orb`,
    currencyUsed: 'Exalted Orb',
    omenUsed: exaltOmen,
    expectedMod: finishModLabel,
    probability: roundPct(pStep5 * 100),
    estimatedAttempts: finishModBlocked ? 0 : attemptsFor(pStep5),
    notes: finishModBlocked
      ? `"${finishModLabel}" requiere iLvl ${finishMod?.minIlvl}+ y está bloqueado con iLvl ${chosenIlvl}.`
      : useCatalysingExalt
        ? `Activa Omen of Catalysing Exaltation: consumirá el 20% de ${catalyst.name} para disparar el peso de mods de ${catalyst.enhances}.`
        : useHomogenisingExalt
          ? `Activa Omen of Homogenising Exaltation: el Exalted Orb añadirá un mod que comparta el tag "${sharedExaltTag}" con un afijo ya presente.`
          : useDirectionalExalt
            ? `Activa ${exaltOmen} antes del Exalted Orb. Peso ${finishMod?.weight} / pool ${step5PoolTotal} (${finishMod?.type === 'prefix' ? 'prefijo' : 'sufijo'
            }).`
            : finishMod
              ? `Opción sin Omen (Exalted Orb directo). Peso ${finishMod.weight} / pool ${step5PoolTotal} (${finishMod.type === 'prefix' ? 'prefijo' : 'sufijo'
              }).`
              : 'Completa el objeto con Exalted Orb.',
    onFail:
      !finishModBlocked && roundPct(pStep5 * 100) < 100
        ? budgetTier === 'basic'
          ? {
            action:
              'Si ya mejora tu equipo, quédatela. Si no, tira un Chaos Orb (si te sobra) o reinicia en otra base limpia.',
            currencyUsed: 'Chaos Orb',
            returnToStep: nextOrder,
          }
          : budgetTier === 'minmax'
            ? {
              action: `Usa ${erasureOmen} + Chaos Orb para eliminar solo el ${finishMod?.type === 'prefix' ? 'prefijo' : 'sufijo'
                } malo (o Omen of Whittling + Chaos Orb si es el mod de menor nivel) y vuelve a exaltar.`,
              currencyUsed: 'Chaos Orb',
              omenUsed: erasureOmen,
              returnToStep: nextOrder,
            }
            : {
              action:
                'Si quieres salvarla, tira Orb of Annulment para abrir hueco y repite este Exalted Orb; si borra un mod clave, vuelve al paso 1.',
              currencyUsed: 'Orb of Annulment',
              returnToStep: nextOrder,
            }
        : undefined,
  });

  // 7. Abyssal Desecration (Balanced & Min-max)
  if (budgetTier !== 'basic') {
    const necroOmen =
      finishMod?.type === 'prefix' ? 'Omen of Sinistral Necromancy' : 'Omen of Dextral Necromancy';
    const desecrateStepOrder = pushStep({
      phase: 'desecrate',
      action:
        budgetTier === 'minmax'
          ? `Profanar con ${abyssBone.name} + ${necroOmen} y revelar en el Well of Souls`
          : `Profanar con ${abyssBone.name} y revelar en el Well of Souls`,
      currencyUsed: abyssBone.name,
      omenUsed: budgetTier === 'minmax' ? `${necroOmen} + Omen of Abyssal Echoes` : undefined,
      expectedMod: `1 mod Desecrated de Abyss para ${abyssBone.targetLabel} (elige entre 3)`,
      probability: 100,
      estimatedAttempts: 1,
      notes:
        budgetTier === 'minmax'
          ? `${necroOmen} fuerza si el mod Desecrated será prefijo o sufijo; Omen of Abyssal Echoes te deja rerollear una vez las 3 opciones del Well of Souls.`
          : `Los huesos (${abyssBone.name}) añaden 1 mod Profanado exclusivo de Abyss y te muestran 3 opciones en el Well of Souls. Si el ítem está lleno, expulsa 1 mod aleatorio.`,
      onFail: {
        action:
          'Activa Omen of Light y tira Orb of Annulment: elimina únicamente el mod Desecrated sin tocar los demás afijos, y vuelve a aplicar el hueso.',
        currencyUsed: 'Orb of Annulment',
        omenUsed: 'Omen of Light',
        returnToStep: nextOrder,
      },
    });
    void desecrateStepOrder;
  }

  // 8. Perfect Essence optional finisher (Min-max, slots with verified Perfect Essence)
  if (budgetTier === 'minmax' && perfectEssence) {
    pushStep({
      phase: 'rare',
      action: `(Opcional) Rematar con ${perfectEssence.name} sobre el Rare`,
      currencyUsed: perfectEssence.name,
      expectedMod: perfectEssence.effect,
      probability: 100,
      estimatedAttempts: 1,
      notes: `Las Perfect Essences se aplican sobre ítems RAROS (eliminan 1 mod aleatorio y garantizan su mod signature). Si tienes 1 mod relleno sacrificable o un T1 ya fracturado, ${perfectEssence.name} da un techo de poder enorme.`,
      onFail: {
        action:
          'Si elimina un mod clave no fracturado, usa Omen of Sinistral Annulment / Omen of Dextral Annulment + Orb of Annulment para recuperar el hueco o repite desde el Exalt.',
        currencyUsed: 'Orb of Annulment',
        omenUsed: 'Omen of Dextral Annulment',
        returnToStep: exaltStepOrder,
      },
    });
  }

  // 9. Amulet Anoint / Instilling (ALWAYS before Sanctification / Vaal Orb!)
  if (targetSlot === 'amulet') {
    pushStep({
      phase: 'anoint',
      action: 'Instilar (Anoint) una Notable en The Withered Willow antes de bloquear el ítem',
      currencyUsed: 'Diluted Liquid Ire + Diluted Liquid Guilt + Diluted Liquid Greed',
      expectedMod: '1 Notable Pasiva extra gratis (ej. la de tu árbol objetivo)',
      probability: 100,
      estimatedAttempts: 1,
      notes:
        'Pulsa Alt sobre la Notable en el árbol para ver su receta exacta de 3 Liquid Emotions (antes Distilled Emotions). Hazlo SIEMPRE antes de Sanctification o Vaal Orb, ya que ambos bloquean el amuleto para siempre.',
    });
  }

  // 10. Final finish: exact Runes / Catalysts + optional Sanctification or Vaal Orb
  if (isJewellery) {
    pushStep({
      phase: 'finish',
      action:
        budgetTier === 'minmax'
          ? `Rematar calidad con ${catalyst.name} y (opcional) Santificar o Corromper`
          : budgetTier === 'basic'
            ? `(Opcional) Añadir ${catalyst.name} solo si ya lo tienes o compensa su precio`
            : `Rematar calidad al 20% con ${catalyst.name} (opcional según precio)`,
      currencyUsed:
        budgetTier === 'minmax'
          ? `${catalyst.name} + Divine Orb`
          : `${catalyst.name} (opcional)`,
      omenUsed: budgetTier === 'minmax' ? 'Omen of Sanctification' : undefined,
      expectedMod:
        budgetTier === 'minmax'
          ? `Calidad ${catalyst.enhances} + rolls 0.78×–1.22× (Sanctified)`
          : `20% calidad potenciando ${catalyst.enhances}`,
      probability: budgetTier === 'minmax' ? 50 : 100,
      estimatedAttempts: 1,
      notes:
        budgetTier === 'minmax'
          ? 'Omen of Sanctification + Divine Orb multiplica cada mod entre 0.78× y 1.22× y lo deja PERMANENTEMENTE bloqueado (sin más craft ni anoint). Alternativa de alto riesgo: Vaal Orb.'
          : `${catalyst.name} potencia hasta un 20% todos los mods de ${catalyst.enhances}, pero en presupuesto bajo/medio revisa primero su precio en el Currency Exchange (a veces vale más que el propio anillo).`,
    });
  } else {
    pushStep({
      phase: 'finish',
      action:
        budgetTier === 'minmax'
          ? `Engarzar ${runeChoice.currency} y (opcional) Santificar o Corromper`
          : `Engarzar ${runeChoice.currency}`,
      currencyUsed:
        budgetTier === 'minmax' ? `${runeChoice.currency} + Divine Orb` : runeChoice.currency,
      omenUsed: budgetTier === 'minmax' ? 'Omen of Sanctification' : undefined,
      expectedMod: runeChoice.description,
      probability: budgetTier === 'minmax' ? 50 : 100,
      estimatedAttempts: 1,
      notes:
        budgetTier === 'minmax'
          ? 'Engarza runas/Soul Cores ANTES de usar Omen of Sanctification + Divine Orb (0.78×–1.22×) o Vaal Orb, porque ambos bloquean el objeto permanentemente.'
          : 'Usa las runas exactas para cuadrar resistencias elementales y liberar sufijos para Chaos Resistance.',
    });
  }

  const expectedTotalAttempts = steps
    .filter((s) => s.phase !== 'base' && s.phase !== 'finish' && s.phase !== 'anoint')
    .reduce((acc, s) => acc + s.estimatedAttempts, 0);

  const alternativeTips: string[] = [
    budgetTier === 'basic'
      ? 'Modo Básico: usa solo currency común (Orb of Transmutation, Orb of Augmentation, Regal Orb, Exalted Orb). Quédate con cualquier pieza con 2–3 stats útiles que mejore tu equipo actual.'
      : budgetTier === 'minmax'
        ? `Modo Min-max: combina Fracturing Orb, Omen of Homogenising Exaltation / Omen of Catalysing Exaltation, ${abyssBone.name} (+ Omen of Light para limpiar) y remate con Omen of Sanctification + Divine Orb.`
        : `Modo Intermedio: reserva Greater Essences para mods con prob. < 25%, remata con ${abyssBone.name} en el Well of Souls y guarda Omen of Light para rescatar un mod Profanado malo.`,
  ];

  if (budgetTier !== 'basic') {
    alternativeTips.push(
      'Recombinator (alternativa): si consigues dos bases distintas con 1–2 afijos T1 limpios cada una (o un craft fallido con un buen mod), puedes fusionarlas en el Recombinator para rescatar ambos.'
    );
  }
  if (desiredDefs.some((d) => d.statKey === 'chaos_resistance')) {
    alternativeTips.push(
      'Chaos Resistance tiene weight bajo (250 en T1). En anillos prioriza base Amethyst Ring o garantiza el sufijo con Greater Essence of Ruin.'
    );
  }
  if (desiredDefs.some((d) => d.statKey === 'movement_speed_pct')) {
    alternativeTips.push(
      'Para 35% Movement Speed en botas necesitas mínimo iLvl 82 (weight 350). No existe Essence de Movement Speed en PoE2: tira Orb of Transmutation/Augmentation o compra la base mágica ya con MS.'
    );
  }
  if (expectedTotalAttempts >= 18) {
    alternativeTips.push(
      `Este craft requiere ~${expectedTotalAttempts} pasos/intentos estimados: compara antes en PoE2 Trade2 si ya hay una pieza hecha o una base Fractured más barata.`
    );
  }

  return {
    targetSlot,
    targetBase: baseItem.name,
    targetItemClass: baseItem.itemClass,
    budgetTier,
    requiredIlvl: minRequiredForTargets,
    optimalIlvl,
    desiredAffixes: desiredDefs.map(formatAffixLabel),
    desiredAffixIds: desiredDefs.map((d) => d.id),
    totalPrefixWeight,
    totalSuffixWeight,
    desiredPrefixProbability,
    desiredSuffixProbability,
    expectedTotalAttempts,
    ilvlAnalysis,
    affixPool,
    steps,
    alternativeTips,
    tradeBaseUrl: buildNormalBaseTradeUrl(targetSlot, baseItem.name, chosenIlvl, league),
  };
}

/**
 * Backwards-compatible helper stub signature.
 */
export function generateCraftingPlanStub(
  targetSlot: EquipmentSlot,
  targetBase: string
): CraftingPlan {
  return {
    targetSlot,
    targetBase,
    requiredIlvl: 82,
    desiredAffixes: [],
    steps: [],
  };
}
