import type {
  BuildAnalysisSummary,
  ResistanceElement,
  ResistanceReport,
  SlotAnalysis,
  SlotIssue,
  SlotScoreBreakdown,
  UpgradePriority,
} from '../../types/analysis';
import {
  EQUIPMENT_SLOTS,
  type ActiveWeaponSet,
  type CharacterBuild,
  type EquipmentSlot,
} from '../../types/build';
import type { EquippedItem } from '../../types/item';
import {
  buildResistanceReports,
  computeGearContributions,
  getEffectiveStats,
  getEquipmentForWeaponSet,
  hasWeaponSet3,
  OVERCAP_WARNING_THRESHOLD,
} from '../stats/statsCalculator';

const TWO_HAND_PATTERN =
  /\b(two[- ]hand|bow|crossbow|quarterstaff|warstaff|battle\s*staff|staff|stave|longsword|great\s*sword|great\s*blade|great\s*axe|great\s*hammer|maul|halberd|agnar)\b/i;

const ENDGAME_ILVL_OPTIMAL = 81;
const ENDGAME_ILVL_LOW = 75;
const UNIQUE_BASELINE_SCORE = 86;

const SLOT_DISPLAY_NAMES: Record<EquipmentSlot, string> = {
  weapon1: 'Main Hand',
  weapon2: 'Off Hand',
  helm: 'Helmet',
  body: 'Body Armour',
  gloves: 'Gloves',
  boots: 'Boots',
  belt: 'Belt',
  amulet: 'Amulet',
  ring1: 'Ring 1',
  ring2: 'Ring 2',
};

export function isTwoHandedWeapon(item: EquippedItem | null | undefined): boolean {
  if (!item) return false;
  return TWO_HAND_PATTERN.test(item.baseType) || TWO_HAND_PATTERN.test(item.name);
}

export function getDefaultRuneSocketCount(slot: EquipmentSlot): number {
  switch (slot) {
    case 'weapon1':
    case 'weapon2':
    case 'body':
      return 2;
    case 'helm':
    case 'gloves':
    case 'boots':
      return 1;
    default:
      return 0;
  }
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function scoreToPriority(score: number, isEmptyRequired: boolean, isUnique: boolean): UpgradePriority {
  if (isEmptyRequired) return 'critical';
  if (score < 55) return 'critical';
  if (score < 70) return 'high';
  if (score < 80) return 'medium';
  if (score < 88) return isUnique ? 'solid' : 'low';
  return 'solid';
}

function getMaxAffixes(item: EquippedItem): { maxPrefixes: number; maxSuffixes: number } {
  if (item.rarity === 'magic') return { maxPrefixes: 1, maxSuffixes: 1 };
  if (item.rarity === 'normal') return { maxPrefixes: 0, maxSuffixes: 0 };
  return { maxPrefixes: 3, maxSuffixes: 3 };
}

function analyzeSingleSlot(
  slot: EquipmentSlot,
  item: EquippedItem | null,
  resistanceReports: Record<ResistanceElement, ResistanceReport>,
  weapon1Item: EquippedItem | null,
  weaponSet: ActiveWeaponSet
): SlotAnalysis {
  const isWeaponSlot = slot === 'weapon1' || slot === 'weapon2';
  const assignedSet = isWeaponSlot ? weaponSet : undefined;

  const emptyBreakdown: SlotScoreBreakdown = {
    baseScore: 100,
    tierPenalty: 0,
    openAffixPenalty: 0,
    overcapPenalty: 0,
    ilvlPenalty: 0,
    runePenalty: 0,
    slotHeuristicPenalty: 0,
  };

  if (!item) {
    const occupiedBy2H = slot === 'weapon2' && isTwoHandedWeapon(weapon1Item);
    if (occupiedBy2H) {
      return {
        slot,
        weaponSet: assignedSet,
        item: null,
        score: 100,
        tierScore: 100,
        fillScore: 100,
        efficiencyScore: 100,
        avgTier: null,
        openPrefixes: 0,
        openSuffixes: 0,
        filledRunes: 0,
        totalRuneSockets: 0,
        emptyRuneSockets: 0,
        priority: 'solid',
        isUnique: false,
        isTwoHandOccupied: true,
        excludedFromAverage: true,
        issues: [
          {
            kind: 'two_hand_occupied',
            severity: 'info',
            title: 'Ocupado por arma a 2 manos',
            detail: `${weapon1Item?.name ?? 'El arma principal'} ocupa ambas manos en este set, por lo que no se penaliza.`,
            penalty: 0,
          },
        ],
        suggestions: ['No requiere objeto en Off Hand mientras uses un arma de 2 manos.'],
        breakdown: emptyBreakdown,
      };
    }

    return {
      slot,
      weaponSet: assignedSet,
      item: null,
      score: 0,
      tierScore: 0,
      fillScore: 0,
      efficiencyScore: 0,
      avgTier: null,
      openPrefixes: 3,
      openSuffixes: 3,
      filledRunes: 0,
      totalRuneSockets: getDefaultRuneSocketCount(slot),
      emptyRuneSockets: getDefaultRuneSocketCount(slot),
      priority: 'critical',
      isUnique: false,
      isTwoHandOccupied: false,
      excludedFromAverage: false,
      issues: [
        {
          kind: 'empty_slot',
          severity: 'high',
          title: 'Slot vacío',
          detail: `No hay ningún objeto equipado en ${SLOT_DISPLAY_NAMES[slot]}.`,
          penalty: 100,
        },
      ],
      suggestions: [`Equipa o craftea un objeto para ${SLOT_DISPLAY_NAMES[slot]}.`],
      breakdown: { ...emptyBreakdown, baseScore: 0 },
    };
  }

  const issues: SlotIssue[] = [];
  const suggestions: string[] = [];

  const runes = item.runes ?? [];
  const totalRuneSockets = Math.max(
    runes.length,
    item.maxRuneSockets ?? getDefaultRuneSocketCount(slot)
  );
  const emptyRuneSockets = Math.max(0, totalRuneSockets - runes.length);

  let runePenalty = 0;
  if (emptyRuneSockets > 0) {
    runePenalty = Math.min(6, emptyRuneSockets * 3);
    issues.push({
      kind: 'missing_rune',
      severity: 'low',
      title: `${emptyRuneSockets} ${emptyRuneSockets === 1 ? 'runa faltante' : 'runas faltantes'}`,
      detail: `Tienes ${runes.length}/${totalRuneSockets} engarces ocupados en este objeto.`,
      penalty: runePenalty,
    });
    const chaosLow = resistanceReports.chaos.current < 50;
    suggestions.push(
      chaosLow
        ? 'Añade runas en los engarces libres (prioriza resistencia/supervivencia o daño del arma).'
        : 'Rellena los engarces de runa vacíos para ganar stats gratis.'
    );
  }

  // Unique items are evaluated with a fair baseline since their value comes from unique effects,
  // not standard rare prefix/suffix rolls or tiers.
  if (item.rarity === 'unique') {
    const score = clampScore(UNIQUE_BASELINE_SCORE - runePenalty);
    issues.unshift({
      kind: 'unique_item',
      severity: 'info',
      title: 'Objeto Único (sin score de afijos raros)',
      detail:
        'Su valor depende de sus modificadores únicos sinérgicos con la build; solo se evalúan engarces de runa libres.',
      penalty: 0,
    });

    if (emptyRuneSockets === 0) {
      suggestions.push('Único clave bien engarzado. Manténlo salvo que cambies la sinergia de la build.');
    }

    return {
      slot,
      weaponSet: assignedSet,
      item,
      score,
      tierScore: UNIQUE_BASELINE_SCORE,
      fillScore: 100,
      efficiencyScore: clampScore(100 - runePenalty * 3),
      avgTier: null,
      openPrefixes: 0,
      openSuffixes: 0,
      filledRunes: runes.length,
      totalRuneSockets,
      emptyRuneSockets,
      priority: scoreToPriority(score, false, true),
      isUnique: true,
      isTwoHandOccupied: false,
      excludedFromAverage: false,
      issues,
      suggestions,
      breakdown: {
        baseScore: UNIQUE_BASELINE_SCORE,
        tierPenalty: 0,
        openAffixPenalty: 0,
        overcapPenalty: 0,
        ilvlPenalty: 0,
        runePenalty,
        slotHeuristicPenalty: 0,
      },
    };
  }

  // Rare / Magic / Normal scoring
  const affixes = [...item.prefixes, ...item.suffixes];
  const { maxPrefixes, maxSuffixes } = getMaxAffixes(item);
  const openPrefixes = Math.max(0, maxPrefixes - item.prefixes.length);
  const openSuffixes = Math.max(0, maxSuffixes - item.suffixes.length);

  // 1. Tier score (average tier across prefixes & suffixes)
  const validTiers = affixes
    .map((m) => m.tier)
    .filter((t): t is number => Number.isFinite(t) && t > 0);
  const avgTier =
    validTiers.length > 0
      ? Math.round((validTiers.reduce((acc, t) => acc + t, 0) / validTiers.length) * 100) / 100
      : null;

  let tierPenalty = 0;
  if (avgTier !== null && avgTier > 1) {
    tierPenalty = Math.min(55, Math.round((avgTier - 1) * 14));
  } else if (avgTier === null && item.rarity === 'rare') {
    tierPenalty = 25;
  }

  const weakMods = affixes.filter((m) => m.tier >= 4);
  if (weakMods.length > 0) {
    const worstTier = Math.max(...weakMods.map((m) => m.tier));
    issues.push({
      kind: 'low_tier',
      severity: worstTier >= 5 ? 'high' : 'medium',
      title: `${weakMods.length} ${weakMods.length === 1 ? 'afijo de tier bajo' : 'afijos de tier bajo'} (T${worstTier})`,
      detail: weakMods.map((m) => `T${m.tier}: ${m.text}`).join(' · '),
      penalty: tierPenalty,
    });
    suggestions.push(
      `Reemplaza o recraftea ${SLOT_DISPLAY_NAMES[slot]} buscando subir los afijos T${worstTier} hacia T1–T2.`
    );
  }

  // 2. Open affix slots
  const openAffixPenalty = Math.min(30, (openPrefixes + openSuffixes) * 8);
  if (openPrefixes > 0) {
    issues.push({
      kind: 'open_prefix',
      severity: openPrefixes >= 2 ? 'high' : 'medium',
      title: `${openPrefixes} ${openPrefixes === 1 ? 'prefijo libre' : 'prefijos libres'}`,
      detail: `El objeto tiene ${item.prefixes.length}/${maxPrefixes} prefijos. Margen directo para añadir stats.`,
      penalty: openPrefixes * 8,
    });
    suggestions.push(
      `Tienes ${openPrefixes} hueco(s) de prefijo: evalúa un Exalted Orb u Omen antes de reemplazar la pieza.`
    );
  }

  if (openSuffixes > 0) {
    issues.push({
      kind: 'open_suffix',
      severity: openSuffixes >= 2 ? 'high' : 'medium',
      title: `${openSuffixes} ${openSuffixes === 1 ? 'sufijo libre' : 'sufijos libres'}`,
      detail: `El objeto tiene ${item.suffixes.length}/${maxSuffixes} sufijos. Ideal para completar resistencias o atributos.`,
      penalty: openSuffixes * 8,
    });
    const chaosLow = resistanceReports.chaos.current < 50;
    suggestions.push(
      chaosLow
        ? `Aprovecha el sufijo libre para buscar Chaos Resistance (actualmente en ${resistanceReports.chaos.current}%).`
        : `Aprovecha el sufijo libre para añadir crítico, atributo o utilidad con Exalt/Omen.`
    );
  }

  // 3. Redundant / Overcapped resistances (>30%)
  let overcapPenalty = 0;
  const overcappedElements: string[] = [];

  for (const element of ['fire', 'cold', 'lightning'] as const) {
    const report = resistanceReports[element];
    if (report.overcap <= OVERCAP_WARNING_THRESHOLD) continue;

    const itemContribution = report.contributors
      .filter((c) => c.slot === slot && c.source === 'affix')
      .reduce((acc, c) => acc + c.value, 0);

    if (itemContribution <= 0) continue;

    const penaltyForElement = Math.min(8, Math.max(4, Math.round(report.excessOverThreshold / 2) + 3));
    overcapPenalty += penaltyForElement;
    overcappedElements.push(
      `${report.label.replace(' Resistance', '')} +${itemContribution}% (build +${report.overcap}% overcap)`
    );
  }

  overcapPenalty = Math.min(15, overcapPenalty);
  if (overcapPenalty > 0) {
    issues.push({
      kind: 'overcap_res',
      severity: 'medium',
      title: 'Resistencia redundante (overcap > 30%)',
      detail: `${overcappedElements.join(' · ')}. Hay margen para liberar este sufijo.`,
      penalty: overcapPenalty,
    });
    suggestions.push(
      resistanceReports.chaos.current < 50
        ? 'Puedes cambiar esa resistencia sobrante por Chaos Resistance o un sufijo ofensivo.'
        : 'Puedes liberar ese sufijo de resistencia para ganar crítico, velocidad o atributos.'
    );
  }

  // 4. Item level check for crafting ceiling
  let ilvlPenalty = 0;
  if (item.ilvl < ENDGAME_ILVL_LOW) {
    ilvlPenalty = 10;
    issues.push({
      kind: 'low_ilvl',
      severity: 'high',
      title: `iLvl bajo para endgame (i${item.ilvl})`,
      detail: `Con iLvl ${item.ilvl} varios afijos T1 quedan bloqueados. Conviene saltar a una base iLvl ${ENDGAME_ILVL_OPTIMAL}+.`,
      penalty: ilvlPenalty,
    });
    suggestions.push(`Busca una base iLvl 81–82+ antes de invertir currency cara.`);
  } else if (item.ilvl < ENDGAME_ILVL_OPTIMAL) {
    ilvlPenalty = 3;
    issues.push({
      kind: 'low_ilvl',
      severity: 'low',
      title: `iLvl ${item.ilvl} (cerca del tope T1)`,
      detail: `En PoE2, varios afijos T1 de vida, resistencias o velocidad de movimiento requieren iLvl 81–82.`,
      penalty: ilvlPenalty,
    });
  }

  // 5. Slot-specific heuristics (Boots movement speed)
  let slotHeuristicPenalty = 0;
  if (slot === 'boots') {
    const msMod = item.prefixes.find((m) => m.statKey.toLowerCase() === 'movement_speed_pct');
    if (!msMod) {
      slotHeuristicPenalty = 14;
      issues.push({
        kind: 'low_movement_speed',
        severity: 'high',
        title: 'Botas sin velocidad de movimiento',
        detail: 'La velocidad de movimiento en botas es el stat más valioso para mapping y supervivencia.',
        penalty: slotHeuristicPenalty,
      });
      suggestions.push('Prioriza botas con 30–35% increased Movement Speed.');
    } else if (msMod.value < 30) {
      slotHeuristicPenalty = msMod.value <= 20 ? 8 : 4;
      issues.push({
        kind: 'low_movement_speed',
        severity: msMod.value <= 20 ? 'medium' : 'low',
        title: `Velocidad de movimiento mejorable (${msMod.value}%)`,
        detail: `Las botas endgame suelen llevar 30–35% (tienes ${msMod.value}%, T${msMod.tier}).`,
        penalty: slotHeuristicPenalty,
      });
      suggestions.push('Apunta a botas con 30–35% Movement Speed al hacer el próximo upgrade.');
    }
  }

  const totalPenalty =
    tierPenalty + openAffixPenalty + overcapPenalty + ilvlPenalty + runePenalty + slotHeuristicPenalty;
  const score = clampScore(100 - totalPenalty);

  const tierScore = clampScore(100 - tierPenalty * 1.6);
  const fillScore = clampScore(100 - openAffixPenalty * 2.5);
  const efficiencyScore = clampScore(
    100 - (overcapPenalty + ilvlPenalty + runePenalty + slotHeuristicPenalty) * 2.2
  );

  if (suggestions.length === 0) {
    suggestions.push('Pieza sólida con afijos bien rolados. Déjala al final de la cola de mejoras.');
  }

  return {
    slot,
    weaponSet: assignedSet,
    item,
    score,
    tierScore,
    fillScore,
    efficiencyScore,
    avgTier,
    openPrefixes,
    openSuffixes,
    filledRunes: runes.length,
    totalRuneSockets,
    emptyRuneSockets,
    priority: scoreToPriority(score, false, false),
    isUnique: false,
    isTwoHandOccupied: false,
    excludedFromAverage: false,
    issues,
    suggestions,
    breakdown: {
      baseScore: 100,
      tierPenalty,
      openAffixPenalty,
      overcapPenalty,
      ilvlPenalty,
      runePenalty,
      slotHeuristicPenalty,
    },
  };
}

/**
 * Full Phase 2 analysis of a PoE2 build for a selected weapon set.
 * Slots are returned ordered worst → best (lowest score first).
 */
export function analyzeBuild(
  build: CharacterBuild,
  requestedSet: ActiveWeaponSet = 1
): BuildAnalysisSummary {
  const hasSet3 = hasWeaponSet3(build);
  const activeWeaponSet: ActiveWeaponSet = requestedSet === 3 && !hasSet3 ? 1 : requestedSet;
  const equipment = getEquipmentForWeaponSet(build, activeWeaponSet);
  const effectiveStats = getEffectiveStats(build);
  const gear = computeGearContributions(build, activeWeaponSet);
  const resistances = buildResistanceReports(build, gear);

  const slots: SlotAnalysis[] = EQUIPMENT_SLOTS.map((slot) =>
    analyzeSingleSlot(slot, equipment[slot], resistances, equipment.weapon1, activeWeaponSet)
  );

  // Order worst → best; push intentionally excluded 2H offhands to the bottom.
  slots.sort((a, b) => {
    if (a.excludedFromAverage !== b.excludedFromAverage) {
      return a.excludedFromAverage ? 1 : -1;
    }
    if (a.score !== b.score) {
      return a.score - b.score;
    }
    return Number(a.isUnique) - Number(b.isUnique);
  });

  const scoredSlots = slots.filter((s) => !s.excludedFromAverage);
  const overallScore =
    scoredSlots.length > 0
      ? clampScore(scoredSlots.reduce((acc, s) => acc + s.score, 0) / scoredSlots.length)
      : 0;

  let rareCount = 0;
  let magicCount = 0;
  let uniqueCount = 0;
  let emptySlots = 0;
  let totalOpenPrefixes = 0;
  let totalOpenSuffixes = 0;
  let totalEmptyRuneSockets = 0;

  for (const s of scoredSlots) {
    if (!s.item) {
      emptySlots += 1;
      continue;
    }
    if (s.item.rarity === 'rare') rareCount += 1;
    if (s.item.rarity === 'magic') magicCount += 1;
    if (s.item.rarity === 'unique') uniqueCount += 1;
    totalOpenPrefixes += s.openPrefixes;
    totalOpenSuffixes += s.openSuffixes;
    totalEmptyRuneSockets += s.emptyRuneSockets;
  }

  const globalAlerts: SlotIssue[] = [];

  for (const element of ['fire', 'cold', 'lightning'] as const) {
    const rep = resistances[element];
    if (rep.current < rep.capTarget) {
      globalAlerts.push({
        kind: 'uncapped_res',
        severity: 'high',
        title: `${rep.label} sin capear (${rep.current}% / 75%)`,
        detail: `Te faltan ${rep.gapToCap}% para alcanzar el cap elemental estándar.`,
        penalty: 0,
      });
    } else if (rep.overcap > OVERCAP_WARNING_THRESHOLD) {
      globalAlerts.push({
        kind: 'overcap_res',
        severity: 'medium',
        title: `${rep.label} con exceso de overcap (+${rep.overcap}%)`,
        detail: `${rep.excessOverThreshold}% por encima del umbral recomendado (+${OVERCAP_WARNING_THRESHOLD}%). Puedes liberar un sufijo.`,
        penalty: 0,
      });
    }
  }

  if (resistances.chaos.current < 50) {
    globalAlerts.push({
      kind: 'low_chaos_res',
      severity: resistances.chaos.current < 25 ? 'high' : 'medium',
      title: `Chaos Resistance baja (${resistances.chaos.current}%)`,
      detail: `En endgame conviene acercarse a 50–75% (te faltan ${resistances.chaos.gapToCap}% para el cap).`,
      penalty: 0,
    });
  }

  const topPrioritySlots = scoredSlots
    .filter((s) => !s.isUnique && s.score < 85)
    .slice(0, 3)
    .map((s) => s.slot);

  return {
    buildId: build.id,
    buildName: build.name,
    analyzedAt: new Date().toISOString(),
    activeWeaponSet,
    hasSet3,
    overallScore,
    totalEquipped: scoredSlots.filter((s) => s.item !== null).length,
    rareCount,
    magicCount,
    uniqueCount,
    emptySlots,
    totalOpenPrefixes,
    totalOpenSuffixes,
    totalEmptyRuneSockets,
    topPrioritySlots,
    resistances,
    globalAlerts,
    slots,
    effectiveStats,
  };
}
