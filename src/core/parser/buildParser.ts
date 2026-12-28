import {
  EQUIPMENT_SLOTS,
  type AttributeChoice,
  type CharacterBuild,
  type CharacterStats,
  type EquipmentSlot,
  type EquippedItem,
  type ItemMod,
  type ItemRarity,
  type JewelRadiusSize,
  type SkillGroup,
  type SocketedJewel,
  type SocketedRune,
  type WeaponSetEquipment,
} from '@/types';

export interface ParseBuildResult {
  build: CharacterBuild;
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeMods(raw: unknown, fallbackPrefix: string): ItemMod[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(isRecord)
    .map((mod, idx) => ({
      id: typeof mod.id === 'string' && mod.id ? mod.id : `${fallbackPrefix}-${idx}`,
      text: typeof mod.text === 'string' ? mod.text : 'Unknown modifier',
      statKey: typeof mod.statKey === 'string' ? mod.statKey : 'unknown',
      tier: toFiniteNumber(mod.tier, 1),
      value: toFiniteNumber(mod.value, 0),
      tags: Array.isArray(mod.tags)
        ? mod.tags.filter((tag): tag is string => typeof tag === 'string')
        : [],
    }));
}

function normalizeItem(raw: unknown, slot: EquipmentSlot): EquippedItem | null {
  if (!isRecord(raw)) {
    return null;
  }

  const rarity = raw.rarity;
  const validRarity =
    rarity === 'normal' || rarity === 'magic' || rarity === 'rare' || rarity === 'unique'
      ? rarity
      : 'rare';

  const icon =
    typeof raw.icon === 'string' && raw.icon.trim().length > 0
      ? raw.icon.trim()
      : undefined;
  const maxRuneSockets =
    typeof raw.maxRuneSockets === 'number' && Number.isFinite(raw.maxRuneSockets)
      ? Math.max(0, Math.min(4, Math.round(raw.maxRuneSockets)))
      : undefined;
  const runes: SocketedRune[] | undefined = Array.isArray(raw.runes)
    ? raw.runes
        .filter(isRecord)
        .filter((r) => typeof r.name === 'string' && r.name.trim().length > 0)
        .map((r) => ({
          name: String(r.name).trim(),
          ...(typeof r.icon === 'string' && r.icon.trim()
            ? { icon: r.icon.trim() }
            : {}),
          ...(typeof r.effect === 'string' && r.effect.trim()
            ? { effect: r.effect.trim() }
            : {}),
        }))
    : undefined;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `item-${slot}-${Date.now()}`,
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Unnamed Item',
    baseType: typeof raw.baseType === 'string' && raw.baseType ? raw.baseType : 'Unknown Base',
    rarity: validRarity,
    ilvl: Math.max(1, Math.round(toFiniteNumber(raw.ilvl, 1))),
    slot,
    ...(icon ? { icon } : {}),
    ...(maxRuneSockets !== undefined ? { maxRuneSockets } : {}),
    ...(runes && runes.length > 0 ? { runes } : {}),
    ...(typeof raw.spirit === 'number' && Number.isFinite(raw.spirit) && raw.spirit > 0
      ? { spirit: Math.round(raw.spirit) }
      : {}),
    ...(Array.isArray(raw.grantedSkills)
      ? {
          grantedSkills: raw.grantedSkills.filter(
            (s): s is string => typeof s === 'string' && s.trim().length > 0
          ),
        }
      : {}),
    implicits: normalizeMods(raw.implicits, `${slot}-imp`),
    prefixes: normalizeMods(raw.prefixes, `${slot}-pre`),
    suffixes: normalizeMods(raw.suffixes, `${slot}-suf`),
  };
}

function normalizeStats(raw: unknown): CharacterStats {
  const stats = isRecord(raw) ? raw : {};
  const res = isRecord(stats.resistances) ? stats.resistances : {};

  const parseRes = (entry: unknown) => {
    const r = isRecord(entry) ? entry : {};
    return {
      current: toFiniteNumber(r.current, 0),
      overcap: toFiniteNumber(r.overcap, 0),
    };
  };

  let extendedStats: Record<string, number> | undefined;
  if (isRecord(stats.extendedStats)) {
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(stats.extendedStats)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        cleaned[k] = v;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      extendedStats = cleaned;
    }
  }

  return {
    life: toFiniteNumber(stats.life, 0),
    energyShield: toFiniteNumber(stats.energyShield, 0),
    mana: toFiniteNumber(stats.mana, 0),
    armour: toFiniteNumber(stats.armour, 0),
    evasion: toFiniteNumber(stats.evasion, 0),
    resistances: {
      fire: parseRes(res.fire),
      cold: parseRes(res.cold),
      lightning: parseRes(res.lightning),
      chaos: parseRes(res.chaos),
    },
    dpsEstimate: toFiniteNumber(stats.dpsEstimate, 0),
    ...(extendedStats ? { extendedStats } : {}),
  };
}

function normalizeSkills(raw: unknown): SkillGroup[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(isRecord)
    .filter((skill) => typeof skill.name === 'string' && skill.name.trim().length > 0)
    .map((skill) => {
      const icon =
        typeof skill.icon === 'string' && skill.icon.trim().length > 0
          ? skill.icon.trim()
          : undefined;

      let supportIcons: Record<string, string> | undefined;
      if (isRecord(skill.supportIcons)) {
        const cleaned: Record<string, string> = {};
        for (const [k, v] of Object.entries(skill.supportIcons)) {
          if (typeof v === 'string' && v.trim().length > 0) {
            cleaned[k] = v.trim();
          }
        }
        if (Object.keys(cleaned).length > 0) {
          supportIcons = cleaned;
        }
      }

      const quality =
        typeof skill.quality === 'number' && Number.isFinite(skill.quality)
          ? Math.max(0, Math.min(20, Math.round(skill.quality)))
          : undefined;

      const dps =
        typeof skill.dps === 'number' && Number.isFinite(skill.dps) && skill.dps > 0
          ? Math.round(skill.dps)
          : undefined;
      const dpsSource =
        skill.dpsSource === 'pob2' ||
        skill.dpsSource === 'imported' ||
        skill.dpsSource === 'estimated'
          ? skill.dpsSource
          : undefined;

      const grantedBySlot =
        typeof skill.grantedBySlot === 'string' &&
        (EQUIPMENT_SLOTS as readonly string[]).includes(skill.grantedBySlot)
          ? (skill.grantedBySlot as EquipmentSlot)
          : undefined;
      const grantedByItem =
        typeof skill.grantedByItem === 'string' && skill.grantedByItem.trim().length > 0
          ? skill.grantedByItem.trim()
          : undefined;
      const isSpiritSkill =
        typeof skill.isSpiritSkill === 'boolean' ? skill.isSpiritSkill : undefined;

      return {
        name: String(skill.name),
        level: Math.max(1, Math.round(toFiniteNumber(skill.level, 1))),
        ...(quality !== undefined ? { quality } : {}),
        ...(icon ? { icon } : {}),
        supports: Array.isArray(skill.supports)
          ? skill.supports.filter((s): s is string => typeof s === 'string')
          : [],
        ...(supportIcons ? { supportIcons } : {}),
        ...(dps !== undefined ? { dps } : {}),
        ...(dpsSource ? { dpsSource } : {}),
        ...(grantedBySlot ? { grantedBySlot } : {}),
        ...(grantedByItem ? { grantedByItem } : {}),
        ...(isSpiritSkill !== undefined ? { isSpiritSkill } : {}),
      };
    });
}

/**
 * Validates and normalizes a pasted JSON string into a CharacterBuild contract.
 * Throws a descriptive error if the JSON cannot be parsed or lacks core identity fields.
 */
export function parseBuildJson(jsonInput: string): ParseBuildResult {
  const trimmed = jsonInput.trim();
  if (!trimmed) {
    throw new Error('Paste a valid PoE2 build JSON before importing.');
  }

  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid syntax';
    throw new Error(`Invalid JSON syntax: ${detail}`);
  }

  if (!isRecord(raw)) {
    throw new Error('Build JSON root must be a JSON object.');
  }

  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error('Missing required field: "name" (character name).');
  }

  if (typeof raw.class !== 'string' || !raw.class.trim()) {
    throw new Error('Missing required field: "class" (character class).');
  }

  const warnings: string[] = [];

  const rawEquipment = isRecord(raw.equipment) ? raw.equipment : {};
  if (!isRecord(raw.equipment)) {
    warnings.push('No equipment object found; initialized all slots as empty.');
  }

  const equipment = {} as Record<EquipmentSlot, EquippedItem | null>;
  for (const slot of EQUIPMENT_SLOTS) {
    equipment[slot] = normalizeItem(rawEquipment[slot], slot);
  }

  const parseWeaponSet = (rawSet: unknown): WeaponSetEquipment | undefined => {
    if (!isRecord(rawSet)) return undefined;
    const weapon1 = normalizeItem(rawSet.weapon1, 'weapon1');
    const weapon2 = normalizeItem(rawSet.weapon2, 'weapon2');
    if (!weapon1 && !weapon2) return undefined;
    return { weapon1, weapon2 };
  };

  const rawWeaponSets = isRecord(raw.weaponSets) ? raw.weaponSets : {};
  const set2 = parseWeaponSet(rawWeaponSets.set2 ?? raw.weaponSet2);
  const set3 = parseWeaponSet(rawWeaponSets.set3 ?? raw.weaponSet3);
  const weaponSets = set2 || set3 ? { ...(set2 ? { set2 } : {}), ...(set3 ? { set3 } : {}) } : undefined;

  const rawTree = isRecord(raw.passiveTree) ? raw.passiveTree : {};
  const parseIdArray = (value: unknown): number[] =>
    Array.isArray(value)
      ? value.filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
      : [];

  const allocatedNodeIds = parseIdArray(rawTree.allocatedNodeIds);
  const weaponSet1NodeIds = parseIdArray(
    rawTree.weaponSet1NodeIds ?? rawTree.set1NodeIds ?? rawTree.weaponSet1
  );
  const weaponSet2NodeIds = parseIdArray(
    rawTree.weaponSet2NodeIds ?? rawTree.set2NodeIds ?? rawTree.weaponSet2
  );

  let attributeSelections: Record<number, AttributeChoice> | undefined;
  const rawAttrSelections =
    rawTree.attributeSelections ?? rawTree.attributeNodes ?? rawTree.attributes;
  if (isRecord(rawAttrSelections)) {
    const normalizeAttr = (v: unknown): AttributeChoice | null => {
      if (typeof v !== 'string') return null;
      const lower = v.trim().toLowerCase();
      if (lower === 'str' || lower === 'strength') return 'str';
      if (lower === 'dex' || lower === 'dexterity') return 'dex';
      if (lower === 'int' || lower === 'intelligence') return 'int';
      return null;
    };
    const cleaned: Record<number, AttributeChoice> = {};
    for (const [k, v] of Object.entries(rawAttrSelections)) {
      const numKey = Number(k);
      const attr = normalizeAttr(v);
      if (Number.isFinite(numKey) && attr) {
        cleaned[numKey] = attr;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      attributeSelections = cleaned;
    }
  }

  let jewels: Record<number, SocketedJewel> | undefined;
  if (isRecord(rawTree.jewels)) {
    const cleaned: Record<number, SocketedJewel> = {};
    for (const [k, v] of Object.entries(rawTree.jewels)) {
      const numKey = Number(k);
      if (!Number.isFinite(numKey) || !isRecord(v) || typeof v.name !== 'string' || !v.name.trim()) {
        continue;
      }
      const rawRarity = v.rarity;
      const rarity: ItemRarity =
        rawRarity === 'normal' ||
        rawRarity === 'magic' ||
        rawRarity === 'rare' ||
        rawRarity === 'unique'
          ? rawRarity
          : 'rare';
      const rawRadius = v.radius;
      const radius: JewelRadiusSize | undefined =
        rawRadius === 'Small' ||
        rawRadius === 'Medium' ||
        rawRadius === 'Large' ||
        rawRadius === 'Very Large'
          ? rawRadius
          : undefined;

      cleaned[numKey] = {
        name: v.name.trim(),
        rarity,
        ...(typeof v.baseType === 'string' && v.baseType.trim()
          ? { baseType: v.baseType.trim() }
          : {}),
        stats: Array.isArray(v.stats)
          ? v.stats.filter((s): s is string => typeof s === 'string')
          : [],
        ...(typeof v.flavourText === 'string' && v.flavourText.trim()
          ? { flavourText: v.flavourText.trim() }
          : {}),
        ...(radius ? { radius } : {}),
        ...(v.enablesDisconnected === true ? { enablesDisconnected: true } : {}),
        ...(typeof v.targetNodeId === 'number' && Number.isFinite(v.targetNodeId)
          ? { targetNodeId: v.targetNodeId }
          : {}),
      };
    }
    if (Object.keys(cleaned).length > 0) {
      jewels = cleaned;
    }
  }

  let masterySelections: Record<number, number> | undefined;
  if (isRecord(rawTree.masterySelections)) {
    masterySelections = {};
    for (const [k, v] of Object.entries(rawTree.masterySelections)) {
      const numKey = Number(k);
      if (Number.isFinite(numKey) && typeof v === 'number' && Number.isFinite(v)) {
        masterySelections[numKey] = v;
      }
    }
  }

  if (!isRecord(raw.computedStats)) {
    warnings.push('No computedStats found; defaulted defensive & resistance values to 0.');
  }

  const level = Math.min(100, Math.max(1, Math.round(toFiniteNumber(raw.level, 1))));

  const build: CharacterBuild = {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : `build-${Date.now()}`,
    name: raw.name.trim(),
    class: raw.class.trim(),
    ascendancy:
      typeof raw.ascendancy === 'string' && raw.ascendancy.trim()
        ? raw.ascendancy.trim()
        : undefined,
    level,
    passiveTree: {
      allocatedNodeIds,
      ...(weaponSet1NodeIds.length > 0 ? { weaponSet1NodeIds } : {}),
      ...(weaponSet2NodeIds.length > 0 ? { weaponSet2NodeIds } : {}),
      ...(attributeSelections ? { attributeSelections } : {}),
      ...(jewels ? { jewels } : {}),
      masterySelections,
    },
    equipment,
    ...(weaponSets ? { weaponSets } : {}),
    skills: normalizeSkills(raw.skills),
    computedStats: normalizeStats(raw.computedStats),
  };

  return { build, warnings };
}
