import type { CharacterBuild, EquipmentSlot } from '@/types/build';
import type { EquippedItem } from '@/types/item';
import rawGemMetadata from '../../../data/poe2-gem-metadata.json';
import { resolveRealPoE2SupportGem } from '../gems/gemIcons';
import type { PassiveTreeData } from '../passive-tree/treeData';

interface GemMetadataCatalog {
  skills: Record<string, string>;
  supports: Record<string, string>;
}

const GEM_METADATA = rawGemMetadata as GemMetadataCatalog;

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
  link?: string;
  ascendancy?: string;
  inventory_slots: Poe2ExportInventorySlot[];
  name: string;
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

/**
 * Built-in weapon/shield default skills that are not socketable gems in the in-game Build Planner.
 */
const AUTO_WEAPON_SKILL_NAMES = new Set<string>([
  'sword slash',
  'parry',
  'default attack',
  'quarterstaff strike',
  'mace strike',
  'bow shot',
  'crossbow shot',
  'unarmed strike',
  'spear stab',
]);

function normalizeGemKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function stripTierSuffix(normalized: string): string {
  return normalized.replace(/\s+(?:i|ii|iii|iv|v|vi)$/i, '').trim();
}

/**
 * Resolves a PoE2 active skill gem name to its exact authoritative GGG `Metadata/Items/Gem(s)/...` ID
 * from `data/poe2-gem-metadata.json` (synced from PathOfBuilding-PoE2 `Gems.lua`).
 * Returns `null` if unknown so we NEVER emit an invalid ID that breaks the in-game Build Planner.
 */
function resolveAuthoritativeActiveSkillId(rawName: string): string | null {
  const norm = normalizeGemKey(rawName);
  if (!norm || AUTO_WEAPON_SKILL_NAMES.has(norm)) return null;

  const exact = GEM_METADATA.skills[norm];
  if (exact) return exact;

  // Handle apostrophe variants (e.g. "Assassins Mark" -> "Assassin's Mark")
  const normNoApos = norm.replace(/['’`]/g, '');
  for (const [key, id] of Object.entries(GEM_METADATA.skills)) {
    if (key.replace(/['’`]/g, '') === normNoApos) {
      return id;
    }
  }

  return null;
}

/**
 * Resolves a PoE2 support gem name to its exact authoritative GGG `Metadata/Items/Gem(s)/...` ID
 * from `data/poe2-gem-metadata.json` (synced from PathOfBuilding-PoE2 `Gems.lua`).
 * Returns `null` if unknown so we NEVER emit an invalid ID that breaks the in-game Build Planner.
 */
function resolveAuthoritativeSupportId(rawName: string): string | null {
  const norm = normalizeGemKey(rawName);
  if (!norm) return null;

  const exact = GEM_METADATA.supports[norm];
  if (exact) return exact;

  // Try alias resolution (e.g. PoE1/generic names mapped to real PoE2 supports)
  const aliased = resolveRealPoE2SupportGem(rawName);
  if (aliased.canonicalName) {
    const aliasNorm = normalizeGemKey(aliased.canonicalName);
    if (GEM_METADATA.supports[aliasNorm]) {
      return GEM_METADATA.supports[aliasNorm];
    }
  }

  // Fallback without tier suffix (e.g. "Support Name I" -> "Support Name")
  const base = stripTierSuffix(norm);
  if (base && GEM_METADATA.supports[base]) {
    return GEM_METADATA.supports[base];
  }

  // Handle apostrophe variants
  const normNoApos = norm.replace(/['’`]/g, '');
  for (const [key, id] of Object.entries(GEM_METADATA.supports)) {
    if (key.replace(/['’`]/g, '') === normNoApos) {
      return id;
    }
  }

  return null;
}

function cleanModTextForBuildPlanner(rawText: string): string | null {
  let text = rawText.trim();
  if (!text) return null;
  // Drop XML/PoB2 markup lines and rune/bonded pseudo-lines that break the game parser
  if (/^<[^>]+>$/.test(text)) return null;
  if (/^(?:bonded|rune|socketed)\s*:/i.test(text)) return null;
  if (/modrange/i.test(text)) return null;

  text = text
    .replace(/<[^>]*>/g, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/^\d+\.\s*/, '')
    // Replace "(min-max)" roll ranges with midpoint integer so text stays clean
    .replace(/\((\d+)\s*[-–]\s*(\d+)\)/g, (_m, a, b) =>
      String(Math.round((Number(a) + Number(b)) / 2))
    )
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!text || text.length < 3) return null;
  return text;
}

function serializeItemSlot(
  inventoryId: string,
  item: EquippedItem | null | undefined
): Poe2ExportInventorySlot | null {
  if (!item) return null;

  if (item.rarity === 'unique') {
    const cleanUniqueName = item.name.replace(/\s*\([^)]*\)\s*/g, '').trim();
    return {
      inventory_id: inventoryId,
      slot_x: 0,
      slot_y: 0,
      unique_name: cleanUniqueName,
    };
  }

  const headerName = (item.name || item.baseType || 'Rare Item')
    .replace(/<[^>]*>/g, '')
    .replace(/\{[^}]*\}/g, '')
    .trim();
  const lines: string[] = [headerName];
  const rawMods = [...item.implicits, ...item.prefixes, ...item.suffixes];
  const cleanMods: string[] = [];

  for (const mod of rawMods) {
    const cleaned = cleanModTextForBuildPlanner(mod.text);
    if (!cleaned) continue;
    cleanMods.push(cleaned);
    if (cleanMods.length >= 6) break;
  }

  cleanMods.forEach((modText, idx) => {
    lines.push(`${idx + 1}. ${modText}`);
  });

  return {
    additional_text: lines.join('\n'),
    inventory_id: inventoryId,
    level_interval: [Math.max(1, Math.min(100, item.ilvl)), 100],
    slot_x: 0,
    slot_y: 0,
  };
}

function isExportablePassiveId(stringId: string): boolean {
  if (!stringId || /^\d+$/.test(stringId)) return false;
  // Exclude ascendancy start hubs and PoB2 internal quest consumption flags (*Used)
  if (/^Ascendancy.*Start$/i.test(stringId)) return false;
  if (/^QuestFlagRewardPassive.*Used$/i.test(stringId)) return false;
  return true;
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

function sanitizeBuildName(name: string, suffix?: string): string {
  const combined = `${name}${suffix ? ` ${suffix}` : ''}`
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // Keep name concise to avoid PoE2 Build Planner UI truncation / parsing issues
  return combined.length > 48 ? combined.slice(0, 48).trim() : combined;
}

/**
 * Serializes a `CharacterBuild` into the native PoE2 `.build` JSON format
 * accepted by the in-game Path of Exile 2 Build Planner.
 * Every skill, support, and passive ID is validated against authoritative GGG catalogs
 * so the game never rejects the file with "Unrecognised skill" or red `???`.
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
  const seenPassives = new Set<string>();
  const pushPassive = (numId: number, weaponSet?: 1 | 2) => {
    const node = treeData?.nodeMap.get(numId);
    const stringId = node?.stringId ?? '';
    if (!isExportablePassiveId(stringId)) return;
    const key = `${stringId}::${weaponSet ?? 0}`;
    if (seenPassives.has(key)) return;
    seenPassives.add(key);
    passives.push(weaponSet ? { id: stringId, weapon_set: weaponSet } : { id: stringId });
  };

  for (const id of build.passiveTree.allocatedNodeIds) {
    pushPassive(id);
  }
  for (const id of build.passiveTree.weaponSet1NodeIds ?? []) {
    pushPassive(id, 1);
  }
  for (const id of build.passiveTree.weaponSet2NodeIds ?? []) {
    pushPassive(id, 2);
  }

  const skills: Poe2ExportSkill[] = [];
  const seenSkills = new Set<string>();
  for (const skill of build.skills) {
    const id = resolveAuthoritativeActiveSkillId(skill.name);
    if (!id) {
      if (!AUTO_WEAPON_SKILL_NAMES.has(normalizeGemKey(skill.name))) {
        console.warn(`[BuildExporter] Skipping unrecognised active skill: "${skill.name}"`);
      }
      continue;
    }
    if (seenSkills.has(id)) continue;
    seenSkills.add(id);

    const seenSupports = new Set<string>();
    const support_skills: Array<{ id: string }> = [];
    for (const sup of skill.supports) {
      const supId = resolveAuthoritativeSupportId(sup);
      if (!supId) {
        console.warn(`[BuildExporter] Skipping unrecognised support gem: "${sup}"`);
        continue;
      }
      if (seenSupports.has(supId)) continue;
      seenSupports.add(supId);
      support_skills.push({ id: supId });
    }

    skills.push({
      id,
      ...(skill.level > 1
        ? { level_interval: [Math.min(skill.level * 3, 65), 100] as [number, number] }
        : {}),
      ...(support_skills.length > 0 ? { support_skills } : {}),
    });
  }

  const ascendancy = resolveAscendancyId(build, treeData);

  return {
    author: options?.author ?? 'Poe2Learner',
    ...(ascendancy ? { ascendancy } : {}),
    inventory_slots,
    name: sanitizeBuildName(build.name, options?.nameSuffix),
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
    nameSuffix: fileNameSuffix,
  });
  const slug = build.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const fileName = `${slug || 'poe2-build'}-${fileNameSuffix}.build`;

  // Compact single-line UTF-8 JSON (matching native PoE2 Build Planner `.build` files)
  const blob = new Blob([JSON.stringify(payload)], {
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
