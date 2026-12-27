import type { CharacterBuild } from '@/types/build';
import type {
  AppliedEquipmentDiff,
  AppliedNodeChange,
  AppliedSkillDiff,
} from './buildPatcher';
import { resolveRealPoE2SupportGem } from '../gems/gemIcons';

export interface DpsBreakdownItem {
  category: 'equipment' | 'gems' | 'tree';
  label: string;
  deltaPct: number;
}

export interface DpsImpactEstimate {
  currentDps: number;
  estimatedDps: number;
  deltaDps: number;
  deltaPct: number;
  trend: 'up' | 'down' | 'neutral';
  breakdown: DpsBreakdownItem[];
}

/**
 * Relative offensive multiplier weight per PoE2 support gem (percentage impact on a 5-link main skill).
 * Defensive/utility supports contribute 0% direct sheet DPS.
 */
function supportGemDpsScorePct(rawName: string): number {
  const canonical = resolveRealPoE2SupportGem(rawName).canonicalName.toLowerCase();

  if (canonical.includes('supercritical')) return 12;
  if (canonical.includes('pinpoint critical')) return 9;
  if (canonical.includes('elemental armament')) return 11;
  if (canonical.includes('primal armament')) return 11;
  if (canonical.includes('heightened charges')) return 6;
  if (canonical.includes('rageforged')) return 10;
  if (canonical.includes('rakiata')) return 9;
  if (canonical.includes('ice bite')) return 8;
  if (canonical.includes('twofold')) return 7;
  if (canonical.includes('elemental focus')) return 11;
  if (canonical.includes('martial tempo') || canonical.includes('rapid attacks')) return 9;
  if (canonical.includes('close combat') || canonical.includes('heft')) return 9;
  if (canonical.includes('concentrated effect')) return 12;
  if (canonical.includes('ambush') || canonical.includes('inevitable critical')) return 8;
  if (canonical.includes('cold infusion') || canonical.includes('fire infusion') || canonical.includes('lightning infusion')) return 7;
  if (canonical.includes('chaos infusion') || canonical.includes('execute')) return 7;
  if (canonical.includes('magnified effect') || canonical.includes('fork') || canonical.includes('scattershot')) return 5;
  if (
    canonical.includes('chaos resistance') ||
    canonical.includes('life') ||
    canonical.includes('blind') ||
    canonical.includes('knockback') ||
    canonical.includes('mobility') ||
    canonical.includes('clarity')
  ) {
    return 0;
  }
  if (/crit|damage|attack|speed|elemental|cold|fire|lightning|chaos|phys|penetr|exposure|bleed|poison|ignite|freeze|shock/.test(canonical)) {
    return 6;
  }
  return 0;
}

/**
 * Estimates relative % DPS impact of a single item mod or passive node stat line.
 */
function parseOffensiveStatDeltaPct(text: string): number {
  const lower = text.toLowerCase();
  const numMatch = text.match(/([+-]?\d+(?:\.\d+)?)/);
  const val = numMatch ? Math.abs(Number(numMatch[1])) : 0;
  if (!Number.isFinite(val) || val === 0) return 0;

  if (/critical\s+(?:hit\s+)?(?:damage|bonus)|crit\s+damage/.test(lower)) {
    return val * 0.14;
  }
  if (/critical\s+(?:hit\s+)?chance|crit\s+chance/.test(lower)) {
    return val * 0.18;
  }
  if (/attack\s+speed|cast\s+speed/.test(lower)) {
    return val * 0.35;
  }
  if (/level\s+of\s+(?:all\s+)?(?:melee|attack|spell|projectile|fire|cold|lightning|chaos)/.test(lower)) {
    return val * 8;
  }
  if (/adds?\s+\d+\s+to\s+\d+\s+(?:physical|fire|cold|lightning|chaos)\s+damage/.test(lower)) {
    const rangeMatch = text.match(/(\d+)\s+to\s+(\d+)/i);
    if (rangeMatch) {
      const avg = (Number(rangeMatch[1]) + Number(rangeMatch[2])) / 2;
      return Math.min(12, avg * 0.12);
    }
    return 2.5;
  }
  if (/(?:increased|more)\s+(?:attack|spell|elemental|physical|cold|fire|lightning|chaos|projectile|melee|area)\s+damage/.test(lower)) {
    return val * 0.12;
  }
  if (/penetrates?\s+\d+%/.test(lower)) {
    return val * 0.16;
  }
  if (/damage\s+with\s+attacks|weapon\s+damage/.test(lower)) {
    return val * 0.14;
  }
  return 0;
}

/**
 * Computes a deterministic, grounded DPS before → after estimate based on the
 * exact equipment diffs, support gem swaps, and passive tree node changes proposed by the AI.
 */
export function estimateBuildDpsImpact(params: {
  build: CharacterBuild;
  equipmentDiffs: Array<{ label: string; diff: AppliedEquipmentDiff | undefined }>;
  skillDiffs: Array<{ label: string; diff: AppliedSkillDiff | undefined }>;
  addedNodes: AppliedNodeChange[];
  removedNodes: AppliedNodeChange[];
}): DpsImpactEstimate {
  const { build, equipmentDiffs, skillDiffs, addedNodes, removedNodes } = params;
  const importedDps = Math.max(0, Math.round(build.computedStats.dpsEstimate || 0));
  const currentDps = importedDps > 0 ? importedDps : estimateBaselineDpsFromBuild(build);
  const breakdown: DpsBreakdownItem[] = [];

  // 1. Equipment diffs
  let equipmentPct = 0;
  for (const { diff } of equipmentDiffs) {
    if (!diff) continue;
    let slotDelta = 0;
    for (const mod of [...diff.addedPrefixes, ...diff.addedSuffixes]) {
      slotDelta += parseOffensiveStatDeltaPct(mod);
    }
    for (const mod of [...diff.removedPrefixes, ...diff.removedSuffixes]) {
      slotDelta -= parseOffensiveStatDeltaPct(mod);
    }
    // Check rune swaps
    for (const r of diff.addedRunes) {
      if (/iron rune|physical|elemental|fire|cold|lightning|attack/i.test(r)) slotDelta += 2.2;
    }
    for (const r of diff.removedRunes) {
      if (/iron rune|physical|elemental|fire|cold|lightning|attack/i.test(r)) slotDelta -= 2.2;
    }
    // Note tier upgrades like T4 -> T2 on offensive prefixes
    if (slotDelta === 0 && diff.addedPrefixes.some((m) => /^T2:/i.test(m))) {
      slotDelta += 1.5;
    }
    equipmentPct += slotDelta;
  }

  equipmentPct = Math.round(equipmentPct * 10) / 10;
  if (Math.abs(equipmentPct) >= 0.1) {
    breakdown.push({
      category: 'equipment',
      label: 'Equipo',
      deltaPct: equipmentPct,
    });
  }

  // 2. Skill / support gem diffs
  let gemsPct = 0;
  for (const { diff } of skillDiffs) {
    if (!diff) continue;
    const isMainSkill =
      build.skills[0]?.name.toLowerCase() === diff.skillName.toLowerCase();
    const skillWeight = isMainSkill ? 1.0 : 0.35;

    let skillDelta = (diff.afterLevel - diff.beforeLevel) * 7.5;
    if (
      typeof diff.beforeQuality === 'number' &&
      typeof diff.afterQuality === 'number' &&
      diff.afterQuality > diff.beforeQuality
    ) {
      skillDelta += (diff.afterQuality - diff.beforeQuality) * 0.35;
    }
    for (const added of diff.addedSupports) {
      skillDelta += supportGemDpsScorePct(added);
    }
    for (const removed of diff.removedSupports) {
      skillDelta -= supportGemDpsScorePct(removed);
    }
    gemsPct += skillDelta * skillWeight;
  }

  gemsPct = Math.round(gemsPct * 10) / 10;
  if (Math.abs(gemsPct) >= 0.1) {
    breakdown.push({
      category: 'gems',
      label: 'Gemas / soportes',
      deltaPct: gemsPct,
    });
  }

  // 3. Passive tree node diffs (added − removed)
  let treePct = 0;
  for (const node of addedNodes) {
    for (const stat of node.stats) {
      treePct += parseOffensiveStatDeltaPct(stat);
    }
  }
  for (const node of removedNodes) {
    for (const stat of node.stats) {
      treePct -= parseOffensiveStatDeltaPct(stat);
    }
  }

  treePct = Math.round(treePct * 10) / 10;
  if (Math.abs(treePct) >= 0.1) {
    breakdown.push({
      category: 'tree',
      label: 'Árbol de pasivas',
      deltaPct: treePct,
    });
  }

  const totalPct = Math.round((equipmentPct + gemsPct + treePct) * 10) / 10;
  const boundedPct = Math.max(-60, Math.min(180, totalPct));
  const estimatedDps = Math.max(0, Math.round(currentDps * (1 + boundedPct / 100)));
  const deltaDps = estimatedDps - currentDps;
  const trend: DpsImpactEstimate['trend'] =
    boundedPct > 0.4 ? 'up' : boundedPct < -0.4 ? 'down' : 'neutral';

  return {
    currentDps,
    estimatedDps,
    deltaDps,
    deltaPct: boundedPct,
    trend,
    breakdown,
  };
}

export interface SkillDpsEntry {
  dps: number;
  source: 'pob2' | 'imported' | 'estimated';
}

const NON_DAMAGE_SKILL_PATTERN =
  /\b(herald of|blink|cast on|wind dancer|ghost dance|charge infusion|combat frenzy|grim feast|scavenged plating|lingering illusion|withering presence|berserk|overwhelming presence|time of need|clarity|precision|vitality|determination|grace|discipline|aura|banner|portal|war banner|temporal chains|despair|flammability|frostbite|conductivity|mark|sigil|curse|rallying cry|seismic cry|infernal cry|parry)\b/i;

/**
 * Grounded local DPS fallback when neither PoB2 Headless nor the imported XML
 * provides a non-zero `CombinedDPS` / `FullDPS` (for example, when a Mark/utility
 * skill was selected as Main Skill in PoB2 before saving).
 */
export function estimateBaselineDpsFromBuild(build: CharacterBuild): number {
  const level = Math.max(1, build.level || 1);
  const ext = build.computedStats.extendedStats;

  // Prefer PoB2's own calculated AverageDamage * Speed if present
  if (ext?.AverageDamage && ext.AverageDamage > 0 && ext.Speed && ext.Speed > 0) {
    return Math.round(ext.AverageDamage * ext.Speed);
  }

  let flatDamage = 35 + level * 1.35;
  let increasedPct = Math.min(260, level * 2.4);
  let extraAsElemPct = 0;
  let attackSpeedPct = 0;
  let critChancePct = ext?.CritChance && ext.CritChance > 0 ? ext.CritChance : 10;
  let critBonusPct = ext?.CritMultiplier && ext.CritMultiplier > 0 ? ext.CritMultiplier - 100 : 100;

  for (const item of Object.values(build.equipment)) {
    if (!item) continue;
    const mods = [...item.implicits, ...item.prefixes, ...item.suffixes];
    for (const mod of mods) {
      const text = mod.text;
      const lower = text.toLowerCase();

      // e.g. "Hits with this Weapon have 2 to 6 Added Cold Damage per Player Level"
      const perLvMatch = text.match(
        /(\d+)\s+to\s+(\d+)\s+added\s+(?:physical|fire|cold|lightning|chaos)\s+damage\s+per\s+(?:player\s+)?level/i
      );
      if (perLvMatch) {
        const avgPerLv = (Number(perLvMatch[1]) + Number(perLvMatch[2])) / 2;
        flatDamage += avgPerLv * level;
        continue;
      }

      // e.g. "Adds 15 to 28 Cold Damage"
      const flatMatch = text.match(
        /adds?\s+(\d+)\s+to\s+(\d+)\s+(?:physical|fire|cold|lightning|chaos)\s+damage/i
      );
      if (flatMatch) {
        flatDamage += (Number(flatMatch[1]) + Number(flatMatch[2])) / 2;
        continue;
      }

      // e.g. "Gain 5% of Damage as Extra Damage of all Elements"
      const extraMatch = text.match(/gain\s+(\d+(?:\.\d+)?)%\s+of\s+damage\s+as\s+extra/i);
      if (extraMatch) {
        extraAsElemPct += lower.includes('all elements')
          ? Number(extraMatch[1]) * 3
          : Number(extraMatch[1]);
        continue;
      }

      // Increased elemental / attack / physical / spell damage
      const incMatch = text.match(
        /(\d+(?:\.\d+)?)%\s+increased\s+(?:elemental|physical|attack|spell|cold|fire|lightning|chaos|melee|projectile|area)\s+damage/i
      );
      if (incMatch) {
        increasedPct += Number(incMatch[1]);
        continue;
      }

      const speedMatch = text.match(/(\d+(?:\.\d+)?)%\s+increased\s+(?:attack|cast)\s+speed/i);
      if (speedMatch) {
        attackSpeedPct += Number(speedMatch[1]);
        continue;
      }

      const critMatch = text.match(/\+?(\d+(?:\.\d+)?)%\s+to\s+critical\s+(?:hit|strike)\s+chance/i);
      if (critMatch) {
        critChancePct += Number(critMatch[1]);
        continue;
      }

      const critMultMatch = text.match(
        /\+?(\d+(?:\.\d+)?)%\s+to\s+critical\s+(?:damage|strike)\s+(?:bonus|multiplier)/i
      );
      if (critMultMatch) {
        critBonusPct += Number(critMultMatch[1]);
      }
    }
  }

  // Pick strongest damaging skill to anchor the estimate
  let bestSkillMult = 1;
  let foundDamageSkill = false;
  for (const skill of build.skills) {
    if (NON_DAMAGE_SKILL_PATTERN.test(skill.name)) continue;
    foundDamageSkill = true;
    const supportBonusPct = skill.supports.reduce(
      (sum, sup) => sum + supportGemDpsScorePct(sup),
      0
    );
    const levelFactor = Math.max(0.45, 1 + (skill.level - 18) * 0.08);
    const qualityFactor = 1 + (skill.quality ?? 0) * 0.0035;
    // Scale baseline by ~18x to represent PoE2 endgame base skill damage coefficient at Lv 18–20
    const mult = (1 + supportBonusPct / 100) * levelFactor * qualityFactor * (1 + skill.supports.length * 0.14);
    if (mult > bestSkillMult) bestSkillMult = mult;
  }

  if (!foundDamageSkill && build.skills.length > 0) return 0;

  const baseAps = ext?.Speed && ext.Speed > 0 ? ext.Speed : 1.35;
  const effectiveAps = baseAps * (1 + attackSpeedPct / 100);
  const effectiveCritChance = Math.min(1, Math.max(0.05, critChancePct / 100));
  const critFactor = 1 + effectiveCritChance * Math.max(0.5, critBonusPct / 100);
  const damageFactor = (1 + increasedPct / 100) * (1 + extraAsElemPct / 100);

  // Calibrated scaling factor for PoE2 sheet DPS approximation
  const rawDps = flatDamage * damageFactor * effectiveAps * critFactor * bestSkillMult * 4.2;
  return Math.max(0, Math.round(rawDps));
}

/**
 * Returns per-skill DPS entries using authoritative `skill.dps` / `pob2Result` when available,
 * and otherwise deriving a consistent local estimate from the build's main DPS, gem level,
 * and linked offensive support gems.
 */
export function estimateSkillDpsMap(
  build: CharacterBuild,
  pob2SkillDps?: Record<string, number> | null
): Record<string, SkillDpsEntry> {
  const result: Record<string, SkillDpsEntry> = {};
  const importedTotal = Math.max(0, Math.round(build.computedStats.dpsEstimate || 0));
  const baseTotal = importedTotal > 0 ? importedTotal : estimateBaselineDpsFromBuild(build);

  // Score each skill to determine which is the primary DPS skill for relative scaling
  const scores = build.skills.map((skill) => {
    const isUtility = NON_DAMAGE_SKILL_PATTERN.test(skill.name);
    const supportBonus = skill.supports.reduce(
      (sum, sup) => sum + supportGemDpsScorePct(sup),
      0
    );
    const levelFactor = Math.max(0.35, 1 + (skill.level - 18) * 0.08);
    const rawWeight = isUtility ? 0 : Math.max(10, (100 + supportBonus * 1.4) * levelFactor);
    return { skill, rawWeight, isUtility };
  });

  const maxWeight = Math.max(
    1,
    ...scores.map((s) => s.rawWeight)
  );

  const normalizedPobMap = new Map<string, number>();
  if (pob2SkillDps) {
    for (const [k, v] of Object.entries(pob2SkillDps)) {
      if (typeof v === 'number' && v > 0) {
        normalizedPobMap.set(k.trim().toLowerCase(), v);
      }
    }
  }

  for (const { skill, rawWeight, isUtility } of scores) {
    const skillLower = skill.name.trim().toLowerCase();
    let pobVal = pob2SkillDps?.[skill.name] ?? normalizedPobMap.get(skillLower);
    if (!pobVal && normalizedPobMap.size > 0) {
      for (const [k, v] of normalizedPobMap.entries()) {
        if (k.includes(skillLower) || skillLower.includes(k)) {
          pobVal = v;
          break;
        }
      }
    }
    if (typeof pobVal === 'number' && pobVal > 0 && !isUtility) {
      result[skill.name] = { dps: Math.round(pobVal), source: 'pob2' };
      continue;
    }

    if (typeof skill.dps === 'number' && skill.dps > 0) {
      result[skill.name] = {
        dps: Math.round(skill.dps),
        source: skill.dpsSource ?? 'imported',
      };
      continue;
    }

    if (isUtility || baseTotal <= 0) {
      result[skill.name] = { dps: 0, source: 'estimated' };
      continue;
    }

    // Scale relative to main DPS skill (primary skill matches build.computedStats.dpsEstimate)
    const ratio = Math.min(1, Math.max(0.08, rawWeight / maxWeight));
    const secondaryDamp = ratio >= 0.99 ? 1 : 0.72;
    result[skill.name] = {
      dps: Math.round(baseTotal * ratio * secondaryDamp),
      source: 'estimated',
    };
  }

  return result;
}

export interface SkillDpsEvolution {
  currentDps: number;
  estimatedDps: number;
  deltaDps: number;
  deltaPct: number;
  trend: 'up' | 'down' | 'neutral';
  source: SkillDpsEntry['source'];
}

/**
 * Computes the individual before → after DPS evolution of a single skill gem
 * from its proposed support swap, level increase, and/or known quality upgrade.
 * Returns `null` for utility/buff skills or when no baseline DPS is available.
 */
export function estimateSkillDpsDelta(params: {
  build: CharacterBuild;
  skillName: string | undefined;
  diff: AppliedSkillDiff | undefined;
  skillDpsMap: Record<string, SkillDpsEntry>;
}): SkillDpsEvolution | null {
  const { skillName, diff, skillDpsMap } = params;
  if (!skillName || !diff) return null;

  const entry = skillDpsMap[skillName];
  if (!entry || entry.dps <= 0) return null;

  const currentDps = entry.dps;
  let deltaPct = (diff.afterLevel - diff.beforeLevel) * 7.5;

  if (
    typeof diff.beforeQuality === 'number' &&
    typeof diff.afterQuality === 'number' &&
    diff.afterQuality > diff.beforeQuality
  ) {
    deltaPct += (diff.afterQuality - diff.beforeQuality) * 0.35;
  }

  for (const added of diff.addedSupports) {
    deltaPct += supportGemDpsScorePct(added);
  }
  for (const removed of diff.removedSupports) {
    deltaPct -= supportGemDpsScorePct(removed);
  }

  const roundedPct = Math.round(deltaPct * 10) / 10;
  const boundedPct = Math.max(-60, Math.min(180, roundedPct));
  const estimatedDps = Math.max(0, Math.round(currentDps * (1 + boundedPct / 100)));
  const deltaDps = estimatedDps - currentDps;
  const trend: SkillDpsEvolution['trend'] =
    boundedPct > 0.4 ? 'up' : boundedPct < -0.4 ? 'down' : 'neutral';

  return {
    currentDps,
    estimatedDps,
    deltaDps,
    deltaPct: boundedPct,
    trend,
    source: entry.source,
  };
}
