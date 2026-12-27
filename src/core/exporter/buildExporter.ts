import type { CharacterBuild, EquipmentSlot } from '@/types/build';
import type { EquippedItem } from '@/types/item';
import type { PassiveTreeData } from '../passive-tree/treeData';

interface Poe2ExportInventorySlot {
  inventory_id: string;
  slot_x: number;
  slot_y: number;
  unique_name?: string;
  additional_text?: string;
  level_interval?: [number, number];
}

interface Poe2ExportPassive {
  id: string;
  weapon_set?: 1 | 2;
}

interface Poe2ExportSkill {
  id: string;
  level_interval?: [number, number];
  support_skills?: Array<{ id: string }>;
}

export interface Poe2NativeBuildFile {
  author: string;
  name: string;
  ascendancy?: string;
  inventory_slots: Poe2ExportInventorySlot[];
  passives: Poe2ExportPassive[];
  skills: Poe2ExportSkill[];
}

const SLOT_TO_INVENTORY_ID: Record<EquipmentSlot, string> = {
  weapon1: 'Weapon1',
  weapon2: 'Offhand1',
  helm: 'Helm1',
  body: 'BodyArmour1',
  gloves: 'Gloves1',
  boots: 'Boots1',
  amulet: 'Amulet1',
  belt: 'Belt1',
  ring1: 'Ring1',
  ring2: 'Ring2',
};

function toPascalToken(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function serializeItemSlot(
  inventoryId: string,
  item: EquippedItem | null | undefined
): Poe2ExportInventorySlot | null {
  if (!item) return null;

  if (item.rarity === 'unique') {
    return {
      inventory_id: inventoryId,
      slot_x: 0,
      slot_y: 0,
      unique_name: item.name,
    };
  }

  const lines: string[] = [item.name];
  const allMods = [...item.implicits, ...item.prefixes, ...item.suffixes];
  allMods.forEach((mod, idx) => {
    lines.push(`${idx + 1}. ${mod.text}`);
  });
  for (const rune of item.runes ?? []) {
    lines.push(rune.effect ? `Rune: ${rune.name} (${rune.effect})` : `Rune: ${rune.name}`);
  }

  return {
    inventory_id: inventoryId,
    slot_x: 0,
    slot_y: 0,
    level_interval: [Math.max(1, item.ilvl), 100],
    additional_text: lines.join('\n'),
  };
}

function resolveAscendancyId(
  build: CharacterBuild,
  treeData?: PassiveTreeData | null
): string | undefined {
  if (!build.ascendancy) return undefined;
  if (treeData) {
    const targetLower = build.ascendancy.toLowerCase();
    for (const node of treeData.nodeMap.values()) {
      if (
        node.ascendancyId &&
        node.ascendancyName &&
        node.ascendancyName.toLowerCase() === targetLower
      ) {
        return node.ascendancyId;
      }
    }
  }
  return build.ascendancy;
}

/**
 * Serializes a `CharacterBuild` into the native PoE2 `.build` JSON format
 * (matching the structure accepted by Mobalytics / in-game PoE2 build guides).
 */
export function exportToNativeBuildJson(
  build: CharacterBuild,
  treeData?: PassiveTreeData | null,
  options?: { author?: string; nameSuffix?: string }
): Poe2NativeBuildFile {
  const inventory_slots: Poe2ExportInventorySlot[] = [];

  (Object.keys(SLOT_TO_INVENTORY_ID) as EquipmentSlot[]).forEach((slot) => {
    const serialized = serializeItemSlot(SLOT_TO_INVENTORY_ID[slot], build.equipment[slot]);
    if (serialized) inventory_slots.push(serialized);
  });

  // Export SET II weapons as Weapon2 / Offhand2 (native PoE2 `.build` convention)
  const set2W1 = serializeItemSlot('Weapon2', build.weaponSets?.set2?.weapon1);
  if (set2W1) inventory_slots.push(set2W1);
  const set2W2 = serializeItemSlot('Offhand2', build.weaponSets?.set2?.weapon2);
  if (set2W2) inventory_slots.push(set2W2);

  const passives: Poe2ExportPassive[] = [];
  const resolvePassiveId = (numId: number): string => {
    const node = treeData?.nodeMap.get(numId);
    return node?.stringId ?? String(numId);
  };

  for (const id of build.passiveTree.allocatedNodeIds) {
    passives.push({ id: resolvePassiveId(id) });
  }
  for (const id of build.passiveTree.weaponSet1NodeIds ?? []) {
    passives.push({ id: resolvePassiveId(id), weapon_set: 1 });
  }
  for (const id of build.passiveTree.weaponSet2NodeIds ?? []) {
    passives.push({ id: resolvePassiveId(id), weapon_set: 2 });
  }

  const skills: Poe2ExportSkill[] = build.skills.map((skill) => {
    const support_skills = skill.supports.map((sup) => ({
      id: `Metadata/Items/Gems/SupportGem${toPascalToken(sup)}`,
    }));

    return {
      id: `Metadata/Items/Gems/SkillGem${toPascalToken(skill.name)}`,
      ...(skill.level > 1 ? { level_interval: [Math.min(skill.level * 3, 65), 100] as [number, number] } : {}),
      ...(support_skills.length > 0 ? { support_skills } : {}),
    };
  });

  const suffix = options?.nameSuffix ? ` ${options.nameSuffix}` : '';

  return {
    author: options?.author ?? 'PoE2 Build Optimizer',
    name: `${build.name}${suffix}`.trim(),
    ...(resolveAscendancyId(build, treeData)
      ? { ascendancy: resolveAscendancyId(build, treeData) }
      : {}),
    inventory_slots,
    passives,
    skills,
  };
}

export function downloadBuildFile(
  build: CharacterBuild,
  treeData?: PassiveTreeData | null,
  fileNameSuffix = 'optimizada'
): string {
  const payload = exportToNativeBuildJson(build, treeData, {
    nameSuffix: `(${fileNameSuffix})`,
  });
  const slug = build.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const fileName = `${slug || 'poe2-build'}-${fileNameSuffix}.build`;

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return fileName;
}
