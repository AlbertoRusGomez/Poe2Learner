import type {
  ResistanceContributor,
  ResistanceElement,
  ResistanceReport,
} from '../../types/analysis';
import {
  EQUIPMENT_SLOTS,
  type ActiveWeaponSet,
  type CharacterBuild,
  type CharacterStats,
  type EquipmentSlot,
} from '../../types/build';
import type { EquippedItem, ItemMod, SocketedRune } from '../../types/item';

export const RESISTANCE_CAP = 75;
export const OVERCAP_WARNING_THRESHOLD = 30;

const RESISTANCE_LABELS: Record<ResistanceElement, string> = {
  fire: 'Fire Resistance',
  cold: 'Cold Resistance',
  lightning: 'Lightning Resistance',
  chaos: 'Chaos Resistance',
};

const RESISTANCE_STAT_KEYS: Record<ResistanceElement, readonly string[]> = {
  fire: ['fire_resistance', 'all_elemental_resistances', 'elemental_resistance'],
  cold: ['cold_resistance', 'all_elemental_resistances', 'elemental_resistance'],
  lightning: ['lightning_resistance', 'all_elemental_resistances', 'elemental_resistance'],
  chaos: ['chaos_resistance'],
};

export interface GearContributionSummary {
  flatLife: number;
  flatMana: number;
  flatEs: number;
  movementSpeedPct: number;
  resistances: Record<ResistanceElement, number>;
  resistanceContributors: Record<ResistanceElement, ResistanceContributor[]>;
}

/**
 * Returns whether the build declares a usable third weapon set (e.g. Duelist ascendancy).
 */
export function hasWeaponSet3(build: CharacterBuild | null | undefined): boolean {
  return Boolean(
    build?.weaponSets?.set3 &&
      (build.weaponSets.set3.weapon1 || build.weaponSets.set3.weapon2)
  );
}

/**
 * Resolves the 10 equipment slots for a given weapon set, keeping armour/jewellery shared.
 */
export function getEquipmentForWeaponSet(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1
): Record<EquipmentSlot, EquippedItem | null> {
  if (weaponSet === 1) {
    return build.equipment;
  }
  const override =
    weaponSet === 2 ? build.weaponSets?.set2 : build.weaponSets?.set3;

  return {
    ...build.equipment,
    weapon1: override?.weapon1 ?? null,
    weapon2: override?.weapon2 ?? null,
  };
}

/**
 * Authoritative effective stats for display & analysis.
 * Uses imported computedStats (which already include passive tree & campaign penalties),
 * while gear-level contributions are computed separately by `computeGearContributions`.
 */
export function getEffectiveStats(build: CharacterBuild): CharacterStats {
  return build.computedStats;
}

function parseRuneResistance(rune: SocketedRune, element: ResistanceElement): number {
  const text = rune.effect ?? '';
  if (!text) return 0;

  if (element !== 'chaos') {
    const allMatch = text.match(/([+-]?\d+)\s*%?\s*(?:to\s+)?all\s+elemental\s+resistances?/i);
    if (allMatch) {
      return Number(allMatch[1]) || 0;
    }
  }

  const pattern = new RegExp(`([+-]?\\d+)\\s*%?\\s*(?:to\\s+)?${element}\\s+resistance`, 'i');
  const match = text.match(pattern);
  return match ? Number(match[1]) || 0 : 0;
}

function recordModResistance(
  slot: EquipmentSlot,
  itemName: string,
  mod: ItemMod,
  source: 'affix' | 'implicit',
  totals: Record<ResistanceElement, number>,
  contributors: Record<ResistanceElement, ResistanceContributor[]>
): void {
  const statKey = mod.statKey.toLowerCase();
  const text = mod.text.toLowerCase();

  (Object.keys(RESISTANCE_STAT_KEYS) as ResistanceElement[]).forEach((element) => {
    const matchesKey = RESISTANCE_STAT_KEYS[element].includes(statKey);
    const matchesText =
      !matchesKey &&
      (text.includes(`${element} resistance`) ||
        (element !== 'chaos' && text.includes('all elemental resistances')));

    if (!matchesKey && !matchesText) {
      return;
    }

    const numericValue = Number.isFinite(mod.value) ? mod.value : 0;
    if (numericValue === 0) return;

    totals[element] += numericValue;
    contributors[element].push({
      slot,
      itemName,
      source,
      text: mod.text,
      value: numericValue,
    });
  });
}

/**
 * Aggregates direct stats contributed by equipped gear & socketed runes for the selected weapon set.
 */
export function computeGearContributions(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1
): GearContributionSummary {
  const equipment = getEquipmentForWeaponSet(build, weaponSet);

  const summary: GearContributionSummary = {
    flatLife: 0,
    flatMana: 0,
    flatEs: 0,
    movementSpeedPct: 0,
    resistances: {
      fire: 0,
      cold: 0,
      lightning: 0,
      chaos: 0,
    },
    resistanceContributors: {
      fire: [],
      cold: [],
      lightning: [],
      chaos: [],
    },
  };

  for (const slot of EQUIPMENT_SLOTS) {
    const item = equipment[slot];
    if (!item) continue;

    for (const mod of item.implicits) {
      recordModResistance(
        slot,
        item.name,
        mod,
        'implicit',
        summary.resistances,
        summary.resistanceContributors
      );
    }

    for (const mod of [...item.prefixes, ...item.suffixes]) {
      const key = mod.statKey.toLowerCase();
      if (key === 'flat_life') summary.flatLife += mod.value;
      if (key === 'flat_mana') summary.flatMana += mod.value;
      if (key === 'local_flat_es' || key === 'flat_es') summary.flatEs += mod.value;
      if (key === 'movement_speed_pct') summary.movementSpeedPct += mod.value;

      recordModResistance(
        slot,
        item.name,
        mod,
        'affix',
        summary.resistances,
        summary.resistanceContributors
      );
    }

    for (const rune of item.runes ?? []) {
      const effect = rune.effect ?? '';
      const lifeMatch = effect.match(/([+-]?\d+)\s+to\s+maximum\s+life/i);
      if (lifeMatch) summary.flatLife += Number(lifeMatch[1]) || 0;

      const manaMatch = effect.match(/([+-]?\d+)\s+to\s+maximum\s+mana/i);
      if (manaMatch) summary.flatMana += Number(manaMatch[1]) || 0;

      (Object.keys(RESISTANCE_STAT_KEYS) as ResistanceElement[]).forEach((element) => {
        const resVal = parseRuneResistance(rune, element);
        if (resVal === 0) return;

        summary.resistances[element] += resVal;
        summary.resistanceContributors[element].push({
          slot,
          itemName: item.name,
          source: 'rune',
          text: `${rune.name}: ${rune.effect ?? ''}`.trim(),
          value: resVal,
        });
      });
    }
  }

  return summary;
}

/**
 * Builds structured resistance & overcap reports (>30% flagged as redundant).
 */
export function buildResistanceReports(
  build: CharacterBuild,
  gear: GearContributionSummary
): Record<ResistanceElement, ResistanceReport> {
  const statsRes = build.computedStats.resistances;
  const elements: ResistanceElement[] = ['fire', 'cold', 'lightning', 'chaos'];

  const reports = {} as Record<ResistanceElement, ResistanceReport>;

  for (const element of elements) {
    const stat = statsRes[element];
    const current = stat.current;
    const overcap = Math.max(0, stat.overcap);
    const totalUncapped = current + overcap;
    const gapToCap = Math.max(0, RESISTANCE_CAP - current);
    const excessOverThreshold = Math.max(0, overcap - OVERCAP_WARNING_THRESHOLD);

    let status: ResistanceReport['status'] = 'optimal';
    if (current < RESISTANCE_CAP) {
      status = element === 'chaos' && current >= 35 ? 'uncapped' : current < 45 ? 'critical_low' : 'uncapped';
    } else if (overcap > OVERCAP_WARNING_THRESHOLD) {
      status = 'overcapped';
    }

    const contributors = [...gear.resistanceContributors[element]].sort(
      (a, b) => b.value - a.value
    );

    reports[element] = {
      element,
      label: RESISTANCE_LABELS[element],
      current,
      overcap,
      totalUncapped,
      capTarget: RESISTANCE_CAP,
      overcapThreshold: OVERCAP_WARNING_THRESHOLD,
      gapToCap,
      excessOverThreshold,
      status,
      gearTotal: gear.resistances[element],
      contributors,
    };
  }

  return reports;
}

export interface StatProjectionEntry {
  key: string;
  label: string;
  before: number;
  after: number;
  delta: number;
}

export interface ResistanceProjectionEntry {
  element: ResistanceElement;
  label: string;
  beforeCurrent: number;
  beforeOvercap: number;
  afterCurrent: number;
  afterOvercap: number;
  deltaTotal: number;
}

export interface ProjectedStatsComparison {
  resistances: ResistanceProjectionEntry[];
  vitals: StatProjectionEntry[];
  hasAnyChange: boolean;
}

/**
 * Projects before -> after resistances and core vitals when comparing the current build
 * against a patched proposed build (using real gear/rune/jewel deltas applied on top of
 * the imported computedStats baseline).
 */
export function projectStatsComparison(
  currentBuild: CharacterBuild,
  proposedBuild: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1
): ProjectedStatsComparison {
  const beforeGear = computeGearContributions(currentBuild, weaponSet);
  const afterGear = computeGearContributions(proposedBuild, weaponSet);

  const elements: ResistanceElement[] = ['fire', 'cold', 'lightning', 'chaos'];
  const resistances: ResistanceProjectionEntry[] = elements.map((el) => {
    const baseStat = currentBuild.computedStats.resistances[el];
    const beforeTotal = baseStat.current + Math.max(0, baseStat.overcap);
    const deltaTotal = Math.round(afterGear.resistances[el] - beforeGear.resistances[el]);
    const afterTotal = beforeTotal + deltaTotal;
    const afterCurrent = Math.min(RESISTANCE_CAP, afterTotal);
    const afterOvercap = Math.max(0, afterTotal - RESISTANCE_CAP);
    return {
      element: el,
      label: RESISTANCE_LABELS[el],
      beforeCurrent: baseStat.current,
      beforeOvercap: Math.max(0, baseStat.overcap),
      afterCurrent,
      afterOvercap,
      deltaTotal,
    };
  });

  const deltaLife = Math.round(afterGear.flatLife - beforeGear.flatLife);
  const deltaEs = Math.round(afterGear.flatEs - beforeGear.flatEs);
  const deltaMana = Math.round(afterGear.flatMana - beforeGear.flatMana);
  const deltaMs = Math.round(afterGear.movementSpeedPct - beforeGear.movementSpeedPct);

  const vitals: StatProjectionEntry[] = [
    {
      key: 'life',
      label: 'Vida (Life)',
      before: Math.round(currentBuild.computedStats.life),
      after: Math.round(currentBuild.computedStats.life + deltaLife),
      delta: deltaLife,
    },
    {
      key: 'es',
      label: 'Energy Shield',
      before: Math.round(currentBuild.computedStats.energyShield),
      after: Math.round(currentBuild.computedStats.energyShield + deltaEs),
      delta: deltaEs,
    },
    {
      key: 'mana',
      label: 'Maná',
      before: Math.round(currentBuild.computedStats.mana),
      after: Math.round(currentBuild.computedStats.mana + deltaMana),
      delta: deltaMana,
    },
    {
      key: 'ms',
      label: 'Movement Speed (botas)',
      before: Math.round(beforeGear.movementSpeedPct),
      after: Math.round(afterGear.movementSpeedPct),
      delta: deltaMs,
    },
  ];

  const hasAnyChange =
    resistances.some((r) => r.deltaTotal !== 0) || vitals.some((v) => v.delta !== 0);

  return { resistances, vitals, hasAnyChange };
}
