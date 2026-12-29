import {
  EQUIPMENT_SLOTS,
  type ActiveWeaponSet,
  type AttributeChoice,
  type CharacterBuild,
  type EquipmentSlot,
} from '../../types/build';
import type { EquippedItem } from '../../types/item';
import { resolveGemIcon } from '../gems/gemIcons';
import {
  estimateGemAttributeReq,
  getExactSpiritCost,
  isCatalogSpiritGem,
  lookupGem,
} from '../gems/gemCatalog';
import { getRuneEffectForSlot, lookupUnique } from '../items/itemCatalog';
import type { PassiveTreeData } from '../passive-tree/treeData';
import { getEquipmentForWeaponSet } from '../stats/statsCalculator';
import rawGemMetadata from '../../../data/poe2-gem-metadata.json';

export interface SpiritGearContributor {
  slot: EquipmentSlot | 'jewel';
  itemName: string;
  amount: number;
  text: string;
}

export interface ActiveSpiritSkill {
  name: string;
  grantedByItem?: string;
  grantedBySlot?: EquipmentSlot;
}

export interface SpiritBudgetSummary {
  total: number;
  reserved: number | null;
  unreserved: number | null;
  source: 'pob2' | 'estimated';
  gearContributors: SpiritGearContributor[];
  spiritSkills: ActiveSpiritSkill[];
}

export interface AttributeTotals {
  str: number;
  dex: number;
  int: number;
}

export interface AttributeBudgetSummary extends AttributeTotals {
  reqStr: number | null;
  reqDex: number | null;
  reqInt: number | null;
  slackStr: number | null;
  slackDex: number | null;
  slackInt: number | null;
  source: 'pob2' | 'estimated';
  bySlot: Partial<Record<EquipmentSlot, AttributeTotals & { itemName: string }>>;
}

export interface ItemGrantedSkillInfo {
  skillName: string;
  slot: EquipmentSlot;
  itemName: string;
  detectionSource: 'pob2' | 'mod_text' | 'inferred';
}

export interface BasicOrInnateSkillInfo {
  skillName: string;
  kind: 'basic_attack' | 'weapon_innate';
  reason: string;
}

export interface BuildConstraintsSummary {
  spirit: SpiritBudgetSummary;
  attributes: AttributeBudgetSummary;
  itemGrantedSkills: ItemGrantedSkillInfo[];
  basicOrInnateSkills: BasicOrInnateSkillInfo[];
}

const GEM_META_SKILLS = (rawGemMetadata as { skills: Record<string, string> }).skills;

const EXTRA_BASIC_ATTACK_NAMES = new Set([
  'default attack',
  'basic attack',
  'unarmed strike',
  'dagger slash',
  'claw strike',
]);

const WEAPON_INNATE_SKILL_IDS = new Set([
  'Metadata/Items/Gem/SkillGemParry',
  'Metadata/Items/Gem/SkillGemShieldBlock',
]);

/**
 * Returns info if a skill is a PoE2 default basic weapon attack (0 Spirit, cannot be removed)
 * or an innate weapon/shield/buckler/dual-wield defensive skill (e.g. Parry, Raise Shield).
 */
export function getBasicOrWeaponInnateInfo(name: string): BasicOrInnateSkillInfo | null {
  const cleaned = name.trim();
  const lower = cleaned.toLowerCase();
  if (!lower) return null;

  const metaId = GEM_META_SKILLS[lower];
  if (metaId && /SkillGemPlayerDefault/i.test(metaId)) {
    return {
      skillName: cleaned,
      kind: 'basic_attack',
      reason: 'ataque básico de arma (0 Spirit, no se puede quitar)',
    };
  }
  if (EXTRA_BASIC_ATTACK_NAMES.has(lower)) {
    return {
      skillName: cleaned,
      kind: 'basic_attack',
      reason: 'ataque básico de arma (0 Spirit, no se puede quitar)',
    };
  }
  if (
    (metaId && WEAPON_INNATE_SKILL_IDS.has(metaId)) ||
    lower === 'parry' ||
    lower === 'raise shield'
  ) {
    return {
      skillName: cleaned,
      kind: 'weapon_innate',
      reason: 'habilidad innata de arma/escudo/dual-wield (0 Spirit, no se puede quitar sin cambiar el equipo)',
    };
  }
  return null;
}

export function isBasicOrWeaponInnateSkill(name: string): boolean {
  return getBasicOrWeaponInnateInfo(name) !== null;
}

const GENERIC_ITEM_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'ring',
  'belt',
  'amulet',
  'boots',
  'shoes',
  'gloves',
  'helmet',
  'tiara',
  'jacket',
  'armour',
  'armor',
  'shield',
  'sword',
  'blade',
  'staff',
  'bow',
  'crossbow',
  'wand',
  'sceptre',
  'mace',
  'axe',
  'unique',
  'rare',
  'magic',
  'normal',
  'heavy',
  'mail',
  'gold',
  'ruby',
  'sapphire',
  'topaz',
  'amethyst',
]);

/**
 * Returns true if the given gem name is a known PoE2 Spirit / persistent buff / Meta gem.
 */
export function isSpiritGemName(name: string): boolean {
  const cleaned = name.trim();
  if (!cleaned) return false;
  if (isBasicOrWeaponInnateSkill(cleaned)) return false;
  if (isCatalogSpiritGem(cleaned)) return true;
  if (resolveGemIcon(cleaned)?.kind === 'spirit') return true;
  return /^(?:cast\s+on\s+|curse\s+on\s+|herald\s+of\s+|blasphemy\b|archmage\b|ghost\s+dance\b|charge\s+infusion\b|blink\b|arctic\s+armour\b|combat\s+frenzy\b|berserk\b|attrition\b|barkskin\b)/i.test(
    cleaned
  );
}

/**
 * Returns the exact PoB2 flat Spirit reservation cost from `data/poe2-gem-catalog.json`,
 * falling back to conservative PoE2 tier defaults only for gems missing from the catalog.
 */
export function estimateSpiritReservation(name: string): number {
  const lower = name.trim().toLowerCase();
  if (!lower || isBasicOrWeaponInnateSkill(lower)) return 0;
  const exact = getExactSpiritCost(name);
  if (exact > 0) return exact;
  if (/^cast\s+on\s+(?:critical|elemental\s+ailment|minion\s+death)|^archmage\b/.test(lower)) {
    return 100;
  }
  if (/^cast\s+on\s+|^curse\s+on\s+|^blasphemy\b|^blink\b/.test(lower)) {
    return 60;
  }
  if (
    /^herald\s+of\s+|^ghost\s+dance\b|^charge\s+infusion\b|^arctic\s+armour\b|^combat\s+frenzy\b|^berserk\b|^attrition\b|^barkskin\b/.test(
      lower
    )
  ) {
    return 30;
  }
  return isSpiritGemName(lower) ? 30 : 0;
}

/**
 * Extracts flat `+X to Spirit` (or `Spirit: X`) from a single modifier line.
 */
export function parseFlatSpiritFromText(text: string): number {
  if (!text) return 0;
  // Ignore percentage increases / Spirit reservation efficiency / "per X Spirit"
  if (/%\s*(?:increased|reduced|more|less)\s+spirit|spirit\s+reservation|per\s+\d*\s*spirit/i.test(text)) {
    return 0;
  }
  const match = text.match(/^\+?(\d+)\s+(?:to\s+)?(?:maximum\s+)?spirit\b/i)
    ?? text.match(/\+(\d+)\s+(?:to\s+|de\s+)?(?:maximum\s+)?(?:spirit|esp[íi]ritu)\b/i);
  if (!match) return 0;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

/**
 * Extracts signed Str/Dex/Int contributions from a single modifier line.
 */
export function parseAttributeDeltaFromText(text: string): AttributeTotals {
  const totals: AttributeTotals = { str: 0, dex: 0, int: 0 };
  if (!text) return totals;
  // Ignore percentage attribute scaling or requirements lines
  if (/%\s*(?:increased|reduced)|requires\b|requirement/i.test(text)) {
    return totals;
  }

  const allMatch = text.match(/([+-]?\d+)\s+(?:to\s+)?all\s+attributes\b/i);
  if (allMatch) {
    const val = Number(allMatch[1]);
    if (Number.isFinite(val)) {
      totals.str += val;
      totals.dex += val;
      totals.int += val;
    }
    return totals;
  }

  const strMatch = text.match(/([+-]?\d+)\s+(?:to\s+|de\s+)?(?:strength|fuerza|\bstr\b)/i);
  if (strMatch) totals.str += Number(strMatch[1]) || 0;

  const dexMatch = text.match(/([+-]?\d+)\s+(?:to\s+|de\s+)?(?:dexterity|destreza|\bdex\b)/i);
  if (dexMatch) totals.dex += Number(dexMatch[1]) || 0;

  const intMatch = text.match(/([+-]?\d+)\s+(?:to\s+|de\s+)?(?:intelligence|inteligencia|\bint\b)/i);
  if (intMatch) totals.int += Number(intMatch[1]) || 0;

  return totals;
}

function sumItemAttributes(item: EquippedItem, slot: EquipmentSlot): AttributeTotals {
  const total: AttributeTotals = { str: 0, dex: 0, int: 0 };
  const hasExplicitMods =
    item.implicits.length > 0 || item.prefixes.length > 0 || item.suffixes.length > 0;
  const fallbackUnique =
    item.rarity === 'unique' && !hasExplicitMods ? lookupUnique(item.name) : null;
  const lines: string[] = [
    ...item.implicits.map((m) => m.text),
    ...item.prefixes.map((m) => m.text),
    ...item.suffixes.map((m) => m.text),
    ...(fallbackUnique?.implicits ?? []),
    ...(fallbackUnique?.mods ?? []),
    ...(item.runes ?? []).map((r) => r.effect || getRuneEffectForSlot(r.name, slot) || ''),
  ];
  for (const line of lines) {
    const delta = parseAttributeDeltaFromText(line);
    total.str += delta.str;
    total.dex += delta.dex;
    total.int += delta.int;
  }
  return total;
}

function extractGrantedSkillFromModLine(line: string): string | null {
  const m = line.trim().match(/^Grants\s+(?:Level\s+\d+\s+)?(.+?)(?:\s+Skill)?$/i);
  return m?.[1]?.trim() || null;
}

function inferItemGrantedSkillMatch(
  skillName: string,
  item: EquippedItem
): boolean {
  const skillLower = skillName.trim().toLowerCase();
  const itemNameLower = item.name.trim().toLowerCase();
  if (!skillLower || !itemNameLower || item.rarity !== 'unique') return false;

  // Match distinctive unique name inside skill name (e.g. "Fangs of Agnar" <-> "Agnar")
  const tokens = itemNameLower
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !GENERIC_ITEM_WORDS.has(w));
  if (tokens.length === 0) return false;

  // Require the full unique name or a distinctive "of <Token>" / "of the <Token>" match
  if (itemNameLower.length >= 5 && skillLower.includes(itemNameLower)) return true;
  if (tokens.length === 1 && new RegExp(`\\b${tokens[0]}\\b`, 'i').test(skillLower)) {
    return true;
  }
  // Multi-word unique name: require at least 2 distinctive tokens or last token after "of "
  const matchedTokens = tokens.filter((t) => new RegExp(`\\b${t}\\b`, 'i').test(skillLower));
  return matchedTokens.length >= 2;
}

function readExtendedStat(
  ext: Record<string, number> | undefined,
  keys: readonly string[]
): number | null {
  if (!ext) return null;
  for (const key of keys) {
    const val = ext[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.round(val);
    }
  }
  return null;
}

/**
 * Deterministically computes Spirit budget, Str/Dex/Int totals & requirements,
 * and item-granted/innate skills so the AI Optimizer and Validator never ignore
 * core PoE2 build constraints.
 */
export function computeBuildConstraints(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1,
  treeData?: PassiveTreeData | null
): BuildConstraintsSummary {
  const equipment = getEquipmentForWeaponSet(build, weaponSet);
  const ext = build.computedStats.extendedStats;

  // 1. Gear Spirit contributors & per-slot attributes
  const spiritGearContributors: SpiritGearContributor[] = [];
  let flatGearSpirit = 0;

  const bySlot: AttributeBudgetSummary['bySlot'] = {};
  const gearAttrSum: AttributeTotals = { str: 0, dex: 0, int: 0 };

  for (const slot of EQUIPMENT_SLOTS) {
    const item = equipment[slot];
    if (!item) continue;

    // Flat Spirit from base header (e.g. sceptres)
    if (item.spirit && item.spirit > 0) {
      flatGearSpirit += item.spirit;
      spiritGearContributors.push({
        slot,
        itemName: item.name,
        amount: item.spirit,
        text: `Spirit base: +${item.spirit}`,
      });
    }

    const hasExplicitMods =
      item.implicits.length > 0 || item.prefixes.length > 0 || item.suffixes.length > 0;
    const fallbackUnique =
      item.rarity === 'unique' && !hasExplicitMods ? lookupUnique(item.name) : null;
    const lines: string[] = [
      ...item.implicits.map((m) => m.text),
      ...item.prefixes.map((m) => m.text),
      ...item.suffixes.map((m) => m.text),
      ...(fallbackUnique?.implicits ?? []),
      ...(fallbackUnique?.mods ?? []),
      ...(item.runes ?? []).map((r) => r.effect || getRuneEffectForSlot(r.name, slot) || ''),
    ];
    for (const line of lines) {
      const sp = parseFlatSpiritFromText(line);
      if (sp > 0) {
        flatGearSpirit += sp;
        spiritGearContributors.push({
          slot,
          itemName: item.name,
          amount: sp,
          text: line,
        });
      }
    }

    const slotAttrs = sumItemAttributes(item, slot);
    gearAttrSum.str += slotAttrs.str;
    gearAttrSum.dex += slotAttrs.dex;
    gearAttrSum.int += slotAttrs.int;
    if (slotAttrs.str !== 0 || slotAttrs.dex !== 0 || slotAttrs.int !== 0) {
      bySlot[slot] = { ...slotAttrs, itemName: item.name };
    }
  }

  // Jewel Spirit & Attributes
  const jewelAttrSum: AttributeTotals = { str: 0, dex: 0, int: 0 };
  for (const jewel of Object.values(build.passiveTree.jewels ?? {})) {
    for (const line of jewel.stats) {
      const sp = parseFlatSpiritFromText(line);
      if (sp > 0) {
        flatGearSpirit += sp;
        spiritGearContributors.push({
          slot: 'jewel',
          itemName: jewel.name,
          amount: sp,
          text: line,
        });
      }
      const delta = parseAttributeDeltaFromText(line);
      jewelAttrSum.str += delta.str;
      jewelAttrSum.dex += delta.dex;
      jewelAttrSum.int += delta.int;
    }
  }

  // 2. Item-granted / innate skills
  const itemGrantedSkills: ItemGrantedSkillInfo[] = [];
  const grantedBySkillLower = new Map<string, ItemGrantedSkillInfo>();

  const registerGranted = (info: ItemGrantedSkillInfo) => {
    const key = info.skillName.trim().toLowerCase();
    if (!key || grantedBySkillLower.has(key)) return;
    grantedBySkillLower.set(key, info);
    itemGrantedSkills.push(info);
  };

  for (const skill of build.skills) {
    // Source 1: Authoritative PoB2 XML `<Skill source="Item:...">`
    if (skill.grantedBySlot && skill.grantedByItem) {
      registerGranted({
        skillName: skill.name,
        slot: skill.grantedBySlot,
        itemName: skill.grantedByItem,
        detectionSource: 'pob2',
      });
      continue;
    }

    // Source 2: Item `grantedSkills`, unique catalog (`poe2-uniques-catalog.json`), or "Grants Level X ..." mod lines
    let matched = false;
    for (const slot of EQUIPMENT_SLOTS) {
      const item = equipment[slot];
      if (!item) continue;
      const uniqueEntry = item.rarity === 'unique' ? lookupUnique(item.name) : null;
      const declared = [
        ...(item.grantedSkills ?? []),
        ...(uniqueEntry?.grantedSkills ?? []),
        ...item.implicits.map((m) => extractGrantedSkillFromModLine(m.text)).filter((v): v is string => Boolean(v)),
        ...item.prefixes.map((m) => extractGrantedSkillFromModLine(m.text)).filter((v): v is string => Boolean(v)),
        ...item.suffixes.map((m) => extractGrantedSkillFromModLine(m.text)).filter((v): v is string => Boolean(v)),
      ];
      if (declared.some((g) => g.toLowerCase() === skill.name.trim().toLowerCase())) {
        registerGranted({
          skillName: skill.name,
          slot,
          itemName: item.name,
          detectionSource: uniqueEntry?.grantedSkills?.some(
            (g) => g.toLowerCase() === skill.name.trim().toLowerCase()
          )
            ? 'pob2'
            : 'mod_text',
        });
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // Source 3: Unique item signature skill name match (e.g. "Fangs of Agnar" <-> "Agnar")
    for (const slot of EQUIPMENT_SLOTS) {
      const item = equipment[slot];
      if (!item) continue;
      if (inferItemGrantedSkillMatch(skill.name, item)) {
        registerGranted({
          skillName: skill.name,
          slot,
          itemName: item.name,
          detectionSource: 'inferred',
        });
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // Source 4: Authoritative PoB2 `fromItem = true` flag (e.g. Heart of Ice, Cast on Melee Kill)
    const catalogEntry = lookupGem(skill.name);
    if (catalogEntry?.fromItem && !catalogEntry.isBasicOrInnate) {
      registerGranted({
        skillName: skill.name,
        slot: 'amulet',
        itemName: 'objeto equipado (fromItem en PoB2)',
        detectionSource: 'inferred',
      });
    }
  }

  // 2b. Basic weapon attacks & innate weapon/dual-wield/shield skills (0 Spirit, cannot be removed)
  const basicOrInnateSkills: BasicOrInnateSkillInfo[] = [];
  for (const skill of build.skills) {
    const info = getBasicOrWeaponInnateInfo(skill.name);
    if (info) basicOrInnateSkills.push(info);
  }

  // 3. Spirit budget summary
  const pobSpiritTotal = readExtendedStat(ext, ['Spirit', 'TotalSpirit']);
  const pobSpiritUnreserved = readExtendedStat(ext, [
    'SpiritUnreserved',
    'UnreservedSpirit',
  ]);
  const pobSpiritReserved = readExtendedStat(ext, [
    'SpiritReserved',
    'ReservedSpirit',
  ]);

  const spiritTotal = pobSpiritTotal ?? 100 + flatGearSpirit;
  const spiritUnreserved = pobSpiritUnreserved;
  const spiritReserved =
    pobSpiritReserved ??
    (pobSpiritTotal !== null && pobSpiritUnreserved !== null
      ? Math.max(0, pobSpiritTotal - pobSpiritUnreserved)
      : null);

  const spiritSkills: ActiveSpiritSkill[] = build.skills
    .filter((s) => s.isSpiritSkill || isSpiritGemName(s.name))
    .map((s) => {
      const granted = grantedBySkillLower.get(s.name.trim().toLowerCase());
      return {
        name: s.name,
        ...(granted ? { grantedByItem: granted.itemName, grantedBySlot: granted.slot } : {}),
      };
    });

  // 4. Attributes budget summary
  const pobStr = readExtendedStat(ext, ['Str', 'Strength']);
  const pobDex = readExtendedStat(ext, ['Dex', 'Dexterity']);
  const pobInt = readExtendedStat(ext, ['Int', 'Intelligence']);
  let treeStr = 0;
  let treeDex = 0;
  let treeInt = 0;

  // PoE2 travel attribute nodes give +5 to the chosen attribute
  for (const choice of Object.values(build.passiveTree.attributeSelections ?? {})) {
    if (choice === 'str') treeStr += 5;
    else if (choice === 'dex') treeDex += 5;
    else if (choice === 'int') treeInt += 5;
  }
  if (treeData && treeData.nodeMap.size > 0) {
    const allIds = new Set<number>([
      ...build.passiveTree.allocatedNodeIds,
      ...(build.passiveTree.weaponSet1NodeIds ?? []),
      ...(build.passiveTree.weaponSet2NodeIds ?? []),
    ]);
    for (const id of allIds) {
      const node = treeData.nodeMap.get(id);
      if (!node || node.isGenericAttribute) continue;
      for (const stat of node.stats) {
        const d = parseAttributeDeltaFromText(stat);
        treeStr += d.str;
        treeDex += d.dex;
        treeInt += d.int;
      }
    }
  }

  const hasPobAttrs = pobStr !== null && pobDex !== null && pobInt !== null;
  const str = pobStr ?? gearAttrSum.str + jewelAttrSum.str + treeStr;
  const dex = pobDex ?? gearAttrSum.dex + jewelAttrSum.dex + treeDex;
  const int = pobInt ?? gearAttrSum.int + jewelAttrSum.int + treeInt;

  const cleanReqStr = readExtendedStat(ext, ['ReqStr']);
  const cleanReqDex = readExtendedStat(ext, ['ReqDex']);
  const cleanReqInt = readExtendedStat(ext, ['ReqInt']);

  return {
    spirit: {
      total: spiritTotal,
      reserved: spiritReserved,
      unreserved: spiritUnreserved,
      source: pobSpiritTotal !== null ? 'pob2' : 'estimated',
      gearContributors: spiritGearContributors,
      spiritSkills,
    },
    attributes: {
      str,
      dex,
      int,
      reqStr: cleanReqStr,
      reqDex: cleanReqDex,
      reqInt: cleanReqInt,
      slackStr: cleanReqStr !== null ? str - cleanReqStr : null,
      slackDex: cleanReqDex !== null ? dex - cleanReqDex : null,
      slackInt: cleanReqInt !== null ? int - cleanReqInt : null,
      source: hasPobAttrs ? 'pob2' : 'estimated',
      bySlot,
    },
    itemGrantedSkills,
    basicOrInnateSkills,
  };
}

/**
 * Formats build constraints as concise Spanish bullets for Chat IA & Patch prompts.
 */
export function formatConstraintsForPrompt(c: BuildConstraintsSummary): string {
  const spiritLine =
    c.spirit.unreserved !== null
      ? `Spirit (${c.spirit.source}): ${c.spirit.total} total, ${c.spirit.reserved ?? c.spirit.total - c.spirit.unreserved} reservado, ${c.spirit.unreserved} libre.`
      : `Spirit (${c.spirit.source}): ~${c.spirit.total} total (libre no exportado en la build; confirma antes de añadir otra gema de Spirit).`;
  const spiritSkillsText =
    c.spirit.spiritSkills.length > 0
      ? c.spirit.spiritSkills.map((s) => s.name).join(', ')
      : 'ninguna detectada';
  const spiritGearText =
    c.spirit.gearContributors.length > 0
      ? c.spirit.gearContributors
          .map((g) => `${g.slot}:${g.itemName} (+${g.amount})`)
          .join(', ')
      : 'ninguno detectado';

  const attrPart = (label: string, val: number, req: number | null, slack: number | null) =>
    req !== null && slack !== null
      ? `${label} ${val} (req ${req}, margen ${slack >= 0 ? `+${slack}` : slack})`
      : `${label} ${val}`;
  const attrLine = `Atributos (${c.attributes.source}): ${attrPart('STR', c.attributes.str, c.attributes.reqStr, c.attributes.slackStr)} | ${attrPart('DEX', c.attributes.dex, c.attributes.reqDex, c.attributes.slackDex)} | ${attrPart('INT', c.attributes.int, c.attributes.reqInt, c.attributes.slackInt)}`;
  const attrBySlotText = Object.entries(c.attributes.bySlot)
    .map(([slot, info]) => {
      if (!info) return '';
      const bits: string[] = [];
      if (info.str) bits.push(`${info.str > 0 ? '+' : ''}${info.str} STR`);
      if (info.dex) bits.push(`${info.dex > 0 ? '+' : ''}${info.dex} DEX`);
      if (info.int) bits.push(`${info.int > 0 ? '+' : ''}${info.int} INT`);
      return `${slot}(${info.itemName}: ${bits.join('/')})`;
    })
    .filter(Boolean)
    .join(', ');

  const grantedText =
    c.itemGrantedSkills.length > 0
      ? c.itemGrantedSkills
          .map((g) => `${g.skillName} ← ${g.slot}:${g.itemName}`)
          .join(', ')
      : 'ninguna detectada';

  const basicInnateText =
    c.basicOrInnateSkills.length > 0
      ? c.basicOrInnateSkills
          .map((b) => `${b.skillName} (${b.reason})`)
          .join(', ')
      : 'ninguna detectada';

  return [
    spiritLine,
    `- Gemas de Spirit activas: ${spiritSkillsText}`,
    `- Fuentes de +Spirit en equipo/joyas: ${spiritGearText}`,
    attrLine,
    `- Aporte de atributos por pieza: ${attrBySlotText || 'ninguno detectado'}`,
    `- Ataques básicos / innatas de arma (0 Spirit, PROHIBIDO quitar o reemplazar): ${basicInnateText}`,
    `- Habilidades innatas otorgadas por equipo (NO quitar sin sustituir esa pieza): ${grantedText}`,
  ].join('\n');
}

export interface AttributeRebalanceSwap {
  nodeId: number;
  from: AttributeChoice;
  to: AttributeChoice;
  amount: 5;
}

export interface AttributeRebalanceDeficit {
  attr: AttributeChoice;
  current: number;
  required: number;
  missing: number;
  source: string;
}

export interface AttributeRebalanceSurplus {
  attr: AttributeChoice;
  current: number;
  required: number;
  slack: number;
}

export interface AttributeRebalancePlan {
  needed: boolean;
  summary: string;
  deficits: AttributeRebalanceDeficit[];
  surpluses: AttributeRebalanceSurplus[];
  swaps: AttributeRebalanceSwap[];
  netDelta: AttributeTotals;
  projected: AttributeTotals;
}

/**
 * Deterministically checks whether swapping existing `+5 STR/DEX/INT` travel nodes
 * in `passiveTree.attributeSelections` resolves attribute deficits (with 0 extra passive points).
 * Combines PoB2 `ReqStr`/`ReqDex`/`ReqInt` and equipped gem requirements.
 */
export function suggestAttributeNodeRebalance(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1,
  treeData?: PassiveTreeData | null
): AttributeRebalancePlan {
  const c = computeBuildConstraints(build, weaponSet, treeData);
  const current: AttributeTotals = {
    str: c.attributes.str,
    dex: c.attributes.dex,
    int: c.attributes.int,
  };

  // Start from PoB2 reqs (if present), then raise with highest equipped gem requirements
  const req: AttributeTotals = {
    str: c.attributes.reqStr ?? 0,
    dex: c.attributes.reqDex ?? 0,
    int: c.attributes.reqInt ?? 0,
  };
  const reqSource: Record<AttributeChoice, string> = {
    str: c.attributes.reqStr !== null ? 'requisitos PoB2' : 'gemas equipadas',
    dex: c.attributes.reqDex !== null ? 'requisitos PoB2' : 'gemas equipadas',
    int: c.attributes.reqInt !== null ? 'requisitos PoB2' : 'gemas equipadas',
  };

  for (const skill of build.skills) {
    if (getBasicOrWeaponInnateInfo(skill.name)) continue;
    const entry = lookupGem(skill.name);
    if (!entry) continue;
    const gReq = estimateGemAttributeReq(entry, skill.level);
    if (gReq.str > req.str) {
      req.str = gReq.str;
      reqSource.str = `${skill.name} Lv${skill.level}`;
    }
    if (gReq.dex > req.dex) {
      req.dex = gReq.dex;
      reqSource.dex = `${skill.name} Lv${skill.level}`;
    }
    if (gReq.int > req.int) {
      req.int = gReq.int;
      reqSource.int = `${skill.name} Lv${skill.level}`;
    }
  }

  const attrs: AttributeChoice[] = ['str', 'dex', 'int'];
  const deficits: AttributeRebalanceDeficit[] = [];
  const surpluses: AttributeRebalanceSurplus[] = [];

  for (const a of attrs) {
    const diff = current[a] - req[a];
    if (req[a] > 0 && diff < 0) {
      deficits.push({
        attr: a,
        current: current[a],
        required: req[a],
        missing: Math.abs(diff),
        source: reqSource[a],
      });
    } else if (diff >= 10) {
      surpluses.push({
        attr: a,
        current: current[a],
        required: req[a],
        slack: diff,
      });
    }
  }

  if (deficits.length === 0) {
    return {
      needed: false,
      summary: 'Todos los requisitos de STR/DEX/INT están cubiertos con los nodos actuales.',
      deficits: [],
      surpluses,
      swaps: [],
      netDelta: { str: 0, dex: 0, int: 0 },
      projected: { ...current },
    };
  }

  // Gather mutable +5 travel nodes from attributeSelections
  const attrSelections = build.passiveTree.attributeSelections ?? {};
  const nodesByAttr: Record<AttributeChoice, number[]> = { str: [], dex: [], int: [] };
  for (const [idStr, choice] of Object.entries(attrSelections)) {
    const nodeId = Number(idStr);
    if (!Number.isFinite(nodeId) || nodeId <= 0) continue;
    if (choice === 'str' || choice === 'dex' || choice === 'int') {
      nodesByAttr[choice].push(nodeId);
    }
  }

  const swaps: AttributeRebalanceSwap[] = [];
  const projected: AttributeTotals = { ...current };
  const remainingSlack: Record<AttributeChoice, number> = {
    str: Math.max(0, current.str - req.str),
    dex: Math.max(0, current.dex - req.dex),
    int: Math.max(0, current.int - req.int),
  };

  for (const def of deficits) {
    let stillMissing = def.missing;
    // Always draw first from the attribute with the largest surplus (>= 5 slack)
    while (stillMissing > 0) {
      const donor = attrs
        .filter((a) => a !== def.attr && remainingSlack[a] >= 5 && nodesByAttr[a].length > 0)
        .sort((a, b) => remainingSlack[b] - remainingSlack[a])[0];
      if (!donor) break;

      const nodeId = nodesByAttr[donor].pop()!;
      swaps.push({ nodeId, from: donor, to: def.attr, amount: 5 });
      remainingSlack[donor] -= 5;
      projected[donor] -= 5;
      projected[def.attr] += 5;
      stillMissing -= 5;
    }
  }

  const netDelta: AttributeTotals = {
    str: projected.str - current.str,
    dex: projected.dex - current.dex,
    int: projected.int - current.int,
  };

  const parts: string[] = [];
  if (swaps.length > 0) {
    const deltaBits = attrs
      .filter((a) => netDelta[a] !== 0)
      .map((a) => `${netDelta[a] > 0 ? '+' : ''}${netDelta[a]} ${a.toUpperCase()}`);
    parts.push(`Cambia ${swaps.length} nodo(s) +5 (${deltaBits.join(' / ')}) sin gastar puntos extra.`);
  } else {
    parts.push('Hay déficit de atributos, pero no hay suficientes nodos +5 de sobra para rebalancear sin tocar equipo.');
  }

  return {
    needed: true,
    summary: parts.join(' '),
    deficits,
    surpluses,
    swaps,
    netDelta,
    projected,
  };
}
