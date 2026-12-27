import type { BuildComparisonResult, SlotComparisonEntry, StatDelta } from '../../types/analysis';
import {
  EQUIPMENT_SLOTS,
  type ActiveWeaponSet,
  type CharacterBuild,
} from '../../types/build';
import { analyzeBuild } from './buildAnalyzer';

function makeDelta(
  key: string,
  label: string,
  current: number,
  other: number,
  unit?: string
): StatDelta {
  return {
    key,
    label,
    current,
    other,
    delta: other - current,
    unit,
  };
}

/**
 * Compares the active build against a target build (other saved build or pasted JSON).
 * Positive delta means the target build has a higher value than the current build.
 */
export function compareBuilds(
  currentBuild: CharacterBuild,
  otherBuild: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1
): BuildComparisonResult {
  const currentAnalysis = analyzeBuild(currentBuild, weaponSet);
  const otherAnalysis = analyzeBuild(otherBuild, weaponSet);

  const curStats = currentBuild.computedStats;
  const othStats = otherBuild.computedStats;

  const currentEhp = curStats.life + curStats.energyShield;
  const otherEhp = othStats.life + othStats.energyShield;

  const statDeltas: StatDelta[] = [
    makeDelta('dps', 'DPS estimado', curStats.dpsEstimate, othStats.dpsEstimate),
    makeDelta('ehp', 'EHP Pool (Life + ES)', currentEhp, otherEhp),
    makeDelta('life', 'Life', curStats.life, othStats.life),
    makeDelta('es', 'Energy Shield', curStats.energyShield, othStats.energyShield),
    makeDelta('mana', 'Mana', curStats.mana, othStats.mana),
    makeDelta('armour', 'Armour', curStats.armour, othStats.armour),
    makeDelta('evasion', 'Evasion', curStats.evasion, othStats.evasion),
  ];

  const resistanceDeltas: StatDelta[] = [
    makeDelta(
      'fire',
      'Fire Res (uncapped)',
      curStats.resistances.fire.current + curStats.resistances.fire.overcap,
      othStats.resistances.fire.current + othStats.resistances.fire.overcap,
      '%'
    ),
    makeDelta(
      'cold',
      'Cold Res (uncapped)',
      curStats.resistances.cold.current + curStats.resistances.cold.overcap,
      othStats.resistances.cold.current + othStats.resistances.cold.overcap,
      '%'
    ),
    makeDelta(
      'lightning',
      'Lightning Res (uncapped)',
      curStats.resistances.lightning.current + curStats.resistances.lightning.overcap,
      othStats.resistances.lightning.current + othStats.resistances.lightning.overcap,
      '%'
    ),
    makeDelta(
      'chaos',
      'Chaos Res',
      curStats.resistances.chaos.current,
      othStats.resistances.chaos.current,
      '%'
    ),
  ];

  const curBySlot = new Map(currentAnalysis.slots.map((s) => [s.slot, s]));
  const othBySlot = new Map(otherAnalysis.slots.map((s) => [s.slot, s]));

  const slots: SlotComparisonEntry[] = EQUIPMENT_SLOTS.map((slot) => {
    const cur = curBySlot.get(slot);
    const oth = othBySlot.get(slot);
    const currentScore = cur?.score ?? 0;
    const otherScore = oth?.score ?? 0;

    return {
      slot,
      currentItemName: cur?.item?.name ?? null,
      otherItemName: oth?.item?.name ?? null,
      currentRarity: cur?.item?.rarity ?? null,
      otherRarity: oth?.item?.rarity ?? null,
      currentScore,
      otherScore,
      scoreDelta: otherScore - currentScore,
      currentExcluded: cur?.excludedFromAverage ?? false,
      otherExcluded: oth?.excludedFromAverage ?? false,
    };
  });

  const currentPassives = currentBuild.passiveTree.allocatedNodeIds.length;
  const otherPassives = otherBuild.passiveTree.allocatedNodeIds.length;

  return {
    currentBuildName: currentBuild.name,
    otherBuildName: otherBuild.name,
    currentClass: currentBuild.ascendancy ?? currentBuild.class,
    otherClass: otherBuild.ascendancy ?? otherBuild.class,
    currentLevel: currentBuild.level,
    otherLevel: otherBuild.level,
    currentOverallScore: currentAnalysis.overallScore,
    otherOverallScore: otherAnalysis.overallScore,
    overallScoreDelta: otherAnalysis.overallScore - currentAnalysis.overallScore,
    currentPassives,
    otherPassives,
    passivesDelta: otherPassives - currentPassives,
    currentSkills: currentBuild.skills.length,
    otherSkills: otherBuild.skills.length,
    skillsDelta: otherBuild.skills.length - currentBuild.skills.length,
    statDeltas,
    resistanceDeltas,
    slots,
  };
}
