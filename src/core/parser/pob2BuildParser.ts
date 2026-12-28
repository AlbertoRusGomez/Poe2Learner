import {
  type CharacterBuild,
  type CharacterStats,
  type EquipmentSlot,
  type EquippedItem,
  type ItemMod,
  type ItemRarity,
  type SkillGroup,
  type SocketedJewel,
  type SocketedRune,
  type WeaponSetEquipment,
} from '@/types';
import { resolveGemIcon } from '@/core/gems/gemIcons';

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function getAttr(tag: string, attrName: string): string | undefined {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*"([^"]*)"`, 'i');
  const m = tag.match(re);
  return m ? unescapeXml(m[1]) : undefined;
}

function inferStatKey(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('movement speed')) return 'movement_speed_pct';
  if (lower.includes('maximum life')) return 'maximum_life';
  if (lower.includes('energy shield')) return 'energy_shield';
  if (lower.includes('fire resistance')) return 'fire_resistance';
  if (lower.includes('cold resistance')) return 'cold_resistance';
  if (lower.includes('lightning resistance')) return 'lightning_resistance';
  if (lower.includes('chaos resistance')) return 'chaos_resistance';
  if (lower.includes('all elemental resistances')) return 'all_elemental_resistances';
  if (lower.includes('attack speed')) return 'attack_speed_pct';
  if (lower.includes('critical hit chance') || lower.includes('critical strike chance')) {
    return 'critical_chance_pct';
  }
  if (lower.includes('critical damage bonus') || lower.includes('critical strike multiplier')) {
    return 'critical_damage_pct';
  }
  if (lower.includes('strength')) return 'strength';
  if (lower.includes('dexterity')) return 'dexterity';
  if (lower.includes('intelligence')) return 'intelligence';
  return 'explicit';
}

function isLikelySuffix(text: string): boolean {
  const lower = text.toLowerCase();
  return /resistance|strength|dexterity|intelligence|all attributes|attack speed|cast speed|critical|accuracy|life regeneration|mana regeneration|reduced attribute requirements|rarity of items|stun threshold|freeze threshold|ignite chance|chill duration|shock chance|bleed|poison|skill speed|cooldown recovery/.test(
    lower
  );
}

function makeItemMod(text: string, idPrefix: string, index: number): ItemMod {
  const numMatch = text.match(/([+-]?\d+(?:\.\d+)?)/);
  return {
    id: `${idPrefix}-${index}`,
    text,
    statKey: inferStatKey(text),
    tier: 1,
    value: numMatch ? Number(numMatch[1]) : 0,
    tags: [],
  };
}

function stripPobTags(line: string): string {
  return line
    .replace(/\{[^}]*\}/g, '')
    .replace(/<<[^>]+>>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPobMetadataLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.startsWith('<')) return true;
  return (
    /^(?:Unique ID|Selected Variant|Has Alt Variant|Variant|League|Radius|Limited to|Quality|LevelReq|Armour|Evasion(?: Rating)?|Energy ?Shield|Block(?: Chance)?|Physical Damage|Elemental Damage|Chaos Damage|Critical (?:Strike|Hit) Chance|Attacks per Second|Weapon Range|Reload Time|Spirit|Charm Slots|Runic Ward|Crafted|Prefix|Suffix|BasePercentile|Catalyst|CatalystQuality|Talisman Tier|Rune|Soul Core|Socketed|Note|Source|Implicits|Item Level|Sockets|Movement Speed|Uses|Lasts|Recovers):/i.test(
      trimmed
    ) ||
    /^(?:Corrupted|Mirrored|Unidentified|Desecrated|Sanctified|Shaper Item|Elder Item|Fractured Item|Synthesised Item|--------)$/i.test(
      trimmed
    )
  );
}

function parseItemBlock(rawText: string, itemId: string, slot: EquipmentSlot): EquippedItem | null {
  const lines = rawText
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  let rarity: ItemRarity = 'rare';
  let idx = 0;

  if (/^Rarity:\s*/i.test(lines[0])) {
    const r = lines[0].replace(/^Rarity:\s*/i, '').trim().toLowerCase();
    if (r === 'unique') rarity = 'unique';
    else if (r === 'rare') rarity = 'rare';
    else if (r === 'magic') rarity = 'magic';
    else rarity = 'normal';
    idx = 1;
  }

  const name = stripPobTags(lines[idx] ?? 'Unnamed Item');
  const baseType =
    lines[idx + 1] && !lines[idx + 1].includes(':')
      ? stripPobTags(lines[idx + 1])
      : name;
  idx = baseType !== name ? idx + 2 : idx + 1;

  let ilvl = 80;
  let implicitsCount = 0;
  let hasImplicitsHeader = false;
  let afterImplicitsHeader = false;
  let maxRuneSockets: number | undefined;
  let spirit: number | undefined;
  const grantedSkills: string[] = [];
  const runes: SocketedRune[] = [];
  const modLines: string[] = [];

  for (let i = idx; i < lines.length; i += 1) {
    const line = lines[i];

    if (/^Item Level:\s*(\d+)/i.test(line)) {
      const m = line.match(/(\d+)/);
      if (m) ilvl = Math.max(1, Number(m[1]));
      continue;
    }
    if (/^Spirit:\s*(\d+)/i.test(line)) {
      const m = line.match(/(\d+)/);
      if (m && Number(m[1]) > 0) spirit = Number(m[1]);
      continue;
    }
    if (/^Sockets:\s*(.+)/i.test(line)) {
      const m = line.match(/^Sockets:\s*(.+)/i);
      if (m) {
        const count = m[1].split(/[\s-]+/).filter(Boolean).length;
        if (count > 0) maxRuneSockets = Math.min(4, count);
      }
      continue;
    }
    if (/^(?:Rune|Soul Core):\s*(.+)/i.test(line)) {
      const rName = stripPobTags(line.replace(/^(?:Rune|Soul Core):\s*/i, ''));
      if (rName) runes.push({ name: rName });
      continue;
    }
    if (/^Implicits:\s*(\d+)/i.test(line)) {
      const m = line.match(/(\d+)/);
      if (m) implicitsCount = Number(m[1]);
      hasImplicitsHeader = true;
      afterImplicitsHeader = true;
      continue;
    }

    // In PoB2 XML, ALL lines before `Implicits: N` are header/metadata (`Prefix:`, `Suffix:`, `Variant:`, etc.)
    if (isPobMetadataLine(line)) continue;
    if (!afterImplicitsHeader && /^Implicits:/i.test(lines.slice(i).join('\n'))) {
      continue;
    }

    const cleaned = stripPobTags(line);
    if (!cleaned) continue;
    const grantsMatch = cleaned.match(
      /^Grants\s+(?:Level\s+\d+\s+)?(.+?)(?:\s+Skill)?$/i
    );
    if (grantsMatch?.[1]) {
      const gName = grantsMatch[1].trim();
      if (gName && !grantedSkills.some((s) => s.toLowerCase() === gName.toLowerCase())) {
        grantedSkills.push(gName);
      }
    }
    modLines.push(cleaned);
  }

  // Fallback for rare XML blocks missing `Implicits: N`: strip any header-like lines already filtered above
  const implicits = (hasImplicitsHeader ? modLines.slice(0, implicitsCount) : [])
    .map((text, i) => makeItemMod(text, `${slot}-imp`, i));
  const explicitTexts = hasImplicitsHeader ? modLines.slice(implicitsCount) : modLines;

  const prefixes: ItemMod[] = [];
  const suffixes: ItemMod[] = [];
  const maxPerSide = rarity === 'rare' ? 3 : rarity === 'magic' ? 1 : 12;

  explicitTexts.forEach((text, i) => {
    const preferSuffix = isLikelySuffix(text);
    if (preferSuffix && suffixes.length < maxPerSide) {
      suffixes.push(makeItemMod(text, `${slot}-suf`, i));
    } else if (!preferSuffix && prefixes.length < maxPerSide) {
      prefixes.push(makeItemMod(text, `${slot}-pre`, i));
    } else if (prefixes.length < maxPerSide) {
      prefixes.push(makeItemMod(text, `${slot}-pre`, i));
    } else if (suffixes.length < maxPerSide) {
      suffixes.push(makeItemMod(text, `${slot}-suf`, i));
    }
  });

  return {
    id: `pob2-${itemId}-${slot}`,
    name,
    baseType,
    rarity,
    ilvl,
    slot,
    ...(maxRuneSockets !== undefined ? { maxRuneSockets } : {}),
    ...(runes.length > 0 ? { runes } : {}),
    ...(spirit !== undefined ? { spirit } : {}),
    ...(grantedSkills.length > 0 ? { grantedSkills } : {}),
    implicits,
    prefixes,
    suffixes,
  };
}

function mapSlotName(slotName: string): { slot: EquipmentSlot; set: 1 | 2 } | null {
  const s = slotName.trim().toLowerCase();
  if (s === 'weapon 1') return { slot: 'weapon1', set: 1 };
  if (s === 'weapon 2') return { slot: 'weapon2', set: 1 };
  if (s === 'weapon 1 swap') return { slot: 'weapon1', set: 2 };
  if (s === 'weapon 2 swap') return { slot: 'weapon2', set: 2 };
  if (s === 'helmet') return { slot: 'helm', set: 1 };
  if (s === 'body armour') return { slot: 'body', set: 1 };
  if (s === 'gloves') return { slot: 'gloves', set: 1 };
  if (s === 'boots') return { slot: 'boots', set: 1 };
  if (s === 'belt') return { slot: 'belt', set: 1 };
  if (s === 'amulet') return { slot: 'amulet', set: 1 };
  if (s === 'ring 1') return { slot: 'ring1', set: 1 };
  if (s === 'ring 2') return { slot: 'ring2', set: 1 };
  return null;
}

function parseMasteryEffects(raw: string | undefined): Record<number, number> | undefined {
  if (!raw) return undefined;
  const result: Record<number, number> = {};
  const matches = raw.matchAll(/\{(\d+)\s*,\s*(\d+)\}/g);
  for (const m of matches) {
    const nodeId = Number(m[1]);
    const effectId = Number(m[2]);
    if (Number.isFinite(nodeId) && Number.isFinite(effectId)) {
      result[nodeId] = effectId;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function isSupportGemTag(tag: string, name: string): boolean {
  const skillId = getAttr(tag, 'skillId') ?? '';
  const gemId = getAttr(tag, 'gemId') ?? '';
  const supportFlag = getAttr(tag, 'support');
  if (supportFlag === 'true') return true;
  if (/support/i.test(skillId) || /support/i.test(gemId)) return true;

  const entry = resolveGemIcon(name);
  if (entry?.kind === 'support') return true;
  if (entry?.kind === 'skill' || entry?.kind === 'spirit') return false;
  return false;
}

/**
 * Decodes a PoB2 share/export code (URL-safe Base64 + zlib deflate) into raw XML
 * inside the browser/renderer using the native Web `DecompressionStream` API.
 */
export async function decodePob2CodeInBrowser(code: string): Promise<string> {
  const cleaned = code.trim().replace(/\s+/g, '');
  if (!cleaned) {
    throw new Error('Pega un código de exportación de PoB2 antes de importar.');
  }
  if (cleaned.startsWith('<?xml') || cleaned.startsWith('<PathOfBuilding')) {
    return cleaned;
  }

  const base64 = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error('El código de PoB2 no es un Base64 válido.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Tu entorno no soporta descompresión deflate; usa la app de escritorio o un archivo .xml.');
  }

  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const text = await new Response(stream).text();
  if (!text.includes('<PathOfBuilding')) {
    throw new Error('El contenido descomprimido no parece ser una build válida de Path of Building 2.');
  }
  return text;
}

/**
 * Parses a Path of Building Community (PoE2) XML document into a `CharacterBuild`.
 */
export function parsePob2XmlToBuild(xml: string, fallbackName = 'PoB2 Build'): CharacterBuild {
  const trimmed = xml.trim();
  if (!trimmed.includes('<PathOfBuilding')) {
    throw new Error('El archivo no es un XML válido de Path of Building 2.');
  }

  // 1. <Build ...> & <PlayerStat .../>
  const buildTagMatch = trimmed.match(/<Build\b([^>]*)>/i);
  const buildTag = buildTagMatch ? buildTagMatch[0] : '';
  const level = Math.max(1, Math.min(100, Number(getAttr(buildTag, 'level') ?? 1) || 1));
  const charClass = getAttr(buildTag, 'className') || 'Unknown';
  const rawAsc = getAttr(buildTag, 'ascendClassName');
  const ascendancy = rawAsc && rawAsc.toLowerCase() !== 'none' ? rawAsc : undefined;

  const statsMap: Record<string, number> = {};
  for (const m of trimmed.matchAll(/<PlayerStat\b([^>]*)\/?>/gi)) {
    const stat = getAttr(m[0], 'stat');
    const val = Number(getAttr(m[0], 'value'));
    if (stat && Number.isFinite(val)) {
      statsMap[stat] = val;
    }
  }

  const capRes = (currentRaw: number, overcapRaw: number) => ({
    current: Math.round(currentRaw),
    overcap: Math.max(0, Math.round(overcapRaw)),
  });

  const computedStats: CharacterStats = {
    life: Math.round(statsMap.Life ?? 0),
    energyShield: Math.round(statsMap.EnergyShield ?? 0),
    mana: Math.round(statsMap.Mana ?? 0),
    armour: Math.round(statsMap.Armour ?? 0),
    evasion: Math.round(statsMap.Evasion ?? 0),
    resistances: {
      fire: capRes(statsMap.FireResist ?? 0, statsMap.FireResistOverCap ?? 0),
      cold: capRes(statsMap.ColdResist ?? 0, statsMap.ColdResistOverCap ?? 0),
      lightning: capRes(statsMap.LightningResist ?? 0, statsMap.LightningResistOverCap ?? 0),
      chaos: capRes(statsMap.ChaosResist ?? 0, statsMap.ChaosResistOverCap ?? 0),
    },
    dpsEstimate: Math.round(
      statsMap.CombinedDPS ??
        statsMap.FullDPS ??
        statsMap.TotalDPS ??
        statsMap.TotalDotDPS ??
        statsMap.WithBleedDPS ??
        statsMap.WithPoisonDPS ??
        statsMap.WithIgniteDPS ??
        statsMap.BleedDPS ??
        statsMap.PoisonDPS ??
        statsMap.IgniteDPS ??
        statsMap.AverageDamage ??
        0
    ),
    ...(Object.keys(statsMap).length > 0 ? { extendedStats: statsMap } : {}),
  };

  // 2. <Tree> active <Spec>
  const treeBlockMatch = trimmed.match(/<Tree\b([^>]*)>([\s\S]*?)<\/Tree>/i);
  const treeOpenTag = treeBlockMatch ? treeBlockMatch[1] : '';
  const treeBlock = treeBlockMatch ? treeBlockMatch[2] : '';
  const activeSpecId = getAttr(treeOpenTag, 'activeSpec') ?? '1';
  const specMatches = Array.from(treeBlock.matchAll(/<Spec\b([^>]*)>/gi));
  const activeSpecTag =
    specMatches[Math.max(0, Number(activeSpecId) - 1)]?.[0] ?? specMatches[0]?.[0] ?? '';

  const nodesStr = getAttr(activeSpecTag, 'nodes') ?? '';
  const allocatedNodeIds = nodesStr
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  const masterySelections = parseMasteryEffects(getAttr(activeSpecTag, 'masteryEffects'));

  // 3. <Items> raw blocks + active <ItemSet>
  const itemsBlockMatch = trimmed.match(/<Items\b([^>]*)>([\s\S]*?)<\/Items>/i);
  const itemsOpenTag = itemsBlockMatch ? itemsBlockMatch[1] : '';
  const itemsBlock = itemsBlockMatch ? itemsBlockMatch[2] : '';
  const rawItemsById = new Map<string, string>();
  for (const m of itemsBlock.matchAll(/<Item\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/Item>/gi)) {
    const cleanedInner = unescapeXml(m[2]).replace(/<[^>]+>/g, '');
    rawItemsById.set(m[1], cleanedInner);
  }

  const equipment: Record<EquipmentSlot, EquippedItem | null> = {
    weapon1: null,
    weapon2: null,
    helm: null,
    body: null,
    gloves: null,
    boots: null,
    belt: null,
    amulet: null,
    ring1: null,
    ring2: null,
  };
  const set2: WeaponSetEquipment = {};
  const jewels: Record<number, SocketedJewel> = {};
  const itemIdToEquipped = new Map<string, { slot: EquipmentSlot; name: string }>();

  const activeItemSetId = getAttr(itemsOpenTag, 'activeItemSet') ?? '1';
  const itemSetMatch =
    itemsBlock.match(
      new RegExp(`<ItemSet\\b[^>]*\\bid="${activeItemSetId}"[^>]*>([\\s\\S]*?)<\\/ItemSet>`, 'i')
    ) ?? itemsBlock.match(/<ItemSet\b[^>]*>([\s\S]*?)<\/ItemSet>/i);
  const itemSetContent = itemSetMatch ? itemSetMatch[1] : itemsBlock;

  for (const m of itemSetContent.matchAll(/<Slot\b([^>]*)\/?>/gi)) {
    const tag = m[0];
    const slotName = getAttr(tag, 'name') ?? '';
    const itemId = getAttr(tag, 'itemId') ?? '';
    if (!itemId || itemId === '0') continue;
    const rawItemText = rawItemsById.get(itemId);
    if (!rawItemText) continue;

    // Jewel slots inside ItemSet (e.g. "Jewel 12345")
    const jewelMatch = slotName.match(/jewel\s+(\d+)/i);
    if (jewelMatch) {
      const nodeId = Number(jewelMatch[1]);
      const parsed = parseItemBlock(rawItemText, itemId, 'ring1');
      if (parsed && Number.isFinite(nodeId) && nodeId > 0) {
        jewels[nodeId] = {
          name: parsed.name,
          rarity: parsed.rarity,
          baseType: parsed.baseType,
          stats: [...parsed.implicits, ...parsed.prefixes, ...parsed.suffixes].map((mod) => mod.text),
        };
      }
      continue;
    }

    const mapped = mapSlotName(slotName);
    if (!mapped) continue;
    const item = parseItemBlock(rawItemText, itemId, mapped.slot);
    if (!item) continue;
    if (mapped.set === 2) {
      if (mapped.slot === 'weapon1' || mapped.slot === 'weapon2') set2[mapped.slot] = item;
    } else {
      equipment[mapped.slot] = item;
    }
    itemIdToEquipped.set(itemId, { slot: mapped.slot, name: item.name });
  }

  // Also parse <Socket nodeId="..." itemId="..."/> inside <Tree><Spec>
  for (const m of treeBlock.matchAll(/<Socket\b([^>]*)\/?>/gi)) {
    const nodeId = Number(getAttr(m[0], 'nodeId'));
    const itemId = getAttr(m[0], 'itemId') ?? '';
    if (!Number.isFinite(nodeId) || nodeId <= 0 || !itemId || itemId === '0') continue;
    if (jewels[nodeId]) continue;
    const rawItemText = rawItemsById.get(itemId);
    if (!rawItemText) continue;
    const parsed = parseItemBlock(rawItemText, itemId, 'ring1');
    if (parsed) {
      jewels[nodeId] = {
        name: parsed.name,
        rarity: parsed.rarity,
        baseType: parsed.baseType,
        stats: [...parsed.implicits, ...parsed.prefixes, ...parsed.suffixes].map((mod) => mod.text),
      };
    }
  }

  // 4. <Skills> active <SkillSet>
  const skillsBlockMatch = trimmed.match(/<Skills\b([^>]*)>([\s\S]*?)<\/Skills>/i);
  const skillsOpenTag = skillsBlockMatch ? skillsBlockMatch[1] : '';
  const skillsBlock = skillsBlockMatch ? skillsBlockMatch[2] : '';
  const activeSkillSetId = getAttr(skillsOpenTag, 'activeSkillSet') ?? '1';
  const skillSetMatch =
    skillsBlock.match(
      new RegExp(`<SkillSet\\b[^>]*\\bid="${activeSkillSetId}"[^>]*>([\\s\\S]*?)<\\/SkillSet>`, 'i')
    ) ?? skillsBlock.match(/<SkillSet\b[^>]*>([\s\S]*?)<\/SkillSet>/i);
  const skillSetContent = skillSetMatch ? skillSetMatch[1] : skillsBlock;

  const skillsByName = new Map<string, SkillGroup>();
  for (const skillMatch of skillSetContent.matchAll(/<Skill\b([^>]*)>([\s\S]*?)<\/Skill>/gi)) {
    const skillOpenAttrs = skillMatch[1];
    if (getAttr(skillOpenAttrs, 'enabled') === 'false') continue;
    const rawSource = (getAttr(skillOpenAttrs, 'source') ?? '').trim();
    let grantedBySlot: EquipmentSlot | undefined;
    let grantedByItem: string | undefined;
    if (/^Item:/i.test(rawSource)) {
      const parts = rawSource.split(':');
      const srcItemId = parts[1]?.trim();
      const srcItemName = parts.slice(2).join(':').trim();
      const mappedItem = srcItemId ? itemIdToEquipped.get(srcItemId) : undefined;
      if (mappedItem) {
        grantedBySlot = mappedItem.slot;
        grantedByItem = mappedItem.name;
      } else if (srcItemName) {
        grantedByItem = srcItemName;
        for (const [slotKey, eq] of Object.entries(equipment)) {
          if (eq && eq.name.toLowerCase() === srcItemName.toLowerCase()) {
            grantedBySlot = slotKey as EquipmentSlot;
            break;
          }
        }
      }
    }
    const inner = skillMatch[2];
    const gemTags = Array.from(inner.matchAll(/<Gem\b([^>]*)\/?>/gi)).map((g) => g[0]);
    const enabledGems = gemTags.filter((g) => getAttr(g, 'enabled') !== 'false');
    if (enabledGems.length === 0) continue;

    let activeGemTag: string | null = null;
    const supportNames: string[] = [];

    enabledGems.forEach((gTag, gIdx) => {
      const nameSpec = (getAttr(gTag, 'nameSpec') ?? '').trim();
      if (!nameSpec) return;
      const isSupport = isSupportGemTag(gTag, nameSpec);
      if (!isSupport && !activeGemTag) {
        activeGemTag = gTag;
      } else if (isSupport || (activeGemTag && gTag !== activeGemTag)) {
        supportNames.push(nameSpec);
      } else if (gIdx === 0) {
        activeGemTag = gTag;
      } else {
        supportNames.push(nameSpec);
      }
    });

    if (!activeGemTag) activeGemTag = enabledGems[0];
    const activeName = (getAttr(activeGemTag, 'nameSpec') ?? '').trim();
    if (!activeName) continue;
    const gemLevel = Math.max(1, Math.min(24, Number(getAttr(activeGemTag, 'level') ?? 1) || 1));
    const rawQuality = getAttr(activeGemTag, 'quality');
    const quality =
      rawQuality !== undefined && Number.isFinite(Number(rawQuality))
        ? Math.max(0, Math.min(20, Math.round(Number(rawQuality))))
        : undefined;

    const isSpiritSkill = resolveGemIcon(activeName)?.kind === 'spirit' || undefined;
    const candidate: SkillGroup = {
      name: activeName,
      level: gemLevel,
      ...(quality !== undefined ? { quality } : {}),
      ...(grantedBySlot ? { grantedBySlot } : {}),
      ...(grantedByItem ? { grantedByItem } : {}),
      ...(isSpiritSkill ? { isSpiritSkill: true } : {}),
      supports: Array.from(
        new Set(supportNames.filter((s) => s.toLowerCase() !== activeName.toLowerCase()))
      ),
    };

    // Deduplicate skills repeated across PoB2 weapon sets / snapshots: keep the richest entry
    const key = activeName.toLowerCase();
    const existing = skillsByName.get(key);
    if (!existing) {
      skillsByName.set(key, candidate);
    } else {
      const candidateScore =
        candidate.supports.length * 100 + candidate.level * 5 + (candidate.quality ?? 0);
      const existingScore =
        existing.supports.length * 100 + existing.level * 5 + (existing.quality ?? 0);
      if (candidateScore > existingScore) {
        skillsByName.set(key, {
          ...candidate,
          grantedBySlot: candidate.grantedBySlot ?? existing.grantedBySlot,
          grantedByItem: candidate.grantedByItem ?? existing.grantedByItem,
          isSpiritSkill: candidate.isSpiritSkill ?? existing.isSpiritSkill,
        });
      } else if (!existing.grantedByItem && candidate.grantedByItem) {
        skillsByName.set(key, {
          ...existing,
          grantedBySlot: existing.grantedBySlot ?? candidate.grantedBySlot,
          grantedByItem: candidate.grantedByItem,
          isSpiritSkill: existing.isSpiritSkill ?? candidate.isSpiritSkill,
        });
      }
    }
  }
  const skills: SkillGroup[] = Array.from(skillsByName.values());

  const rawBaseName = fallbackName.replace(/\.(xml|pob2?)$/i, '').trim();
  const cleanName =
    rawBaseName && rawBaseName.toLowerCase() !== 'pob2 build'
      ? rawBaseName
      : `${ascendancy ?? charClass}${skills[0]?.name ? ` ${skills[0].name}` : ` Lv${level}`}`;
  const slug = cleanName.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 48);

  return {
    id: `pob2-${slug}-${Date.now()}`,
    name: cleanName,
    class: charClass,
    ...(ascendancy ? { ascendancy } : {}),
    level,
    passiveTree: {
      allocatedNodeIds,
      ...(Object.keys(jewels).length > 0 ? { jewels } : {}),
      ...(masterySelections ? { masterySelections } : {}),
    },
    equipment,
    ...(set2.weapon1 || set2.weapon2 ? { weaponSets: { set2 } } : {}),
    skills,
    computedStats,
  };
}
