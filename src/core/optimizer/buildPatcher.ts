import type {
  AiEquipmentDiff,
  AiProposedChanges,
  AiSkillDiff,
} from '@/types/ai';
import type {
  ActiveWeaponSet,
  AttributeChoice,
  CharacterBuild,
  EquipmentSlot,
  SkillGroup,
} from '@/types/build';
import type { EquippedItem, ItemMod, SocketedRune } from '@/types/item';
import type { PassiveTreeData, PassiveTreeNode } from '../passive-tree/treeData';
import { resolveRealPoE2SupportGem } from '../gems/gemIcons';
import { getEquipmentForWeaponSet } from '../stats/statsCalculator';

export interface AppliedEquipmentDiff {
  slot: EquipmentSlot;
  action: AiEquipmentDiff['action'];
  before: EquippedItem | null;
  after: EquippedItem | null;
  removedPrefixes: string[];
  addedPrefixes: string[];
  removedSuffixes: string[];
  addedSuffixes: string[];
  removedRunes: string[];
  addedRunes: string[];
  reason?: string;
}

export interface AppliedSkillDiff {
  skillName: string;
  beforeLevel: number;
  afterLevel: number;
  beforeQuality?: number;
  afterQuality?: number;
  keptSupports: string[];
  removedSupports: string[];
  addedSupports: string[];
  reason?: string;
}

export interface AppliedNodeChange {
  id: number;
  name: string;
  kind: string;
  stats: string[];
}

export interface AppliedAttributeChange {
  nodeId: number;
  nodeName: string;
  before?: AttributeChoice;
  after: AttributeChoice;
}

export interface AppliedBuildPatch {
  proposedBuild: CharacterBuild;
  equipmentDiffs: AppliedEquipmentDiff[];
  skillDiffs: AppliedSkillDiff[];
  addedNodes: AppliedNodeChange[];
  removedNodes: AppliedNodeChange[];
  attributeChanges: AppliedAttributeChange[];
  treeSummary?: string;
  hasAnyChanges: boolean;
}

function inferModMeta(text: string): { statKey: string; value: number; tags: string[] } {
  const lower = text.toLowerCase();
  const numMatch = text.match(/([+-]?\d+(?:\.\d+)?)/);
  const value = numMatch ? Number(numMatch[1]) || 0 : 0;

  if (lower.includes('movement speed')) {
    return { statKey: 'movement_speed_pct', value, tags: ['speed'] };
  }
  if (lower.includes('chaos resistance')) {
    return { statKey: 'chaos_resistance', value, tags: ['chaos', 'resistance'] };
  }
  if (lower.includes('fire resistance')) {
    return { statKey: 'fire_resistance', value, tags: ['fire', 'resistance'] };
  }
  if (lower.includes('cold resistance')) {
    return { statKey: 'cold_resistance', value, tags: ['cold', 'resistance'] };
  }
  if (lower.includes('lightning resistance')) {
    return { statKey: 'lightning_resistance', value, tags: ['lightning', 'resistance'] };
  }
  if (lower.includes('maximum life')) {
    return { statKey: 'flat_life', value, tags: ['life'] };
  }
  if (lower.includes('maximum mana')) {
    return { statKey: 'flat_mana', value, tags: ['mana'] };
  }
  if (lower.includes('energy shield')) {
    return {
      statKey: lower.includes('%') ? 'es_pct' : 'local_flat_es',
      value,
      tags: ['energy_shield'],
    };
  }
  if (lower.includes('evasion')) {
    return {
      statKey: lower.includes('%') ? 'evasion_pct' : 'evasion_flat',
      value,
      tags: ['evasion'],
    };
  }
  if (lower.includes('critical hit')) {
    return { statKey: 'crit_chance_pct', value, tags: ['critical'] };
  }
  if (lower.includes('strength')) {
    return { statKey: 'strength', value, tags: ['attribute'] };
  }
  if (lower.includes('dexterity')) {
    return { statKey: 'dexterity', value, tags: ['attribute'] };
  }
  if (lower.includes('intelligence')) {
    return { statKey: 'intelligence', value, tags: ['attribute'] };
  }

  return { statKey: 'custom_mod', value, tags: [] };
}

function makeItemMod(text: string, idPrefix: string, idx: number): ItemMod {
  const cleaned = text.replace(/^T\d+\s*:\s*/i, '').trim();
  const meta = inferModMeta(cleaned);
  return {
    id: `${idPrefix}-${idx}-${Date.now()}`,
    text: cleaned,
    statKey: meta.statKey,
    tier: 1,
    value: meta.value,
    tags: meta.tags,
  };
}

function modMatchesRemoval(modText: string, needle: string): boolean {
  const a = modText.toLowerCase().trim();
  const b = needle.replace(/^T\d+\s*:\s*/i, '').toLowerCase().trim();
  if (!b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function deepCloneBuild(build: CharacterBuild): CharacterBuild {
  return JSON.parse(JSON.stringify(build)) as CharacterBuild;
}

function nodeToSummary(
  id: number,
  node: PassiveTreeNode | undefined
): AppliedNodeChange {
  return {
    id,
    name: node?.name ?? `Nodo #${id}`,
    kind: node?.kind ?? 'normal',
    stats: node?.stats.slice(0, 4) ?? [],
  };
}

function isValidModText(text: string | undefined): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^<[^>]+>$/.test(trimmed) || /modrange/i.test(trimmed)) return false;
  return true;
}

function sanitizeItemMods(item: EquippedItem): void {
  item.implicits = item.implicits.filter((m) => isValidModText(m.text));
  item.prefixes = item.prefixes.filter((m) => isValidModText(m.text));
  item.suffixes = item.suffixes.filter((m) => isValidModText(m.text));
}

const DEFAULT_BASE_BY_SLOT: Record<EquipmentSlot, string> = {
  helm: 'Ancestral Tiara',
  body: 'Sleek Jacket',
  gloves: 'Spined Bracers',
  boots: 'Daggerfoot Shoes',
  belt: 'Heavy Belt',
  amulet: 'Gold Amulet',
  ring1: 'Amethyst Ring',
  ring2: 'Amethyst Ring',
  weapon1: 'Imperial Sword',
  weapon2: 'Tawhoan Tower Shield',
};

function extractFullReplacementFromText(
  before: EquippedItem | null,
  recommendationText: string
): { newName: string; newRarity: 'rare' | 'unique' | 'magic' } | null {
  if (!recommendationText.trim()) return null;

  // Match case-insensitive verb/preposition, then require a capitalized item name
  const prefixMatch = recommendationText.match(
    /(?:cambiar|reemplazar|sustituir|replace|swap)\s+[^.;,\n]{2,55}?\s+(?:por|with|for)\s+(?:un[ao]?\s+|el\s+|la\s+)?/i
  );
  if (!prefixMatch || prefixMatch.index === undefined) return null;

  const rest = recommendationText.slice(prefixMatch.index + prefixMatch[0].length);
  const nameMatch = rest.match(
    /^([A-Z][A-Za-z'’]+(?:\s+(?:of|the|and|de|del|la|el|[A-Z][A-Za-z'’]+)){0,4})(?:\s*\(([^)]{1,60})\))?/
  );
  if (!nameMatch) return null;

  const candidate = nameMatch[1].trim();
  const paren = (nameMatch[2] ?? '').toLowerCase();
  if (!candidate || candidate.length < 3) return null;
  if (before && candidate.toLowerCase() === before.name.trim().toLowerCase()) return null;
  // Avoid matching generic phrases like "Un anillo raro" or "Nueva pieza"
  if (
    /^(?:un|una|el|la|este|esta|raro|rara|rare|nuevo|nueva|mejora|upgrade|objeto|pieza|item)\b/i.test(
      candidate
    )
  ) {
    return null;
  }

  let newRarity: 'rare' | 'unique' | 'magic' =
    before?.rarity === 'unique' ? 'rare' : before?.rarity === 'magic' ? 'magic' : 'rare';
  if (/\b(?:unique|[úu]nico|[úu]nica)\b/i.test(paren)) newRarity = 'unique';
  else if (/\b(?:magic|m[áa]gico|m[áa]gica)\b/i.test(paren)) newRarity = 'magic';
  else if (/\b(?:rare|raro|rara)\b/i.test(paren)) newRarity = 'rare';

  return { newName: candidate, newRarity };
}

function applyEquipmentDiff(
  equipment: Record<EquipmentSlot, EquippedItem | null>,
  diff: AiEquipmentDiff
): AppliedEquipmentDiff {
  const before = equipment[diff.slot]
    ? (JSON.parse(JSON.stringify(equipment[diff.slot])) as EquippedItem)
    : null;
  if (before) sanitizeItemMods(before);

  const isFullItemReplacement = Boolean(
    before &&
      ((diff.newName?.trim() &&
        diff.newName.trim().toLowerCase() !== before.name.trim().toLowerCase()) ||
        (diff.newRarity && diff.newRarity !== before.rarity) ||
        (diff.action === 'replace' &&
          diff.newBaseType?.trim() &&
          diff.newBaseType.trim().toLowerCase() !== before.baseType.trim().toLowerCase()))
  );

  const after: EquippedItem =
    before && !isFullItemReplacement
      ? (JSON.parse(JSON.stringify(before)) as EquippedItem)
      : {
          id: `proposed-${diff.slot}-${Date.now()}`,
          name: diff.newName?.trim() || before?.name || `Proposed ${diff.slot}`,
          baseType:
            diff.newBaseType?.trim() ||
            (isFullItemReplacement ? DEFAULT_BASE_BY_SLOT[diff.slot] : before?.baseType) ||
            DEFAULT_BASE_BY_SLOT[diff.slot],
          rarity: diff.newRarity ?? 'rare',
          ilvl: diff.newIlvl ?? Math.max(before?.ilvl ?? 82, 82),
          slot: diff.slot,
          implicits: [],
          prefixes: [],
          suffixes: [],
        };

  sanitizeItemMods(after);

  if (diff.newName?.trim()) after.name = diff.newName.trim();
  if (diff.newBaseType?.trim()) after.baseType = diff.newBaseType.trim();
  if (diff.newRarity) after.rarity = diff.newRarity;
  if (diff.newIlvl && Number.isFinite(diff.newIlvl)) {
    after.ilvl = Math.max(after.ilvl, Math.round(diff.newIlvl));
  }

  const removedPrefixes: string[] = [];
  if (isFullItemReplacement && before && diff.removePrefixes.length === 0) {
    for (const m of before.prefixes.slice(0, 3)) {
      if (isValidModText(m.text)) removedPrefixes.push(m.text);
    }
  } else if (diff.removePrefixes.length > 0) {
    after.prefixes = after.prefixes.filter((mod) => {
      const shouldRemove = diff.removePrefixes.some((needle) =>
        modMatchesRemoval(mod.text, needle)
      );
      if (shouldRemove) removedPrefixes.push(mod.text);
      return !shouldRemove;
    });
  }

  const addedPrefixes: string[] = [];
  diff.addPrefixes.forEach((text, idx) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    if (after.prefixes.some((m) => modMatchesRemoval(m.text, cleaned))) return;
    if (after.rarity === 'rare' && after.prefixes.length >= 3) return;
    after.prefixes.push(makeItemMod(cleaned, `prop-${diff.slot}-p`, idx));
    addedPrefixes.push(cleaned);
  });

  const removedSuffixes: string[] = [];
  if (isFullItemReplacement && before && diff.removeSuffixes.length === 0) {
    for (const m of before.suffixes.slice(0, 3)) {
      if (isValidModText(m.text)) removedSuffixes.push(m.text);
    }
  } else if (diff.removeSuffixes.length > 0) {
    after.suffixes = after.suffixes.filter((mod) => {
      const shouldRemove = diff.removeSuffixes.some((needle) =>
        modMatchesRemoval(mod.text, needle)
      );
      if (shouldRemove) removedSuffixes.push(mod.text);
      return !shouldRemove;
    });
  }

  const addedSuffixes: string[] = [];
  diff.addSuffixes.forEach((text, idx) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    if (after.suffixes.some((m) => modMatchesRemoval(m.text, cleaned))) return;
    if (after.rarity === 'rare' && after.suffixes.length >= 3) return;
    after.suffixes.push(makeItemMod(cleaned, `prop-${diff.slot}-s`, idx));
    addedSuffixes.push(cleaned);
  });

  const currentRunes: SocketedRune[] = [...(after.runes ?? [])];
  const removedRunes: string[] = [];
  const filteredRunes = currentRunes.filter((r) => {
    const shouldRemove = diff.removeRunes.some(
      (needle) => needle.toLowerCase().trim() === r.name.toLowerCase().trim()
    );
    if (shouldRemove) removedRunes.push(r.name);
    return !shouldRemove;
  });

  const addedRunes: string[] = [];
  for (const runeName of diff.addRunes) {
    const cleaned = runeName.trim();
    if (!cleaned) continue;
    filteredRunes.push({ name: cleaned });
    addedRunes.push(cleaned);
  }
  if (filteredRunes.length > 0 || after.runes) {
    after.runes = filteredRunes;
  }

  equipment[diff.slot] = after;

  return {
    slot: diff.slot,
    action: diff.action,
    before,
    after,
    removedPrefixes,
    addedPrefixes,
    removedSuffixes,
    addedSuffixes,
    removedRunes,
    addedRunes,
    reason: diff.reason,
  };
}

function applySkillDiff(
  build: CharacterBuild,
  diff: AiSkillDiff
): AppliedSkillDiff | null {
  const target = build.skills.find(
    (s) => s.name.trim().toLowerCase() === diff.skillName.trim().toLowerCase()
  );
  if (!target) return null;

  const beforeLevel = target.level;
  if (diff.newLevel && Number.isFinite(diff.newLevel)) {
    target.level = Math.max(1, Math.min(24, Math.round(diff.newLevel)));
  }

  const beforeQuality = target.quality;
  let afterQuality = beforeQuality;
  if (typeof diff.newQuality === 'number' && Number.isFinite(diff.newQuality)) {
    const clampedQ = Math.max(0, Math.min(20, Math.round(diff.newQuality)));
    if (beforeQuality === undefined || clampedQ > beforeQuality) {
      target.quality = clampedQ;
      afterQuality = clampedQ;
    }
  }

  const removeSet = new Set(diff.removeSupports.map((s) => s.trim().toLowerCase()));
  const keptSupports: string[] = [];
  const removedSupports: string[] = [];

  for (const sup of target.supports) {
    if (removeSet.has(sup.trim().toLowerCase())) {
      removedSupports.push(sup);
    } else {
      keptSupports.push(sup);
    }
  }

  const existingLower = new Set(keptSupports.map((s) => s.trim().toLowerCase()));
  const addedSupports: string[] = [];
  for (const sup of diff.addSupports) {
    const cleaned = sup.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (existingLower.has(key)) continue;
    if (keptSupports.length + addedSupports.length >= 5) break;
    existingLower.add(key);
    addedSupports.push(cleaned);
  }

  target.supports = [...keptSupports, ...addedSupports];

  return {
    skillName: target.name,
    beforeLevel,
    afterLevel: target.level,
    ...(beforeQuality !== undefined ? { beforeQuality } : {}),
    ...(afterQuality !== undefined ? { afterQuality } : {}),
    keptSupports,
    removedSupports,
    addedSupports,
    reason: diff.reason,
  };
}

/**
 * Applies structured AI proposed changes onto a deep clone of `currentBuild`
 * so Equipment, Skills, PassiveTreePreview, and `.build` export can show the exact result.
 */
export function applyProposedChangesToBuild(
  currentBuild: CharacterBuild,
  proposedChanges: AiProposedChanges | undefined,
  activeWeaponSet: ActiveWeaponSet = 1,
  treeData?: PassiveTreeData | null
): AppliedBuildPatch {
  const proposedBuild = deepCloneBuild(currentBuild);
  if (!proposedChanges) {
    return {
      proposedBuild,
      equipmentDiffs: [],
      skillDiffs: [],
      addedNodes: [],
      removedNodes: [],
      attributeChanges: [],
      hasAnyChanges: false,
    };
  }

  // Resolve target equipment map depending on active weapon set
  const targetEquipment = getEquipmentForWeaponSet(proposedBuild, activeWeaponSet);
  const equipmentDiffs: AppliedEquipmentDiff[] = [];

  for (const diff of proposedChanges.equipmentChanges ?? []) {
    const applied = applyEquipmentDiff(targetEquipment, diff);
    equipmentDiffs.push(applied);

    // Mirror weapon slot edits back into the proper weapon set container
    if (diff.slot === 'weapon1' || diff.slot === 'weapon2') {
      if (activeWeaponSet === 1) {
        proposedBuild.equipment[diff.slot] = applied.after;
      } else if (activeWeaponSet === 2) {
        proposedBuild.weaponSets = proposedBuild.weaponSets ?? {};
        proposedBuild.weaponSets.set2 = proposedBuild.weaponSets.set2 ?? {};
        proposedBuild.weaponSets.set2[diff.slot] = applied.after;
      } else if (activeWeaponSet === 3) {
        proposedBuild.weaponSets = proposedBuild.weaponSets ?? {};
        proposedBuild.weaponSets.set3 = proposedBuild.weaponSets.set3 ?? {};
        proposedBuild.weaponSets.set3[diff.slot] = applied.after;
      }
    } else {
      proposedBuild.equipment[diff.slot] = applied.after;
    }
  }

  const skillDiffs: AppliedSkillDiff[] = [];
  for (const diff of proposedChanges.skillChanges ?? []) {
    const applied = applySkillDiff(proposedBuild, diff);
    if (
      applied &&
      (applied.addedSupports.length > 0 ||
        applied.removedSupports.length > 0 ||
        applied.beforeLevel !== applied.afterLevel ||
        (applied.afterQuality !== undefined && applied.afterQuality !== applied.beforeQuality))
    ) {
      skillDiffs.push(applied);
    }
  }

  // Passive tree changes (strictly validated against real GGG nodeMap when loaded)
  const ptChanges = proposedChanges.passiveTreeChanges;
  const allocatedMain = new Set(proposedBuild.passiveTree.allocatedNodeIds);
  const allocatedSet1 = new Set(proposedBuild.passiveTree.weaponSet1NodeIds ?? []);
  const allocatedSet2 = new Set(proposedBuild.passiveTree.weaponSet2NodeIds ?? []);
  const isAllAllocated = (id: number) =>
    allocatedMain.has(id) || allocatedSet1.has(id) || allocatedSet2.has(id);

  const removedNodes: AppliedNodeChange[] = [];
  for (const id of ptChanges?.removeNodeIds ?? []) {
    if (!Number.isFinite(id) || !isAllAllocated(id)) continue;
    allocatedMain.delete(id);
    allocatedSet1.delete(id);
    allocatedSet2.delete(id);
    removedNodes.push(nodeToSummary(id, treeData?.nodeMap.get(id)));
  }

  const addedNodes: AppliedNodeChange[] = [];
  for (const id of ptChanges?.addNodeIds ?? []) {
    if (!Number.isFinite(id) || isAllAllocated(id)) continue;
    if (treeData && treeData.nodeMap.size > 0 && !treeData.nodeMap.has(id)) {
      continue;
    }
    allocatedMain.add(id);
    addedNodes.push(nodeToSummary(id, treeData?.nodeMap.get(id)));
  }

  proposedBuild.passiveTree.allocatedNodeIds = Array.from(allocatedMain);
  if (proposedBuild.passiveTree.weaponSet1NodeIds) {
    proposedBuild.passiveTree.weaponSet1NodeIds = Array.from(allocatedSet1);
  }
  if (proposedBuild.passiveTree.weaponSet2NodeIds) {
    proposedBuild.passiveTree.weaponSet2NodeIds = Array.from(allocatedSet2);
  }

  const attributeChanges: AppliedAttributeChange[] = [];
  const attrMap = { ...(proposedBuild.passiveTree.attributeSelections ?? {}) };
  for (const attrChange of ptChanges?.attributeChanges ?? []) {
    if (
      attrChange.choice !== 'str' &&
      attrChange.choice !== 'dex' &&
      attrChange.choice !== 'int'
    ) {
      continue;
    }
    const before = attrMap[attrChange.nodeId];
    if (before === attrChange.choice) continue;
    attrMap[attrChange.nodeId] = attrChange.choice;
    attributeChanges.push({
      nodeId: attrChange.nodeId,
      nodeName: treeData?.nodeMap.get(attrChange.nodeId)?.name ?? `Nodo #${attrChange.nodeId}`,
      before,
      after: attrChange.choice,
    });
  }
  proposedBuild.passiveTree.attributeSelections = attrMap;

  const hasAnyChanges =
    equipmentDiffs.length > 0 ||
    skillDiffs.length > 0 ||
    addedNodes.length > 0 ||
    removedNodes.length > 0 ||
    attributeChanges.length > 0;

  return {
    proposedBuild,
    equipmentDiffs,
    skillDiffs,
    addedNodes,
    removedNodes,
    attributeChanges,
    treeSummary: ptChanges?.summary,
    hasAnyChanges,
  };
}

const TEXT_UPGRADE_RULES: Array<{
  statKey: string;
  slotType: 'prefix' | 'suffix';
  pattern: RegExp;
  format: (val: number) => string;
  tierFor: (val: number) => number;
  tags: string[];
}> = [
  {
    statKey: 'movement_speed_pct',
    slotType: 'prefix',
    pattern: /(\d+)\s*%\s*(?:increased\s+)?(?:movement\s+speed|ms\b|velocidad\s+de\s+movimiento)/i,
    format: (val) => `${val}% increased Movement Speed`,
    tierFor: (val) => (val >= 35 ? 1 : val >= 30 ? 2 : 3),
    tags: ['speed'],
  },
  {
    statKey: 'chaos_resistance',
    slotType: 'suffix',
    pattern: /\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+|a\s+)?(?:chaos|caos)\s*(?:resistance|resistencia|res\b)/i,
    format: (val) => `+${val}% to Chaos Resistance`,
    tierFor: (val) => (val >= 24 ? 1 : val >= 19 ? 2 : 3),
    tags: ['chaos', 'resistance'],
  },
  {
    statKey: 'fire_resistance',
    slotType: 'suffix',
    pattern: /\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+|a\s+)?(?:fire|fuego)\s*(?:resistance|resistencia|res\b)/i,
    format: (val) => `+${val}% to Fire Resistance`,
    tierFor: (val) => (val >= 41 ? 1 : val >= 36 ? 2 : 3),
    tags: ['fire', 'resistance'],
  },
  {
    statKey: 'cold_resistance',
    slotType: 'suffix',
    pattern: /\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+|a\s+)?(?:cold|fr[íi]o)\s*(?:resistance|resistencia|res\b)/i,
    format: (val) => `+${val}% to Cold Resistance`,
    tierFor: (val) => (val >= 41 ? 1 : val >= 36 ? 2 : 3),
    tags: ['cold', 'resistance'],
  },
  {
    statKey: 'lightning_resistance',
    slotType: 'suffix',
    pattern: /\+?(\d+)\s*%?\s*(?:to\s+|de\s+|al\s+|a\s+)?(?:lightning|electricidad|rayo)\s*(?:resistance|resistencia|res\b)/i,
    format: (val) => `+${val}% to Lightning Resistance`,
    tierFor: (val) => (val >= 41 ? 1 : val >= 36 ? 2 : 3),
    tags: ['lightning', 'resistance'],
  },
  {
    statKey: 'flat_life',
    slotType: 'prefix',
    pattern: /\+?(\d+)\s+(?:to\s+)?(?:maximum\s+life|vida\s+m[áa]xima)/i,
    format: (val) => `+${val} to maximum Life`,
    tierFor: (val) => (val >= 115 ? 1 : val >= 95 ? 2 : 3),
    tags: ['life'],
  },
  {
    statKey: 'flat_mana',
    slotType: 'prefix',
    pattern: /\+?(\d+)\s+(?:to\s+)?(?:maximum\s+mana|man[áa]\s+m[áa]ximo)/i,
    format: (val) => `+${val} to maximum Mana`,
    tierFor: (val) => (val >= 130 ? 1 : val >= 100 ? 2 : 3),
    tags: ['mana'],
  },
];

/**
 * Ensures an expanded equipment recommendation shows the **resulting new item**
 * by applying concrete stat upgrades explicitly stated in the recommendation text
 * (e.g. "35% MS", "+31% Chaos Resistance", "iLvl 82") when the LLM omitted
 * structured `addPrefixes`/`addSuffixes` arrays.
 */
export function buildEnrichedProposedItemDiff(params: {
  slot: EquipmentSlot;
  currentItem: EquippedItem | null;
  baseDiff?: AppliedEquipmentDiff;
  recommendationText: string;
  overcappedElements?: string[];
}): AppliedEquipmentDiff | undefined {
  const {
    slot,
    currentItem,
    baseDiff,
    recommendationText,
    overcappedElements = ['cold'],
  } = params;

  const before = baseDiff?.before ?? currentItem;
  if (before) sanitizeItemMods(before);
  const sourceAfter = baseDiff?.after ?? currentItem;
  if (!sourceAfter) {
    return baseDiff;
  }

  let after: EquippedItem = JSON.parse(JSON.stringify(sourceAfter)) as EquippedItem;
  sanitizeItemMods(after);

  const removedPrefixes = [...(baseDiff?.removedPrefixes ?? [])].filter(isValidModText);
  const addedPrefixes = [...(baseDiff?.addedPrefixes ?? [])].filter(isValidModText);
  const removedSuffixes = [...(baseDiff?.removedSuffixes ?? [])].filter(isValidModText);
  const addedSuffixes = [...(baseDiff?.addedSuffixes ?? [])].filter(isValidModText);
  const removedRunes = [...(baseDiff?.removedRunes ?? [])];
  const addedRunes = [...(baseDiff?.addedRunes ?? [])];

  // Detect full item replacement in text (e.g. "Cambiar Coward's Legacy por Belt of the Arctic (rare, ...)")
  const textReplacement =
    !baseDiff || (before && after.name.trim().toLowerCase() === before.name.trim().toLowerCase())
      ? extractFullReplacementFromText(before, recommendationText)
      : null;

  if (textReplacement) {
    after = {
      id: `proposed-${slot}-${Date.now()}`,
      name: textReplacement.newName,
      baseType: DEFAULT_BASE_BY_SLOT[slot],
      rarity: textReplacement.newRarity,
      ilvl: Math.max(before?.ilvl ?? 82, 82),
      slot,
      implicits: [],
      prefixes: [],
      suffixes: [],
      runes: [],
    };
    if (before && addedPrefixes.length === 0 && addedSuffixes.length === 0) {
      // Mark old item's clean mods as replaced when showing a full swap
      for (const m of before.prefixes.slice(0, 3)) {
        if (!removedPrefixes.includes(m.text)) removedPrefixes.push(m.text);
      }
      for (const m of before.suffixes.slice(0, 3)) {
        if (!removedSuffixes.includes(m.text)) removedSuffixes.push(m.text);
      }
    }
  }

  const isFullSwap = Boolean(
    textReplacement ||
      (before && after.name.trim().toLowerCase() !== before.name.trim().toLowerCase())
  );
  const isUnique = after.rarity === 'unique';

  // If the recommendation text mentions a higher iLvl (non-unique), reflect it on the new item.
  if (!isUnique) {
    const ilvlMatch = recommendationText.match(/\bilvl\s*(\d{2})\b|\b(\d{2})\s*ilvl\b/i);
    if (ilvlMatch) {
      const parsedIlvl = Number(ilvlMatch[1] ?? ilvlMatch[2]);
      if (Number.isFinite(parsedIlvl) && parsedIlvl > after.ilvl && parsedIlvl <= 100) {
        after.ilvl = parsedIlvl;
      }
    }
  }

  // Only infer mod changes on non-uniques if the structured diff didn't already supply concrete adds/removes
  // (on full swaps, still infer from text if no new mods were provided even when old mods are marked removed).
  const hasExplicitModDiff =
    addedPrefixes.length > 0 ||
    addedSuffixes.length > 0 ||
    (!isFullSwap && (removedPrefixes.length > 0 || removedSuffixes.length > 0));

  if (!isUnique && !hasExplicitModDiff && recommendationText.trim().length > 0) {
    for (const rule of TEXT_UPGRADE_RULES) {
      // Only check Movement Speed on boots
      if (rule.statKey === 'movement_speed_pct' && slot !== 'boots') continue;

      const match = recommendationText.match(rule.pattern);
      if (!match || !match[1]) continue;
      const targetVal = Number(match[1]);
      if (!Number.isFinite(targetVal) || targetVal <= 0) continue;

      const list = rule.slotType === 'prefix' ? after.prefixes : after.suffixes;
      const addedList = rule.slotType === 'prefix' ? addedPrefixes : addedSuffixes;
      const removedList = rule.slotType === 'prefix' ? removedPrefixes : removedSuffixes;

      const existingIdx = list.findIndex((m) => m.statKey.toLowerCase() === rule.statKey);
      if (existingIdx !== -1) {
        const existing = list[existingIdx];
        if (targetVal > existing.value) {
          removedList.push(existing.text);
          const newText = rule.format(targetVal);
          list[existingIdx] = {
            ...existing,
            id: `enriched-${slot}-${rule.statKey}`,
            text: newText,
            tier: rule.tierFor(targetVal),
            value: targetVal,
          };
          addedList.push(newText);
        }
        continue;
      }

      // Mod does not exist yet: add into free slot or replace an overcapped/lowest-tier mod
      const newText = rule.format(targetVal);
      const newMod: ItemMod = {
        id: `enriched-${slot}-${rule.statKey}`,
        text: newText,
        statKey: rule.statKey,
        tier: rule.tierFor(targetVal),
        value: targetVal,
        tags: rule.tags,
      };

      if (list.length < 3) {
        list.push(newMod);
        addedList.push(newText);
      } else {
        // Prefer replacing an overcapped resistance suffix first, else the worst-tier mod
        const overcapIdx =
          rule.slotType === 'suffix'
            ? list.findIndex((m) =>
                overcappedElements.some((el) =>
                  m.statKey.toLowerCase().includes(`${el}_resistance`)
                )
              )
            : -1;

        let replaceIdx = overcapIdx;
        if (replaceIdx === -1) {
          let worstTier = -1;
          list.forEach((m, i) => {
            if (m.tier >= worstTier) {
              worstTier = m.tier;
              replaceIdx = i;
            }
          });
        }

        if (replaceIdx !== -1) {
          removedList.push(list[replaceIdx].text);
          list[replaceIdx] = newMod;
          addedList.push(newText);
        }
      }
    }

    // If recommendation asks to improve tier-4 affixes on a rare without specifying exact numbers,
    // upgrade any T4+ mods on the proposed preview item to T2 so the user sees the target rare quality.
    if (
      /afijos?\s+de\s+tier\s+4|tier\s+bajo|mejorar?\s+tiers?/i.test(recommendationText) &&
      after.ilvl >= 81
    ) {
      const upgradeWeak = (list: ItemMod[], rem: string[], add: string[]) => {
        list.forEach((m, i) => {
          if (m.tier >= 4 && !add.includes(m.text)) {
            rem.push(`T${m.tier}: ${m.text}`);
            list[i] = { ...m, tier: 2 };
            add.push(`T2: ${m.text}`);
          }
        });
      };
      upgradeWeak(after.prefixes, removedPrefixes, addedPrefixes);
      upgradeWeak(after.suffixes, removedSuffixes, addedSuffixes);
    }
  }

  // Infer socket additions (Artificer's Orb) & rune / Soul Core changes from recommendation text
  // for BOTH rare and unique items when not already supplied by structured diff.
  if (recommendationText.trim().length > 0) {
    const mentionsAddSocket =
      /artificer'?s\s+orb|añad(?:e|ir)\s+(?:un\s+)?(?:hueco|socket|engarce)|abr(?:e|ir)\s+(?:un\s+)?(?:hueco|socket|engarce)|add\s+(?:a\s+)?socket/i.test(
        recommendationText
      );
    const currentSockets = after.maxRuneSockets ?? after.runes?.length ?? 0;
    if (mentionsAddSocket && currentSockets < 3) {
      after.maxRuneSockets = Math.min(3, currentSockets + 1);
    }

    if (addedRunes.length === 0 && removedRunes.length === 0) {
      const runeMatches: string[] = [];
      const runePatterns: RegExp[] = [
        /\b((?:greater\s+|lesser\s+)?(?:iron|body|mind|rebirth|inspiration|stone|vision|adept|resolve|desert|glacial|storm|robust|ward|charging)\s+rune)\b/gi,
        /\b(saqawal'?s\s+rune\s+of\s+the\s+sky|the\s+greatwolf'?s\s+rune\s+of\s+(?:claws|willpower))\b/gi,
        /\b(soul\s+core\s+of\s+[a-z]+)\b/gi,
      ];
      for (const pat of runePatterns) {
        for (const m of recommendationText.matchAll(pat)) {
          const raw = m[1].trim().replace(/\s+/g, ' ');
          if (
            raw &&
            !runeMatches.some((e) => e.toLowerCase() === raw.toLowerCase())
          ) {
            runeMatches.push(raw);
          }
        }
      }

      if (runeMatches.length > 0) {
        const existingRunes = [...(after.runes ?? [])];
        const wantsReplace =
          /reemplaz|sustituy|cambi|quit|retir|replace|swap|remove/i.test(
            recommendationText
          );

        for (const candidate of runeMatches) {
          const candLower = candidate.toLowerCase();
          const alreadyIdx = existingRunes.findIndex(
            (r) => r.name.toLowerCase() === candLower
          );
          if (alreadyIdx !== -1) {
            // If user already has this rune and text asks to remove/replace it, mark removed
            if (
              new RegExp(
                `(?:quit|retir|reemplaz|sustituy|remove|replace)[^.;,\\n]{0,35}${escapeRegExp(candidate)}`,
                'i'
              ).test(recommendationText)
            ) {
              removedRunes.push(existingRunes[alreadyIdx].name);
              existingRunes.splice(alreadyIdx, 1);
            }
            continue;
          }

          const maxSockets = after.maxRuneSockets ?? Math.max(existingRunes.length + 1, 1);
          if (wantsReplace && existingRunes.length >= maxSockets && existingRunes.length > 0) {
            const removed = existingRunes.shift()!;
            if (!removedRunes.includes(removed.name)) {
              removedRunes.push(removed.name);
            }
          }
          existingRunes.push({ name: candidate });
          addedRunes.push(candidate);
        }

        after.runes = existingRunes;
        if (after.maxRuneSockets !== undefined && existingRunes.length > after.maxRuneSockets) {
          after.maxRuneSockets = existingRunes.length;
        }
      }
    }
  }

  return {
    slot,
    action: baseDiff?.action ?? 'replace',
    before,
    after,
    removedPrefixes,
    addedPrefixes,
    removedSuffixes,
    addedSuffixes,
    removedRunes,
    addedRunes,
    reason: baseDiff?.reason,
  };
}

const MAX_SUPPORTS_PER_SKILL = 5;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function canonicalGemKey(name: string): string {
  return resolveRealPoE2SupportGem(name).canonicalName.trim().toLowerCase();
}

interface ExtractedSkillIntent {
  addedSupports: string[];
  removedSupports: string[];
  targetQuality?: number;
  targetLevel?: number;
}

export interface SkillUpgradeNotice {
  needsQuality: boolean;
  currentQuality?: number;
  targetQuality: number;
  qualityStatus: 'below_max' | 'unknown' | 'max';
  needsLevel: boolean;
  currentLevel: number;
  targetLevel: number;
}

/**
 * Checks whether an active skill gem can be directly upgraded in **quality** (<20% or
 * unrecorded in the build import) or **level** (<20).
 */
export function inspectSkillUpgradeability(skill: SkillGroup): SkillUpgradeNotice {
  const qualityStatus: SkillUpgradeNotice['qualityStatus'] =
    typeof skill.quality === 'number'
      ? skill.quality >= 20
        ? 'max'
        : 'below_max'
      : 'unknown';

  return {
    needsQuality: qualityStatus !== 'max',
    currentQuality: skill.quality,
    targetQuality: 20,
    qualityStatus,
    needsLevel: skill.level < 20,
    currentLevel: skill.level,
    targetLevel: 20,
  };
}

function extractSkillIntentFromText(
  skill: SkillGroup,
  recommendationText: string
): ExtractedSkillIntent {
  const text = recommendationText.trim();
  const currentSupports = [...skill.supports];
  const currentLower = new Set(currentSupports.map((s) => s.trim().toLowerCase()));
  const currentCanonical = new Set(currentSupports.map(canonicalGemKey));

  // 1. Check explicit removals mentioned in text
  const removedSupports: string[] = [];
  for (const sup of currentSupports) {
    const supEsc = escapeRegExp(sup.trim());
    const remPattern = new RegExp(
      `(?:quit(?:a|ar)|reemplaz(?:a|ar)|sustit(?:uye|uya|uir)|retir(?:a|ar)|cambi(?:a|ar)|remove|replace)[^.;,\\n]{0,40}\\b${supEsc}\\b`,
      'i'
    );
    if (remPattern.test(text)) {
      removedSupports.push(sup);
    }
  }

  // 2. Extract quoted support names from recommendation text and map PoE1/generic names to real PoE2 gems
  const addedSupports: string[] = [];
  const addedLower = new Set<string>();
  const registerCandidate = (rawCandidate: string, requireVerified: boolean) => {
    const cleaned = rawCandidate.trim().replace(/[.,;:!?]+$/, '');
    if (!cleaned) return;
    if (cleaned.toLowerCase() === skill.name.toLowerCase()) return;
    if (/%|\b(?:resistance|resistencia|ilvl|tier|ms|dps|gemcutter|quality|calidad)\b/i.test(cleaned)) return;

    const resolved = resolveRealPoE2SupportGem(cleaned);
    if (requireVerified && !resolved.isVerifiedPoE2) return;

    const candidate = resolved.canonicalName;
    const key = candidate.toLowerCase();
    if (addedLower.has(key) || currentLower.has(key) || currentCanonical.has(key)) return;

    addedLower.add(key);
    addedSupports.push(candidate);
  };

  const quoteMatches = Array.from(text.matchAll(/["“«']([^"”»'\n]{3,42})["”»']/g));
  for (const match of quoteMatches) {
    registerCandidate(match[1], false);
  }

  // 3. Fallback for unquoted titles/sentences mentioning a verified PoE2 support gem
  if (addedSupports.length === 0) {
    const unquotedMatches = Array.from(
      text.matchAll(
        /(?:[Aa]ñad(?:ir|e)|[Aa]greg(?:ar|a)|[Ee]quip(?:ar|a)|[Uu]s(?:ar|a)|[Cc]oloc(?:ar|a)|[Aa]dd|[Pp]or|[Ww]ith|[Bb]y)\s+(?:el\s+soporte\s+|la\s+gema\s+|soporte\s+|support\s+)?([A-Z][A-Za-z']+(?:\s+(?:of|the|on|to|[A-Z][A-Za-z']+)){0,3})/g
      )
    );
    for (const match of unquotedMatches) {
      registerCandidate(match[1], true);
    }
  }

  // 4. Detect explicit quality / level upgrades mentioned in recommendation text
  let targetQuality: number | undefined;
  if (/calidad|quality|gemcutter/i.test(text)) {
    const qMatch = text.match(/(?:calidad|quality)[^0-9]{0,20}(\d{1,2})\s*%/i);
    const parsedQ = qMatch ? Math.max(0, Math.min(20, Number(qMatch[1]))) : 20;
    if (skill.quality === undefined || parsedQ > skill.quality) {
      targetQuality = parsedQ;
    }
  }

  let targetLevel: number | undefined;
  const lvMatch = text.match(/(?:subir|llevar|mejorar|upgrade|level|nivel|lv)[^0-9]{0,18}(\d{1,2})\b/i);
  if (lvMatch) {
    const parsedLv = Math.max(1, Math.min(24, Number(lvMatch[1])));
    if (parsedLv > skill.level && parsedLv <= 24) {
      targetLevel = parsedLv;
    }
  }

  return { addedSupports, removedSupports, targetQuality, targetLevel };
}

function doesBaseDiffMatchIntent(
  baseDiff: AppliedSkillDiff,
  intent: ExtractedSkillIntent
): boolean {
  if (
    intent.addedSupports.length === 0 &&
    intent.removedSupports.length === 0 &&
    intent.targetQuality === undefined &&
    intent.targetLevel === undefined
  ) {
    return true;
  }

  const baseAddedKeys = new Set(baseDiff.addedSupports.map(canonicalGemKey));
  const baseRemovedKeys = new Set(baseDiff.removedSupports.map(canonicalGemKey));

  const allAddsMatch = intent.addedSupports.every((sup) =>
    baseAddedKeys.has(canonicalGemKey(sup))
  );
  const allRemsMatch = intent.removedSupports.every((sup) =>
    baseRemovedKeys.has(canonicalGemKey(sup))
  );
  const qualityMatches =
    intent.targetQuality === undefined ||
    (baseDiff.afterQuality !== undefined && baseDiff.afterQuality >= intent.targetQuality);
  const levelMatches =
    intent.targetLevel === undefined || baseDiff.afterLevel >= intent.targetLevel;

  return allAddsMatch && allRemsMatch && qualityMatches && levelMatches;
}

/**
 * Selects the structured `AppliedSkillDiff` that actually corresponds to a given
 * recommendation card, avoiding reusing the first diff of a skill across unrelated cards.
 */
export function findMatchingSkillDiff(
  skill: SkillGroup | undefined,
  skillDiffs: AppliedSkillDiff[],
  recommendationText: string
): AppliedSkillDiff | undefined {
  if (!skill) return undefined;

  const candidates = skillDiffs.filter(
    (d) => d.skillName.toLowerCase() === skill.name.toLowerCase()
  );
  if (candidates.length === 0) return undefined;

  const intent = extractSkillIntentFromText(skill, recommendationText);
  if (
    intent.addedSupports.length === 0 &&
    intent.removedSupports.length === 0 &&
    intent.targetQuality === undefined &&
    intent.targetLevel === undefined
  ) {
    return candidates[0];
  }

  const matching = candidates.filter((d) => doesBaseDiffMatchIntent(d, intent));
  if (matching.length === 0) return undefined;

  // Prefer the tightest matching diff (fewest extra unrelated changes)
  return matching.sort(
    (a, b) =>
      a.addedSupports.length +
      a.removedSupports.length -
      (b.addedSupports.length + b.removedSupports.length)
  )[0];
}

/**
 * Ensures an expanded gem/support recommendation clearly shows which supports are
 * **added** and which existing supports are **removed** to respect PoE2's 5-support cap.
 */
export function buildEnrichedProposedSkillDiff(params: {
  skill: SkillGroup | undefined;
  baseDiff?: AppliedSkillDiff;
  recommendationText: string;
}): AppliedSkillDiff | undefined {
  const { skill, baseDiff, recommendationText } = params;
  if (!skill && !baseDiff) return undefined;

  const intent = skill ? extractSkillIntentFromText(skill, recommendationText) : null;
  const baseHasChanges =
    Boolean(baseDiff) &&
    (baseDiff!.addedSupports.length > 0 ||
      baseDiff!.removedSupports.length > 0 ||
      baseDiff!.beforeLevel !== baseDiff!.afterLevel ||
      (baseDiff!.afterQuality !== undefined &&
        baseDiff!.afterQuality !== baseDiff!.beforeQuality));

  if (baseDiff && baseHasChanges && (!intent || doesBaseDiffMatchIntent(baseDiff, intent))) {
    return baseDiff;
  }

  if (!skill || !intent) return baseDiff;

  const currentSupports = [...skill.supports];
  const removedSupports = [...intent.removedSupports];
  const addedSupports = [...intent.addedSupports];
  const hasQualityUpgrade = intent.targetQuality !== undefined;
  const hasLevelUpgrade = intent.targetLevel !== undefined;

  if (
    addedSupports.length === 0 &&
    removedSupports.length === 0 &&
    !hasQualityUpgrade &&
    !hasLevelUpgrade
  ) {
    return undefined;
  }

  // Respect PoE2's 5-support cap: if adding new supports pushes over 5,
  // auto-select existing supports from the end (excluding any already flagged for removal)
  const keptSupports = currentSupports.filter(
    (s) => !removedSupports.some((r) => r.toLowerCase() === s.toLowerCase())
  );
  const cappedAdded = addedSupports.slice(0, MAX_SUPPORTS_PER_SKILL);
  const overflow = keptSupports.length + cappedAdded.length - MAX_SUPPORTS_PER_SKILL;

  if (overflow > 0) {
    // Prefer removing tail supports first (leaving core synergy gems intact)
    for (let i = 0; i < overflow && keptSupports.length > 0; i += 1) {
      const removed = keptSupports.pop();
      if (removed) removedSupports.push(removed);
    }
  }

  const matchedBase = baseDiff && doesBaseDiffMatchIntent(baseDiff, intent);

  return {
    skillName: skill.name,
    beforeLevel: skill.level,
    afterLevel: intent.targetLevel ?? skill.level,
    ...(skill.quality !== undefined ? { beforeQuality: skill.quality } : {}),
    ...(intent.targetQuality !== undefined ? { afterQuality: intent.targetQuality } : {}),
    keptSupports,
    removedSupports,
    addedSupports: cappedAdded,
    reason:
      overflow > 0
        ? `Propuesta ajustada al límite de ${MAX_SUPPORTS_PER_SKILL} soportes: se quitan ${removedSupports.length} soporte(s) actual(es) para hacer hueco.`
        : matchedBase
          ? baseDiff.reason
          : undefined,
  };
}
