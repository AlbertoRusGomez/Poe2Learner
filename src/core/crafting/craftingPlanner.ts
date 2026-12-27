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
  return null;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildNormalBaseTradeUrl(
  slot: EquipmentSlot,
  baseName: string,
  minIlvl: number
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
  return `https://www.pathofexile.com/trade2/search/poe2/Standard?q=${encodeURIComponent(
    JSON.stringify(payload)
  )}`;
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

  // Fill up to 3 with Fire/Lightning/Life if missing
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

function recommendedRuneForSlot(slot: EquipmentSlot, build: CharacterBuild | null): string {
  const chaosLow = build ? build.computedStats.resistances.chaos.current < 50 : false;
  if (slot === 'weapon1' || slot === 'weapon2') {
    return 'Iron Rune (+20% daño físico) o Glacial/Storm Rune';
  }
  if (slot === 'body' || slot === 'helm' || slot === 'boots' || slot === 'gloves') {
    return chaosLow
      ? 'Desert/Glacial/Storm Rune para liberar un sufijo de resistencia y meter Chaos Res'
      : 'Iron Rune (+20% defensas) o Body Rune (+25 Life)';
  }
  return 'Las piezas de joyería no llevan engarces de runa.';
}

/**
 * Generates a full mathematical PoE2 crafting plan using exact affix weights,
 * iLvl blocking analysis, and PoE2-native currency steps (Transmute/Augment/Essence -> Regal -> Exalt/Omen).
 */
export function generateCraftingPlan(params: {
  targetSlot: EquipmentSlot;
  baseItem: BaseItemDefinition;
  allAffixes: AffixDefinition[];
  desiredAffixIds: string[];
  chosenIlvl?: number;
  budgetTier?: CraftingBudgetTier;
  build?: CharacterBuild | null;
}): CraftingPlan {
  const {
    targetSlot,
    baseItem,
    allAffixes,
    desiredAffixIds,
    budgetTier = 'balanced',
    build = null,
  } = params;

  const slotAffixes = getApplicableAffixesForSlot(allAffixes, targetSlot);
  const desiredSet = new Set(desiredAffixIds);
  const desiredDefs = slotAffixes.filter((a) => desiredSet.has(a.id));

  const minRequiredForTargets =
    desiredDefs.length > 0
      ? Math.max(...desiredDefs.map((d) => d.minIlvl))
      : Math.max(baseItem.requiredLevel, 80);

  const chosenIlvl = Math.max(
    1,
    Math.min(84, params.chosenIlvl ?? minRequiredForTargets)
  );
  const optimalIlvl = minRequiredForTargets;

  // Build exact weight pool breakdown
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

  // Compute blocking stats at optimalIlvl vs max iLvl 84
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
        ? `iLvl ${chosenIlvl} bloquea ${
            desiredDefs.filter((d) => d.minIlvl > chosenIlvl).length
          } afijo(s) deseado(s). Sube al menos a iLvl ${minRequiredForTargets}.`
        : blockedAtOptimal.length > 0
          ? `Con iLvl ${chosenIlvl} bloqueas ${blockedAtOptimal.length} afijo(s) innecesario(s) (−${blockedDilutionWeight} weight de dilución).`
          : `iLvl ${chosenIlvl} desbloquea todo el pool de afijos para ${baseItem.name}.`,
  };

  // Desired probabilities by pool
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

  const firstMod = desiredDefs[0];
  const secondMod = desiredDefs[1];
  const usedIds = new Set([firstMod?.id, secondMod?.id].filter(Boolean));
  const finishMod =
    desiredDefs[2] ??
    [hardestSuffix, hardestPrefix].find((m) => m && !usedIds.has(m.id));

  const firstModLabel = firstMod
    ? formatAffixLabel(firstMod)
    : '1º mod clave (ej. Vida / MS)';
  const secondModLabel = secondMod
    ? formatAffixLabel(secondMod)
    : '2º mod complementario';
  const finishModLabel = finishMod
    ? formatAffixLabel(finishMod)
    : 'Afijo restante T1–T2';

  const pStep3 = firstMod ? probForAffix(firstMod) : pFallbackTransmute;
  const firstModBlocked = Boolean(firstMod && firstMod.minIlvl > chosenIlvl);

  const pStep4 = secondMod ? probForAffix(secondMod) : 0.25;
  const secondModBlocked = Boolean(secondMod && secondMod.minIlvl > chosenIlvl);
  const step4PoolTotal = secondMod
    ? secondMod.type === 'prefix'
      ? totalPrefixWeight
      : totalSuffixWeight
    : 0;

  // In PoE2, Lesser/Standard/Greater Essences upgrade Magic -> Rare (Step 4), NEVER Normal -> Magic!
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
  const useOmenStep5 = Boolean(
    finishMod &&
      !finishModBlocked &&
      (budgetTier === 'minmax' || (budgetTier === 'balanced' && pStep5 < 0.25))
  );
  const step5Omen = useOmenStep5
    ? finishMod!.type === 'prefix'
      ? 'Omen of Sinistral Exaltation'
      : 'Omen of Dextral Exaltation'
    : undefined;

  const steps: CraftingStep[] = [
    {
      order: 1,
      phase: 'base',
      action: `Conseguir base normal "${baseItem.name}" (iLvl ${chosenIlvl}+)`,
      currencyUsed: 'PoE2 Trade2 / Drop',
      expectedMod: baseItem.implicitText ? `Implícito: ${baseItem.implicitText}` : `Base limpia ${chosenIlvl}+`,
      probability: 100,
      estimatedAttempts: 1,
      notes: ilvlAnalysis.explanation,
    },
    isJewellery
      ? {
          order: 2,
          phase: 'base',
          action: 'Preparar base de joyería (Catalysts opcionales)',
          currencyUsed: 'Catalysts (opcional)',
          expectedMod: 'Base normal lista (sin Scrap ni runas)',
          probability: 100,
          estimatedAttempts: 1,
          notes:
            "La joyería no usa Scrap ni Artificer's Orb: pasa directo al paso mágico. Los Catalysts pueden potenciar afijos al final.",
        }
      : {
          order: 2,
          phase: 'base',
          action:
            budgetTier === 'basic'
              ? 'Subir calidad en base normal (sockets opcionales)'
              : 'Subir calidad y abrir engarces de runa en base normal',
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
              ? '20% Quality lista (añade sockets cuando te salga mejora)'
              : '20% Quality + huecos de runa listos',
          probability: 100,
          estimatedAttempts: 1,
          notes:
            budgetTier === 'basic'
              ? 'Ahorra Artificer’s Orb hasta confirmar que la pieza merece quedarse equipada.'
              : 'En PoE2 conviene preparar calidad/sockets antes de gastar currency rara.',
        },
    {
      order: 3,
      phase: 'magic',
      action: `Tirar Transmute + Augment buscando "${firstModLabel}"`,
      currencyUsed: 'Orb of Transmutation + Orb of Augmentation',
      expectedMod: firstModLabel,
      probability: roundPct(pStep3 * 100),
      estimatedAttempts: firstModBlocked ? 0 : attemptsFor(pStep3),
      notes: firstModBlocked
        ? `"${firstModLabel}" requiere iLvl ${firstMod?.minIlvl}+ y está bloqueado con iLvl ${chosenIlvl}.`
        : /movement speed/i.test(firstModLabel)
          ? `No existe Essence de Movement Speed en PoE2: tira Transmute/Augment sobre bases iLvl ${chosenIlvl}+ o compra directamente la base mágica ya con "${firstModLabel}" en Trade2. Peso ${firstMod?.weight} / pool ${totalPrefixWeight}.`
          : budgetTier === 'basic' && firstMod && pStep3 < 0.2
            ? `Modo básico: prob. natural ${roundPct(pStep3 * 100)}%. Quédate con cualquier tier útil que mejore tu pieza actual.`
            : firstMod
              ? `En PoE2 las Essences suben de Mágico → Raro (paso 4), así que primero asegura el mod clave en mágico. Peso ${firstMod.weight} / pool ${
                  firstMod.type === 'prefix' ? totalPrefixWeight : totalSuffixWeight
                } (${firstMod.type === 'prefix' ? 'prefijo' : 'sufijo'}).`
              : `Probabilidad estimada sobre el pool disponible (${chosenIlvl}).`,
      onFail:
        !firstModBlocked && roundPct(pStep3 * 100) < 100
          ? budgetTier === 'basic'
            ? {
                action:
                  'En PoE2 no existe Orb of Scouring: si el Augment/Transmute no te sirve, vende la base y empieza en una normal limpia.',
                currencyUsed: 'PoE2 Trade2 / Drop',
                returnToStep: 1,
              }
            : {
                action:
                  'Si el otro mod sí es bueno, tira Orb of Annulment para intentar limpiarlo y repite el Augment (si borra el mod bueno, vuelve al paso 1).',
                currencyUsed: 'Orb of Annulment',
                returnToStep: 3,
              }
          : undefined,
    },
    {
      order: 4,
      phase: 'rare',
      action: step4Essence
        ? `Subir a Rare garantizando "${secondModLabel}" con ${step4Essence.name}`
        : useOmenStep4
          ? `Subir a Rare dirigiendo "${secondModLabel}" con Regal Orb + Omen`
          : `Subir a Rare buscando "${secondModLabel}" con Regal Orb`,
      currencyUsed: step4Essence ? step4Essence.name : 'Regal Orb',
      omenUsed: step4Omen,
      expectedMod: secondModLabel,
      probability: step4Essence ? 100 : roundPct(pStep4 * 100),
      estimatedAttempts: secondModBlocked
        ? 0
        : step4Essence
          ? 1
          : attemptsFor(pStep4),
      notes: secondModBlocked
        ? `"${secondModLabel}" requiere iLvl ${secondMod?.minIlvl}+ y está bloqueado con iLvl ${chosenIlvl}.`
        : step4Essence
          ? `Usa ${step4Essence.name} (${step4Essence.note}) sobre el ítem mágico — no necesitas Regal ni Omen. Prob. natural era ${roundPct(
              pStep4 * 100
            )}%, así ahorras ~${attemptsFor(pStep4)} intentos.`
          : useOmenStep4
            ? `Activa ${step4Omen} en tu inventario justo antes de tirar el Regal Orb para forzar que añada un ${
                secondMod?.type === 'prefix' ? 'prefijo' : 'sufijo'
              }. Peso ${secondMod?.weight} / pool ${step4PoolTotal}.`
            : secondMod
              ? `Usa solo Regal Orb (no hay Essence exacta para este afijo o estás en modo Básico). Peso ${secondMod.weight} / pool ${step4PoolTotal} (${
                  secondMod.type === 'prefix' ? 'prefijo' : 'sufijo'
                }).`
              : 'Usa Regal Orb para convertir la base mágica en rara.',
      onFail:
        !useGreaterEssenceStep4 && !secondModBlocked && roundPct(pStep4 * 100) < 100
          ? budgetTier === 'basic'
            ? {
                action:
                  'Si no mejora tu pieza actual, guárdala/véndela y vuelve a empezar en otra base normal limpia (más barato que anular).',
                currencyUsed: 'PoE2 Trade2 / Drop',
                returnToStep: 1,
              }
            : budgetTier === 'minmax'
              ? {
                  action: `Activa ${
                    secondMod?.type === 'prefix'
                      ? 'Omen of Sinistral Annulment'
                      : 'Omen of Dextral Annulment'
                  } + Orb of Annulment para quitar el mod malo protegiendo los demás y repite este paso (si queda mágica, vuelve a tirar Regal).`,
                  currencyUsed: 'Orb of Annulment',
                  omenUsed:
                    secondMod?.type === 'prefix'
                      ? 'Omen of Sinistral Annulment'
                      : 'Omen of Dextral Annulment',
                  returnToStep: 4,
                }
              : {
                  action:
                    'Tira Orb of Annulment para intentar quitar el mod malo y repetir el paso 4 (si elimina el mod bueno, reinicia en el paso 1).',
                  currencyUsed: 'Orb of Annulment',
                  returnToStep: 4,
                }
          : undefined,
    },
    {
      order: 5,
      phase: 'rare',
      action: useOmenStep5
        ? `Añadir "${finishModLabel}" con Exalted Orb + Omen`
        : `Añadir "${finishModLabel}" con Exalted Orb`,
      currencyUsed: 'Exalted Orb',
      omenUsed: step5Omen,
      expectedMod: finishModLabel,
      probability: roundPct(pStep5 * 100),
      estimatedAttempts: finishModBlocked ? 0 : attemptsFor(pStep5),
      notes: finishModBlocked
        ? `"${finishModLabel}" requiere iLvl ${finishMod?.minIlvl}+ y está bloqueado con iLvl ${chosenIlvl}.`
        : useOmenStep5
          ? `Activa ${step5Omen} antes del Exalted Orb. Peso ${finishMod?.weight} / pool ${step5PoolTotal} (${
              finishMod?.type === 'prefix' ? 'prefijo' : 'sufijo'
            }).${
              budgetTier === 'minmax'
                ? ' Para pulir el mod más bajo al final, usa Omen of Whittling + Chaos Orb.'
                : ''
            }`
          : finishMod
            ? `Opción sin Omen (Exalted directo). Peso ${finishMod.weight} / pool ${step5PoolTotal} (${
                finishMod.type === 'prefix' ? 'prefijo' : 'sufijo'
              }).`
            : 'Completa el objeto con Exalted Orb.',
      onFail:
        !finishModBlocked && roundPct(pStep5 * 100) < 100
          ? budgetTier === 'basic'
            ? {
                action:
                  'Si los demás afijos ya mejoran tu equipo, quédatela. Si no, usa un Chaos Orb (si te sobra) o reinicia en otra base limpia.',
                currencyUsed: 'Chaos Orb',
                returnToStep: 5,
              }
            : budgetTier === 'minmax'
              ? {
                  action:
                    'Activa Omen of Whittling + Chaos Orb para sustituir únicamente el mod de menor nivel hasta acertar (o usa Omen of Annulment + Orb of Annulment y repite el Exalt).',
                  currencyUsed: 'Chaos Orb',
                  omenUsed: 'Omen of Whittling',
                  returnToStep: 5,
                }
              : {
                  action:
                    'Si quieres arriesgar para salvarla, tira Orb of Annulment para abrir hueco y repite el paso 5; si borra un mod clave, vuelve al paso 1.',
                  currencyUsed: 'Orb of Annulment',
                  returnToStep: 5,
                }
          : undefined,
    },
    isJewellery
      ? {
          order: 6,
          phase: 'finish',
          action:
            budgetTier === 'basic'
              ? 'Opcional: mejorar calidad con Catalysts si se queda fija'
              : 'Rematar calidad con Catalysts según afijos finales',
          currencyUsed: 'Catalysts de PoE2 (opcional)',
          expectedMod: recommendedRuneForSlot(targetSlot, build),
          probability: 100,
          estimatedAttempts: 1,
          notes:
            'Usa Catalysts acordes a los mods conseguidos (vida, resistencias, daño elemental o atributos) para potenciar hasta un 20%.',
        }
      : {
          order: 6,
          phase: 'finish',
          action: 'Rematar con runas óptimas',
          currencyUsed: 'Runas de PoE2',
          expectedMod: recommendedRuneForSlot(targetSlot, build),
          probability: 100,
          estimatedAttempts: 1,
          notes:
            'Usa las runas para terminar de cuadrar resistencias elementales y liberar sufijos para Chaos Res.',
        },
  ];

  const expectedTotalAttempts = steps
    .filter((s) => s.phase !== 'base' && s.phase !== 'finish')
    .reduce((acc, s) => acc + s.estimatedAttempts, 0);

  const alternativeTips: string[] = [
    budgetTier === 'basic'
      ? 'Modo Básico: usa solo currency común (Transmute, Augment, Regal, Exalted). No persigas T1 perfecto: cualquier pieza con 2–3 stats útiles que mejore tu equipo actual ya compensa.'
      : budgetTier === 'minmax'
        ? 'Modo Min-max: prioriza bases limpias de iLvl alto, Essences para asegurar mods raros y Omens dirigidos (Coronation / Exaltation / Whittling) para no perder slots.'
        : 'Modo Intermedio: reserva Essences / Greater Essences solo para mods con probabilidad natural < 20% y ahorra Omens caros para bases finales.',
  ];
  if (desiredDefs.some((d) => d.statKey === 'chaos_resistance')) {
    alternativeTips.push(
      'Chaos Resistance tiene weight bajo (250 en T1). En anillos prioriza base Amethyst Ring para partir con implícito de caos.'
    );
  }
  if (desiredDefs.some((d) => d.statKey === 'movement_speed_pct')) {
    alternativeTips.push(
      'Para 35% Movement Speed en botas necesitas mínimo iLvl 82 (weight 350). Si buscas presupuesto medio, iLvl 65+ con 30% MS duplica la probabilidad (weight 700).'
    );
  }
  if (expectedTotalAttempts >= 18) {
    alternativeTips.push(
      `Este craft requiere ~${expectedTotalAttempts} pasos/intentos estimados: compara antes en PoE2 Trade2 si ya hay una pieza hecha más barata.`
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
    tradeBaseUrl: buildNormalBaseTradeUrl(targetSlot, baseItem.name, chosenIlvl),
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
