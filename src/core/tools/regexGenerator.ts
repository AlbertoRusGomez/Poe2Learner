import type { CharacterBuild } from '../../types/build';

export interface RegexOption {
  id: string;
  label: string;
  token: string;
  category: 'danger' | 'good' | 'gear';
  hint?: string;
}

export const POE2_SEARCH_MAX_CHARS = 250;

export const WAYSTONE_DANGER_MODS: RegexOption[] = [
  { id: 'temp_chains', label: 'Temporal Chains', token: 'temp', category: 'danger', hint: 'Reduce velocidad de acción' },
  { id: 'ele_weakness', label: 'Elemental Weakness', token: 'elem.*weak', category: 'danger', hint: 'Baja tus resistencias elementales' },
  { id: 'minus_max_res', label: '-X% Maximum Resistances', token: 'max.*res', category: 'danger', hint: 'Muy peligroso en mapas T15+' },
  { id: 'no_regen', label: 'Cannot Regenerate Life/ES/Mana', token: 'no.*regen|less recov', category: 'danger', hint: 'Rompe sustain de vida/ES/maná' },
  { id: 'no_leech', label: 'Less Leech / Cannot Leech', token: 'leech', category: 'danger', hint: 'Rompe builds con Life/ES Leech' },
  { id: 'ele_pen', label: 'Monsters Penetrate Resistances', token: 'penetr', category: 'danger', hint: 'Picos de daño elemental' },
  { id: 'crit_mods', label: 'Monsters Crit Chance / Bonus', token: 'crit', category: 'danger', hint: 'One-shots por crítico' },
  { id: 'extra_chaos', label: 'Extra Chaos Damage', token: 'as extra chaos', category: 'danger', hint: 'Mortal si Chaos Res < 75%' },
  { id: 'extra_cold', label: 'Extra Cold / Freeze', token: 'extra cold|freeze', category: 'danger' },
  { id: 'extra_fire', label: 'Extra Fire / Ignite', token: 'extra fire|ignite', category: 'danger' },
  { id: 'extra_light', label: 'Extra Lightning / Shock', token: 'extra light|shock', category: 'danger' },
  { id: 'chilled_ground', label: 'Chilled / Burning / Shocked Ground', token: 'ground', category: 'danger' },
  { id: 'monster_speed', label: 'Monster Attack/Cast/Move Speed', token: 'monster.*speed', category: 'danger' },
  { id: 'enfeeble', label: 'Enfeeble / Less Damage', token: 'enfeeb', category: 'danger' },
];

export const WAYSTONE_GOOD_MODS: RegexOption[] = [
  { id: 'rarity', label: 'Item Rarity', token: 'rarity', category: 'good' },
  { id: 'quantity', label: 'Item Quantity', token: 'quantity', category: 'good' },
  { id: 'pack_size', label: 'Pack Size', token: 'pack size', category: 'good' },
  { id: 'waystone_drop', label: 'Waystone Drop Chance', token: 'waystone', category: 'good' },
  { id: 'rare_monsters', label: 'More Rare Monsters', token: 'rare monsters', category: 'good' },
  { id: 'magic_monsters', label: 'More Magic Monsters', token: 'magic monsters', category: 'good' },
  { id: 'gold', label: 'Gold Found', token: 'gold', category: 'good' },
];

export const GEAR_REGEX_MODS: RegexOption[] = [
  { id: 'ms_30_35', label: 'Movement Speed 30–35%', token: '3[05]%.*mov', category: 'gear', hint: 'Botas endgame' },
  { id: 'ms_any', label: 'Cualquier Movement Speed', token: 'movement speed', category: 'gear' },
  { id: 'spirit', label: '+Spirit', token: 'to spirit', category: 'gear', hint: 'Amuleto / Pechera / Cetro' },
  { id: 'skill_levels', label: '+Level to All / Melee / Spell Skills', token: 'to level of all', category: 'gear' },
  { id: 'life', label: 'Maximum Life (90+)', token: '([9][0-9]|1[0-9]{2}).*maximum life', category: 'gear' },
  { id: 'es', label: 'Energy Shield alto', token: 'energy shield', category: 'gear' },
  { id: 'chaos_res', label: 'Chaos Resistance', token: 'chaos res', category: 'gear' },
  { id: 'all_ele_res', label: 'All Elemental Resistances', token: 'all elem.*res', category: 'gear' },
  { id: 'crit_chance', label: 'Critical Hit Chance', token: 'critical hit chance', category: 'gear' },
  { id: 'crit_bonus', label: 'Critical Damage Bonus', token: 'critical damage', category: 'gear' },
  { id: 'attack_speed', label: 'Attack Speed', token: 'attack speed', category: 'gear' },
  { id: 'cast_speed', label: 'Cast Speed', token: 'cast speed', category: 'gear' },
  { id: 'item_rarity', label: 'Item Rarity (MF)', token: 'rarity of items', category: 'gear' },
  { id: 'attributes', label: 'STR / DEX / INT / All Attributes', token: 'all attributes', category: 'gear' },
];

export function buildWaystoneRegex(params: {
  avoidIds: string[];
  keepIds: string[];
  minTier?: number;
  minQuantity?: number;
  minRarity?: number;
  customAvoid?: string;
}): { regex: string; length: number; truncated: boolean } {
  const parts: string[] = [];

  const avoidTokens = WAYSTONE_DANGER_MODS.filter((m) => params.avoidIds.includes(m.id)).map(
    (m) => m.token
  );
  const customClean = (params.customAvoid ?? '').trim();
  if (customClean) {
    avoidTokens.push(customClean.replace(/"/g, ''));
  }
  if (avoidTokens.length > 0) {
    parts.push(`"!${avoidTokens.join('|')}"`);
  }

  const keepTokens = WAYSTONE_GOOD_MODS.filter((m) => params.keepIds.includes(m.id)).map(
    (m) => m.token
  );
  if (keepTokens.length > 0) {
    parts.push(`"${keepTokens.join('|')}"`);
  }

  if (params.minTier && params.minTier >= 2 && params.minTier <= 16) {
    const t = params.minTier;
    if (t >= 10) {
      parts.push(`"waystone tier: (1[${t - 10}-6])"`);
    } else {
      parts.push(`"waystone tier: ([${t}-9]|1[0-6])"`);
    }
  }

  if (params.minQuantity && params.minQuantity >= 10) {
    const tens = Math.floor(params.minQuantity / 10);
    if (tens < 10) {
      parts.push(`"m q.*([${tens}-9]\\d|\\d{3})%"`);
    }
  }
  if (params.minRarity && params.minRarity >= 20) {
    const tens = Math.floor(params.minRarity / 10);
    if (tens < 10) {
      parts.push(`"m r.*([${tens}-9]\\d|\\d{3})%"`);
    }
  }

  const regex = parts.join(' ');
  return {
    regex,
    length: regex.length,
    truncated: regex.length > POE2_SEARCH_MAX_CHARS,
  };
}

export function buildGearRegex(params: {
  selectedIds: string[];
  matchMode: 'any' | 'all';
  customTerm?: string;
}): { regex: string; length: number; truncated: boolean } {
  const tokens = GEAR_REGEX_MODS.filter((m) => params.selectedIds.includes(m.id)).map(
    (m) => m.token
  );
  const custom = (params.customTerm ?? '').trim().replace(/"/g, '');
  if (custom) tokens.push(custom);

  if (tokens.length === 0) {
    return { regex: '', length: 0, truncated: false };
  }

  const regex =
    params.matchMode === 'all'
      ? tokens.map((t) => `"${t}"`).join(' ')
      : `"${tokens.join('|')}"`;

  return {
    regex,
    length: regex.length,
    truncated: regex.length > POE2_SEARCH_MAX_CHARS,
  };
}

/**
 * Auto-selects the most dangerous Waystone mods for the currently loaded build.
 */
export function getRecommendedDangerModsForBuild(
  build: CharacterBuild | null | undefined
): string[] {
  const base = ['temp_chains', 'minus_max_res', 'ele_pen', 'crit_mods'];
  if (!build) return base;

  const res = build.computedStats.resistances;
  if (res.chaos.current < 60) base.push('extra_chaos');
  if (res.fire.overcap < 15 || res.cold.overcap < 15 || res.lightning.overcap < 15) {
    base.push('ele_weakness');
  }
  if (build.computedStats.energyShield > 500 || build.computedStats.life > 1500) {
    base.push('no_regen');
  }

  const hasLeech = Object.values(build.equipment).some((item) =>
    item &&
    [...item.implicits, ...item.prefixes, ...item.suffixes].some((m) =>
      /leech/i.test(m.text)
    )
  );
  if (hasLeech) base.push('no_leech');

  return Array.from(new Set(base));
}

/**
 * Auto-selects useful Vendor/Stash gear regex mods based on the active build's gaps.
 */
export function getRecommendedGearModsForBuild(
  build: CharacterBuild | null | undefined
): string[] {
  const picks = ['ms_30_35', 'skill_levels', 'life'];
  if (!build) return picks;
  if (build.computedStats.resistances.chaos.current < 65) picks.push('chaos_res');
  if (build.computedStats.energyShield > 400) picks.push('es');
  picks.push('spirit');
  return Array.from(new Set(picks));
}
