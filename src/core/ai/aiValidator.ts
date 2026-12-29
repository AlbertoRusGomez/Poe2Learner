import type {
  AiAnalysisReport,
  AiOptimizationPreference,
  AiRecommendation,
  AiValidationSummary,
} from '../../types/ai';
import {
  EQUIPMENT_SLOTS,
  type ActiveWeaponSet,
  type CharacterBuild,
  type EquipmentSlot,
} from '../../types/build';
import {
  checkSupportCompatibility,
  estimateGemAttributeReq,
  lookupGem,
} from '../gems/gemCatalog';
import { isTwoHandedWeapon } from '../optimizer/buildAnalyzer';
import {
  computeBuildConstraints,
  estimateSpiritReservation,
  getBasicOrWeaponInnateInfo,
  isSpiritGemName,
  parseAttributeDeltaFromText,
  parseFlatSpiritFromText,
} from '../optimizer/buildConstraints';
import {
  getDisconnectedAllocatedNodeIds,
  getNodePreferenceConflicts,
} from '../optimizer/passiveTreePlanner';
import type { PassiveTreeData } from '../passive-tree/treeData';
import { getEquipmentForWeaponSet } from '../stats/statsCalculator';

function hasGiantsBloodKeystone(
  build: CharacterBuild,
  treeData?: PassiveTreeData | null
): boolean {
  if (!treeData || treeData.nodeMap.size === 0) return false;
  const allocated = new Set<number>([
    ...build.passiveTree.allocatedNodeIds,
    ...(build.passiveTree.weaponSet1NodeIds ?? []),
    ...(build.passiveTree.weaponSet2NodeIds ?? []),
  ]);
  for (const id of allocated) {
    const node = treeData.nodeMap.get(id);
    if (node && /giant'?s\s+blood/i.test(node.name)) {
      return true;
    }
  }
  return false;
}

const FAKE_SUPPORT_GEM_PATTERNS: RegExp[] = [
  /\b(?:gema(?:\s+de)?\s+soporte|soporte|support(?:\s+gem)?)\s*(?:de\s+|called\s+|named\s+|["'«`])?(?:chaos|fire|cold|lightning|elemental)\s+resistance/i,
  /(?:añade|añadir|agrega|agregar|equipa|equipar|usa|usar|pon|poner|add|insert|link)[^.;,\n]{0,35}(?:["'«`])?(?:chaos|fire|cold|lightning|elemental)\s+resistance(?:["'»`])?\s*(?:como\s+)?(?:soporte|gema)/i,
  /["'«`](?:chaos|fire|cold|lightning|elemental)\s+resistance["'»`]/i,
];

const INVALID_TRIGGER_GEM_WARNINGS: Array<{ pattern: RegExp; badName: string; replacement: string; hint: string }> = [
  {
    pattern: /\bcast[\s-]+on[\s-]+(?:damage(?:\s+taken)?|dmg)\b/gi,
    badName: 'Cast on Damage',
    replacement: 'Cast on Elemental Ailment',
    hint: 'Cast on Elemental Ailment o Cast on Critical',
  },
  {
    pattern: /\bcast[\s-]+when[\s-]+damage[\s-]+taken\b|\bcwdt?\b/gi,
    badName: 'Cast when Damage Taken',
    replacement: 'Cast on Block',
    hint: 'Cast on Block / Cast on Charm Use / Cast on Dodge',
  },
  {
    pattern: /\bcast[\s-]+on[\s-]+hit\b/gi,
    badName: 'Cast on Hit',
    replacement: 'Cast on Critical',
    hint: 'Cast on Critical o Cast on Elemental Ailment',
  },
  {
    pattern: /\bcast[\s-]+on[\s-]+(?:freeze|shock|ignite)\b/gi,
    badName: 'Cast on Freeze/Shock/Ignite',
    replacement: 'Cast on Elemental Ailment',
    hint: 'Cast on Elemental Ailment',
  },
];

function hasInvalidTriggerGem(text: string): boolean {
  return INVALID_TRIGGER_GEM_WARNINGS.some((rule) => {
    rule.pattern.lastIndex = 0;
    return rule.pattern.test(text);
  });
}

/**
 * Deterministically replaces hallucinated/PoE1 trigger gem names (such as
 * "Cast on Damage", "CWDT", "Cast on Hit", "Cast on Freeze/Shock/Ignite")
 * with valid PoE2 Meta-gem names. Used on chat replies and report prose.
 */
export function sanitizeInvalidPoE2GemMentions(text: string): {
  text: string;
  replacements: Array<{ from: string; to: string; hint: string }>;
} {
  let out = text;
  const replacements: Array<{ from: string; to: string; hint: string }> = [];
  const seen = new Set<string>();

  for (const rule of INVALID_TRIGGER_GEM_WARNINGS) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(out)) {
      rule.pattern.lastIndex = 0;
      out = out.replace(rule.pattern, rule.replacement);
      if (!seen.has(rule.badName)) {
        seen.add(rule.badName);
        replacements.push({
          from: rule.badName,
          to: rule.replacement,
          hint: rule.hint,
        });
      }
    }
  }

  return { text: out, replacements };
}

const ADD_ACTION_PATTERN =
  /\b(añad(?:e|ir)|agreg(?:a|ar)|equip(?:a|ar)|incluy(?:e|e|r)|incorpor(?:a|ar)|pon(?:er)?|enlaz(?:a|ar)|add|slot|link)\b/i;

const KEEP_OR_REMOVE_PATTERN =
  /\b(mant(?:én|ener)|conserv(?:a|ar)|ya\s+tienes|reemplaz(?:a|ar)|sustituy(?:e|e|r)|quit(?:a|ar)|retir(?:a|ar)|cambi(?:a|ar)\s+(?:el|la)?\s*soporte|replace|remove|keep)\b/i;

const FREE_SUFFIX_CLAIM_PATTERN =
  /(?<!\bno\s)(?<!\bsin\s)\b(?:tiene|hay|con|aprovecha(?:\s+el|\s+un)?|usa(?:\s+el|\s+un)?)\s+(?:un\s+)?(?:sufijo\s+libre|hueco\s+de\s+sufijo|free\s+suffix)\b/i;

const FREE_PREFIX_CLAIM_PATTERN =
  /(?<!\bno\s)(?<!\bsin\s)\b(?:tiene|hay|con|aprovecha(?:\s+el|\s+un)?|usa(?:\s+el|\s+un)?)\s+(?:un\s+)?(?:prefijo\s+libre|hueco\s+de\s+prefijo|free\s+prefix)\b/i;

const GENERIC_PASSIVE_TARGETS = [
  'atributos',
  'atributo',
  'attribute',
  'genéric',
  'generic',
  'joya',
  'jewel',
  'ascend',
  'árbol',
  'arbol',
  'tree',
  'set 1',
  'set 2',
  'weapon set',
  'evasión',
  'evasion',
  'caos',
  'chaos',
  'resistencia',
  'resistance',
  'vida',
  'life',
  'mana',
  'escudo',
  'energy shield',
  'zona',
  'cluster',
];

function matchEquipmentSlot(target: string | undefined): EquipmentSlot | null {
  if (!target) return null;
  const lower = target.toLowerCase();
  for (const slot of EQUIPMENT_SLOTS) {
    if (lower.includes(slot)) return slot;
  }
  if (lower.includes('helmet') || lower.includes('casco') || lower.includes('tiara')) return 'helm';
  if (lower.includes('body') || lower.includes('armour') || lower.includes('pechera') || lower.includes('jacket')) return 'body';
  if (lower.includes('boot') || lower.includes('bota') || lower.includes('shoes')) return 'boots';
  if (lower.includes('glove') || lower.includes('guante')) return 'gloves';
  if (lower.includes('belt') || lower.includes('cintur')) return 'belt';
  if (lower.includes('amulet') || lower.includes('amuleto')) return 'amulet';
  if (lower.includes('ring 1') || lower.includes('anillo 1')) return 'ring1';
  if (lower.includes('ring 2') || lower.includes('anillo 2')) return 'ring2';
  if (lower.includes('main hand') || lower.includes('weapon1')) return 'weapon1';
  if (lower.includes('off hand') || lower.includes('weapon2')) return 'weapon2';
  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSentences(text: string): string[] {
  return text
    .split(/[.;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Validates and filters LLM recommendations deterministically against the real build state
 * and official GGG passive tree node catalog (when loaded).
 */
export function validateAiReport(
  report: AiAnalysisReport,
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet,
  treeData?: PassiveTreeData | null,
  preferences?: AiOptimizationPreference[]
): { report: AiAnalysisReport; summary: AiValidationSummary } {
  const effectivePrefs = preferences ?? report.preferences ?? [];
  const equipment = getEquipmentForWeaponSet(build, weaponSet);
  const constraints = computeBuildConstraints(build, weaponSet, treeData);
  const spiritBySlot = new Map<EquipmentSlot, number>();
  for (const sc of constraints.spirit.gearContributors) {
    if (sc.slot !== 'jewel') {
      spiritBySlot.set(sc.slot, (spiritBySlot.get(sc.slot) ?? 0) + sc.amount);
    }
  }
  const equippedSkillNamesLower = new Set(build.skills.map((s) => s.name.trim().toLowerCase()));
  let filteredCount = 0;
  let flaggedCount = 0;

  // Build known passive node names set (official GGG nodes + socketed jewels)
  const usedGggTree = Boolean(treeData && treeData.nodeMap.size > 0);
  const knownNodeNames = new Set<string>();
  if (treeData && usedGggTree) {
    for (const node of treeData.nodeMap.values()) {
      if (node.name) {
        knownNodeNames.add(node.name.trim().toLowerCase());
      }
    }
  }
  for (const jewel of Object.values(build.passiveTree.jewels ?? {})) {
    if (jewel.name) knownNodeNames.add(jewel.name.trim().toLowerCase());
  }

  // Check whether Off Hand (weapon2) is blocked by a two-handed weapon without Giant's Blood
  const offHandBlockedByTwoHand =
    isTwoHandedWeapon(equipment.weapon1) && !hasGiantsBloodKeystone(build, treeData);

  // Detect disconnected passive islands enabled by jewels (e.g. From Nothing / Controlled Metamorphosis)
  const allAllocated = new Set<number>([
    ...build.passiveTree.allocatedNodeIds,
    ...(build.passiveTree.weaponSet1NodeIds ?? []),
    ...(build.passiveTree.weaponSet2NodeIds ?? []),
  ]);
  const disconnectedIds = getDisconnectedAllocatedNodeIds(treeData, allAllocated);
  const disconnectedJewels = Object.values(build.passiveTree.jewels ?? {}).filter(
    (j) =>
      j.enablesDisconnected ||
      /from nothing|controlled metamorphosis|megalomaniac|time-lost/i.test(
        `${j.name} ${j.baseType ?? ''}`
      )
  );
  const disconnectedJewelLabel =
    disconnectedJewels.length > 0
      ? disconnectedJewels.map((j) => j.name).join(', ')
      : 'la joya que permite asignar nodos desconectados';
  const mentionsJewelSwap = report.passiveTreeRecommendations.some((r) =>
    /(?:quit|retir|cambi|reemplaz|sustituy|remove|replace|swap)[^.;,\n]{0,40}(?:joya|jewel|from nothing|metamorphosis|megalomaniac)/i.test(
      `${r.title} ${r.recommendedChange}`
    )
  );

  // 1. Validate equipment recommendations (and deduplicate to max 1 entry per slot)
  const equipmentRecommendations: AiRecommendation[] = [];
  const seenEquipmentSlots = new Set<EquipmentSlot>();
  const replacedEquipmentSlots = new Set<EquipmentSlot>();
  for (const rec of report.equipmentRecommendations) {
    const warnings: string[] = [];
    const slot =
      matchEquipmentSlot(rec.target) ??
      EQUIPMENT_SLOTS.find((s) => {
        const item = equipment[s];
        return item && rec.target?.toLowerCase().includes(item.name.toLowerCase());
      }) ??
      null;

    // Deduplicate conflicting recommendations targeting the same equipment slot
    if (slot) {
      if (seenEquipmentSlots.has(slot)) {
        filteredCount += 1;
        continue;
      }
      seenEquipmentSlots.add(slot);
      if (/\b(cambiar|reemplazar|sustituir|replace|swap|craftear|craft)\b/i.test(`${rec.title} ${rec.recommendedChange}`)) {
        replacedEquipmentSlots.add(slot);
      }
    }

    // Filter impossible off-hand weapon/shield/focus suggestions when wielding a 2H weapon
    if (offHandBlockedByTwoHand) {
      const combined = `${rec.title} ${rec.target ?? ''} ${rec.currentIssue} ${rec.recommendedChange}`;
      const targetsOffHand =
        slot === 'weapon2' ||
        /\b(off[\s-]?hand|weapon\s*2|arma\s+secundaria|daño\s+dual|dual[\s-]?wield|mano\s+secundaria)\b/i.test(
          combined
        );
      const acknowledges2HSwap = /giant'?s\s+blood|cambiar\s+(?:el\s+arma\s+a\s+)?una\s+mano|arma\s+de\s+una\s+mano/i.test(
        combined
      );
      if (targetsOffHand && !acknowledges2HSwap) {
        filteredCount += 1;
        continue;
      }
    }

    if (slot) {
      const item = equipment[slot];
      const combinedText = `${rec.currentIssue} ${rec.recommendedChange}`;

      if (item && item.rarity === 'rare') {
        if (item.suffixes.length >= 3 && FREE_SUFFIX_CLAIM_PATTERN.test(combinedText)) {
          warnings.push(
            `${item.name} ya tiene 3/3 sufijos completos (no tiene sufijo libre).`
          );
        }
        if (item.prefixes.length >= 3 && FREE_PREFIX_CLAIM_PATTERN.test(combinedText)) {
          warnings.push(
            `${item.name} ya tiene 3/3 prefijos completos (no tiene prefijo libre).`
          );
        }
      }

      if (slot === 'boots' && item) {
        const msMod = item.prefixes.find(
          (m) => m.statKey.toLowerCase() === 'movement_speed_pct'
        );
        if (msMod && msMod.value >= 20) {
          const suggestsHigher = /\b(2[5-9]|30|35)\s*%/.test(rec.recommendedChange);
          const suggestsSameOrLower = /\+?\b(1\d|20)\s*%\s*(?:increased\s+|de\s+)?(?:movement\s+speed|velocidad\s+de\s+movimiento|ms)\b/i.test(
            rec.recommendedChange
          );
          if (suggestsSameOrLower && !suggestsHigher) {
            warnings.push(
              `Tus botas ya tienen ${msMod.value}% de Movement Speed; busca 30–35% para una mejora real.`
            );
          }
        }
      }

      // Catch Sapphire Ring confusion for Chaos Resistance
      if (
        /sapphire\s+ring/i.test(rec.recommendedChange) &&
        /chaos|caos/i.test(rec.recommendedChange)
      ) {
        warnings.push(
          'Sapphire Ring da Cold Resistance; la base implícita de Chaos Resistance es Amethyst Ring.'
        );
      }

      // Check Spirit loss when replacing an item that provides +Spirit
      const lostSpirit = spiritBySlot.get(slot) ?? 0;
      if (
        item &&
        lostSpirit > 0 &&
        /\b(cambiar|reemplazar|sustituir|replace|swap)\b/i.test(`${rec.title} ${rec.recommendedChange}`)
      ) {
        const structuredDiff = report.proposedChanges?.equipmentChanges.find((c) => c.slot === slot);
        const addedSpiritInDiff = structuredDiff
          ? [...structuredDiff.addPrefixes, ...structuredDiff.addSuffixes, ...structuredDiff.addRunes]
              .reduce((sum, line) => sum + parseFlatSpiritFromText(line), 0)
          : 0;
        const mentionsSpirit = /\b(?:spirit|esp[íi]ritu)\b/i.test(rec.recommendedChange);
        if (addedSpiritInDiff < lostSpirit && !mentionsSpirit) {
          warnings.push(
            `${item.name} aporta +${lostSpirit} Spirit. Al cambiarlo sin compensar Spirit podrías quedarte sin margen para tus gemas de reserva.`
          );
        }
      }

      // Check STR/DEX/INT attribute loss when replacing gear
      const slotAttrs = constraints.attributes.bySlot[slot];
      if (
        item &&
        slotAttrs &&
        /\b(cambiar|reemplazar|sustituir|replace|swap)\b/i.test(`${rec.title} ${rec.recommendedChange}`)
      ) {
        const structuredDiff = report.proposedChanges?.equipmentChanges.find((c) => c.slot === slot);
        const addedAttrs = { str: 0, dex: 0, int: 0 };
        if (structuredDiff) {
          for (const line of [...structuredDiff.addPrefixes, ...structuredDiff.addSuffixes, ...structuredDiff.addRunes]) {
            const d = parseAttributeDeltaFromText(line);
            addedAttrs.str += d.str;
            addedAttrs.dex += d.dex;
            addedAttrs.int += d.int;
          }
        }
        const textAttrMention = {
          str: /\b(?:strength|fuerza|str)\b/i.test(rec.recommendedChange),
          dex: /\b(?:dexterity|destreza|dex)\b/i.test(rec.recommendedChange),
          int: /\b(?:intelligence|inteligencia|int)\b/i.test(rec.recommendedChange),
        };
        const lostParts: string[] = [];
        const checks: Array<['str' | 'dex' | 'int', string, number | null, number | null]> = [
          ['str', 'STR', constraints.attributes.reqStr, constraints.attributes.slackStr],
          ['dex', 'DEX', constraints.attributes.reqDex, constraints.attributes.slackDex],
          ['int', 'INT', constraints.attributes.reqInt, constraints.attributes.slackInt],
        ];
        for (const [k, label, req, slack] of checks) {
          const loss = slotAttrs[k] - addedAttrs[k];
          if (loss <= 0 || textAttrMention[k]) continue;
          const tight = slack !== null ? slack - loss < 10 : loss >= 18;
          if (tight) {
            lostParts.push(
              req !== null && slack !== null
                ? `-${loss} ${label} (margen actual ${slack >= 0 ? `+${slack}` : slack})`
                : `-${loss} ${label}`
            );
          }
        }
        if (lostParts.length > 0) {
          warnings.push(
            `${item.name} aporta atributos clave (${lostParts.join(', ')}). Compénsalos en otra pieza o nodos del árbol para no romper requisitos de equipo/gemas.`
          );
        }
      }
    }

    if (warnings.length > 0) flaggedCount += 1;
    equipmentRecommendations.push(
      warnings.length > 0 ? { ...rec, validationWarnings: warnings } : rec
    );
  }

  // 2. Validate passive tree recommendations against official GGG node names
  const passiveTreeRecommendations: AiRecommendation[] = report.passiveTreeRecommendations.map(
    (rec) => {
      const warnings: string[] = [];
      if (usedGggTree && rec.target) {
        const targetLower = rec.target.trim().toLowerCase();
        const isGeneric = GENERIC_PASSIVE_TARGETS.some((kw) => targetLower.includes(kw));

        if (!isGeneric && targetLower.length >= 4) {
          // Check exact or contained match against any real GGG node/jewel name
          let matched = knownNodeNames.has(targetLower);
          if (!matched) {
            for (const name of knownNodeNames) {
              if (name.length >= 5 && (targetLower.includes(name) || name.includes(targetLower))) {
                matched = true;
                break;
              }
            }
          }
          if (!matched) {
            warnings.push(
              `Nodo "${rec.target}" no verificado en el data.json oficial de GGG; comprueba su nombre exacto en el árbol.`
            );
          }
        }
      }

      if (usedGggTree && disconnectedIds.size > 0) {
        const recText = `${rec.title} ${rec.target ?? ''} ${rec.recommendedChange}`.toLowerCase();
        const suggestsRemoving = /\b(quit(?:a|ar)|retir(?:a|ar)|desaloj(?:a|ar)|reembols(?:a|ar)|remove|refund|unallocate)\b/i.test(
          recText
        );
        const recMentionsJewel = /(?:joya|jewel|from nothing|metamorphosis|megalomaniac)/i.test(
          recText
        );
        if (suggestsRemoving && !recMentionsJewel) {
          for (const dId of disconnectedIds) {
            const dNode = treeData?.nodeMap.get(dId);
            if (dNode && dNode.name.length >= 4 && recText.includes(dNode.name.toLowerCase())) {
              warnings.push(
                `"${dNode.name}" está en una isla desconectada habilitada por ${disconnectedJewelLabel}. Si lo retiras, cambia o retira también esa joya para no dejar un hueco muerto.`
              );
              break;
            }
          }
        }
      }

      if (usedGggTree && effectivePrefs.length > 0 && treeData) {
        const recTargetLower = (rec.target ?? '').trim().toLowerCase();
        const recTextLower = `${rec.title} ${rec.recommendedChange}`.toLowerCase();
        for (const node of treeData.nodeMap.values()) {
          if (!node.name || node.name.length < 4) continue;
          const nodeLower = node.name.toLowerCase();
          if (recTargetLower !== nodeLower && !recTextLower.includes(nodeLower)) continue;
          const conflicts = getNodePreferenceConflicts(node, effectivePrefs);
          if (conflicts.length > 0) {
            const first = conflicts[0];
            warnings.push(
              `Trade-off contrario a "${first.label}": "${node.name}" incluye "${first.statLine}". Valora otra alternativa si priorizas ambas preferencias.`
            );
            break;
          }
        }
      }

      if (warnings.length > 0) flaggedCount += 1;
      return warnings.length > 0 ? { ...rec, validationWarnings: warnings } : rec;
    }
  );

  // 3. Validate gem/support recommendations (filter fake resistance support gems, invalid triggers,
  //    impossible removals of basic/weapon-innate skills, duplicate Meta-gem cards, and enforce Spirit budget)
  const gemsRecommendations: AiRecommendation[] = [];
  const seenAddedMetaGems = new Set<string>();
  const SPIRIT_CANDIDATES = [
    'cast on critical',
    'cast on elemental ailment',
    'cast on block',
    'cast on dodge',
    'cast on charm use',
    'cast on melee kill',
    'cast on melee stun',
    'cast on minion death',
    'curse on block',
    'herald of ice',
    'herald of thunder',
    'herald of ash',
    'ghost dance',
    'charge infusion',
    'archmage',
    'blasphemy',
    'blink',
    'arctic armour',
    'combat frenzy',
    'berserk',
  ];

  const activeSpiritNamesLower = constraints.spirit.spiritSkills.map((s) =>
    s.name.trim().toLowerCase()
  );

  for (const rec of report.gemsRecommendations) {
    const combinedText = `${rec.title} ${rec.recommendedChange}`;
    const isFakeResSupport = FAKE_SUPPORT_GEM_PATTERNS.some((pat) =>
      pat.test(combinedText)
    );
    const isNonExistentTrigger = hasInvalidTriggerGem(combinedText);

    if (isFakeResSupport || isNonExistentTrigger) {
      filteredCount += 1;
      continue;
    }

    const warnings: string[] = [];
    const recTextLower = combinedText.toLowerCase();
    const recTitleLower = rec.title.toLowerCase();

    // Check basic weapon attacks & weapon/shield/dual-wield innate skills (0 Spirit, CANNOT be removed/replaced!)
    const triesToRemoveProtected =
      /\b(quit(?:a|ar)|retir(?:a|ar)|elimin(?:a|ar)|desactiv(?:a|ar)|sustituy(?:e|r)|reemplaz(?:a|ar)|remove|drop|disable|replace)\b/i.test(
        combinedText
      );
    let filteredBasicRemoval = false;
    for (const basic of constraints.basicOrInnateSkills) {
      const bLower = basic.skillName.trim().toLowerCase();
      if (!bLower) continue;
      const escBasic = escapeRegExp(bLower);
      const targetsBasicForRemoval = new RegExp(
        `\\b(quit(?:a|ar)|retir(?:a|ar)|elimin(?:a|ar)|desactiv(?:a|ar)|sustituy(?:e|r)|reemplaz(?:a|ar)|remove|drop|disable|replace)\\b[^.;,\\n]{0,30}\\b${escBasic}\\b`,
        'i'
      ).test(combinedText);
      const titleRemovesBasic =
        recTitleLower.includes(bLower) &&
        /\b(quit(?:a|ar)|retir(?:a|ar)|elimin(?:a|ar)|reemplaz(?:a|ar)|sustituy(?:e|r)|remove|replace)\b/i.test(
          rec.title
        );
      if (targetsBasicForRemoval || titleRemovesBasic) {
        // Impossible PoE2 action: cannot remove/replace Sword Slash, Parry, Raise Shield, etc.
        filteredCount += 1;
        filteredBasicRemoval = true;
        break;
      }
      if (
        (rec.target?.toLowerCase().includes(bLower) || recTextLower.includes(bLower)) &&
        /\b(?:consume|reserva|gasta)\s+[^.;,\n]{0,20}(?:esp[íi]ritu|spirit)\b/i.test(
          `${rec.currentIssue} ${rec.expectedImpact}`
        )
      ) {
        warnings.push(
          `"${basic.skillName}" es ${basic.reason}: no consume ni libera Spirit.`
        );
      }
    }
    if (filteredBasicRemoval) continue;

    // Also guard `rec.target` directly even if basic skill wasn't in `build.skills`
    if (triesToRemoveProtected && rec.target) {
      const targetBasic = getBasicOrWeaponInnateInfo(rec.target);
      if (
        targetBasic &&
        /\b(quit(?:a|ar)|retir(?:a|ar)|elimin(?:a|ar)|reemplaz(?:a|ar)|sustituy(?:e|r)|remove|replace)\b/i.test(
          rec.title
        )
      ) {
        filteredCount += 1;
        continue;
      }
    }

    // Deduplicate cards that propose introducing the SAME Meta/trigger gem twice (e.g. two "Cast on Melee Kill" cards)
    const introducedMetaGem = SPIRIT_CANDIDATES.find(
      (g) =>
        (g.startsWith('cast on ') || g === 'curse on block') &&
        recTitleLower.includes(g) &&
        !equippedSkillNamesLower.has(g)
    );
    if (introducedMetaGem) {
      if (seenAddedMetaGems.has(introducedMetaGem)) {
        filteredCount += 1;
        continue;
      }
      seenAddedMetaGems.add(introducedMetaGem);
    }

    // Check item-granted / innate skills: cannot remove without also replacing the granting item
    const proposesRemoving = triesToRemoveProtected;
    for (const granted of constraints.itemGrantedSkills) {
      const skillLower = granted.skillName.trim().toLowerCase();
      if (!skillLower || !recTextLower.includes(skillLower)) continue;
      if (!proposesRemoving) continue;
      const itemReplacedInReport =
        replacedEquipmentSlots.has(granted.slot) ||
        Boolean(
          report.proposedChanges?.equipmentChanges.some(
            (c) => c.slot === granted.slot && c.action === 'replace'
          )
        );
      if (!itemReplacedInReport) {
        warnings.push(
          `"${granted.skillName}" es una habilidad innata otorgada por ${granted.itemName} (${granted.slot}). No puedes quitarla sin cambiar o sustituir ese objeto.`
        );
        break;
      }
    }

    // Check Spirit budget when suggesting adding a new Spirit / Meta gem.
    // IMPORTANT: only count as "freeing Spirit" if it explicitly removes an ACTIVE Spirit gem
    // (NOT "Reemplazar Sword Slash por Cast on Critical"!) or explicitly adds +X Spirit.
    const proposesAddingNewGem =
      /\b(añad(?:e|ir)|agreg(?:a|ar)|equip(?:a|ar)|coloc(?:a|ar)|pon(?:er)?|insert(?:a|ar)|reemplaz(?:a|ar)|sustituy(?:e|r)|add|use|replace)\b/i.test(
        combinedText
      );
    const addedSpiritGem = SPIRIT_CANDIDATES.find(
      (g) =>
        recTextLower.includes(g) &&
        !equippedSkillNamesLower.has(g) &&
        isSpiritGemName(g)
    );
    const removedSpiritGem = activeSpiritNamesLower.find((sName) =>
      new RegExp(
        `\\b(libera(?:r)?|quit(?:a|ar)|retir(?:a|ar)|elimin(?:a|ar)|desactiv(?:a|ar)|reemplaz(?:a|ar)|sustituy(?:e|r)|swap|free|remove|replace)\\b[^.;,\\n]{0,30}\\b${escapeRegExp(
          sName
        )}\\b`,
        'i'
      ).test(combinedText)
    );
    const removesActiveSpiritGem = Boolean(removedSpiritGem);
    const addsFlatSpirit = /\+\s*\d+\s*(?:to\s+|de\s+)?(?:spirit|esp[íi]ritu)\b/i.test(
      combinedText
    );
    const spiritTight =
      constraints.spirit.unreserved !== null
        ? constraints.spirit.unreserved <= 15
        : constraints.spirit.spiritSkills.length >= 2;
    if (proposesAddingNewGem && addedSpiritGem && !addsFlatSpirit) {
      const displayGemName = addedSpiritGem
        .replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
        .replace(/\b(On|Of|The)\b/g, (w) => w.toLowerCase());
      const addCost = estimateSpiritReservation(addedSpiritGem);
      const freedCost = removedSpiritGem ? estimateSpiritReservation(removedSpiritGem) : 0;

      if (removesActiveSpiritGem && addCost > freedCost) {
        const netDelta = freedCost - addCost;
        const projected =
          constraints.spirit.unreserved !== null
            ? constraints.spirit.unreserved + netDelta
            : null;
        if (projected === null || projected < 0) {
          warnings.push(
            `Déficit de Spirit real: "${displayGemName}" (${addCost} Spirit) cuesta más de lo que libera "${removedSpiritGem}" (${freedCost} Spirit)${projected !== null ? `, quedando en ~${projected} Spirit libre` : ''}. Necesitas +${Math.abs(netDelta)} Spirit adicional o quitar otra gema de reserva.`
          );
        }
      } else if (spiritTight && !removesActiveSpiritGem) {
        const marginText =
          constraints.spirit.unreserved !== null
            ? `tienes ${constraints.spirit.unreserved} libre de ${constraints.spirit.total} Spirit`
            : `tienes ${constraints.spirit.spiritSkills.length} gemas de Spirit activas (~${constraints.spirit.total} total sin reserva exportada)`;
        warnings.push(
          `Presupuesto de Spirit ajustado: ${marginText}. Para usar "${displayGemName}" (${addCost} Spirit), libera Spirit quitando una gema de reserva real (${constraints.spirit.spiritSkills.map((s) => s.name).join(', ') || 'aura/herald'}) o añade +Spirit en equipo.`
        );
      }

      // Check real PoB2 STR/DEX/INT requirements & fromItem status for the suggested gem
      const gemEntry = lookupGem(addedSpiritGem);
      if (gemEntry) {
        if (gemEntry.fromItem) {
          warnings.push(
            `"${gemEntry.name}" figura como habilidad otorgada por objeto (fromItem) en PoB2: no se puede engarzar como gema libre sin llevar el ítem que la concede.`
          );
        }
        const reqAt20 = estimateGemAttributeReq(gemEntry, gemEntry.maxLevel ?? 20);
        const attrDeficits: string[] = [];
        if (reqAt20.str > constraints.attributes.str && constraints.attributes.str > 0) {
          attrDeficits.push(`STR ${constraints.attributes.str}/${reqAt20.str}`);
        }
        if (reqAt20.dex > constraints.attributes.dex && constraints.attributes.dex > 0) {
          attrDeficits.push(`DEX ${constraints.attributes.dex}/${reqAt20.dex}`);
        }
        if (reqAt20.int > constraints.attributes.int && constraints.attributes.int > 0) {
          attrDeficits.push(`INT ${constraints.attributes.int}/${reqAt20.int}`);
        }
        if (attrDeficits.length > 0) {
          warnings.push(
            `Atributos insuficientes para "${gemEntry.name}" a nivel alto (${attrDeficits.join(', ')}). Tendrás que usar nivel más bajo o sumar atributos en equipo/árbol.`
          );
        }
      }
    }

    // Validate support compatibility against official PoB2 tags when structured skillChanges exist
    const matchedSkillDiff = report.proposedChanges?.skillChanges.find((sc) =>
      recTitleLower.includes(sc.skillName.toLowerCase()) ||
      (rec.target ?? '').toLowerCase().includes(sc.skillName.toLowerCase())
    );
    if (matchedSkillDiff) {
      for (const sup of matchedSkillDiff.addSupports) {
        const compat = checkSupportCompatibility(sup, matchedSkillDiff.skillName);
        if (!compat.compatible && compat.reason) {
          warnings.push(`Compatibilidad PoB2: ${compat.reason}`);
          break;
        }
      }
    }

    if (/\bmeta[-\s]?gem\s+(?:supercritical|pinpoint critical|magnified area|concentrated area|rapid attacks|cold mastery|elemental armament)\b/i.test(combinedText)) {
      warnings.push(
        'Ojo: Supercritical/Magnified Area/Cold Mastery son gemas de soporte (0 Spirit), NO Meta-gems.'
      );
    }

    if (
      /como\s+soporte\s+de\s+ice\s+nova|soporte\s+cold\s+snap|cold\s+snap\s*\([^)]*\)\s+como\s+soporte/i.test(
        combinedText
      )
    ) {
      warnings.push(
        'En PoE2, las gemas de soporte se engarzan en la Meta-gem (p. ej. Cast on Critical), NO dentro de Ice Nova. Además Cold Snap / Snap es una habilidad activa, no un soporte.'
      );
    }
    const matchedSkill = build.skills.find((s) => {
      const targetLower = (rec.target ?? '').toLowerCase();
      const titleLower = rec.title.toLowerCase();
      const nameLower = s.name.toLowerCase();
      return targetLower.includes(nameLower) || titleLower.includes(nameLower);
    });

    if (matchedSkill && matchedSkill.supports.length > 0) {
      const alreadyEquipped: string[] = [];
      const sentences = splitSentences(rec.recommendedChange);

      for (const support of matchedSkill.supports) {
        if (support.trim().length < 4) continue;
        const supPattern = new RegExp(`\\b${escapeRegExp(support.trim())}\\b`, 'i');

        for (const sentence of sentences) {
          if (!supPattern.test(sentence)) continue;
          if (ADD_ACTION_PATTERN.test(sentence) && !KEEP_OR_REMOVE_PATTERN.test(sentence)) {
            alreadyEquipped.push(support);
            break;
          }
        }
      }

      const uniqueDupes = Array.from(new Set(alreadyEquipped));
      if (uniqueDupes.length > 0) {
        warnings.push(
          `Ya equipado en ${matchedSkill.name}: ${uniqueDupes.join(', ')}. Ignora añadirlo de nuevo.`
        );
      }
    }

    if (warnings.length > 0) flaggedCount += 1;
    gemsRecommendations.push(
      warnings.length > 0 ? { ...rec, validationWarnings: warnings } : rec
    );
  }

  let sanitizedProposed = report.proposedChanges;
  if (sanitizedProposed) {
    const seenChangeSlots = new Set<EquipmentSlot>();
    const dedupedEquipChanges = sanitizedProposed.equipmentChanges.filter((c) => {
      if (offHandBlockedByTwoHand && c.slot === 'weapon2') {
        filteredCount += 1;
        return false;
      }
      if (seenChangeSlots.has(c.slot)) {
        filteredCount += 1;
        return false;
      }
      seenChangeSlots.add(c.slot);
      return true;
    });
    sanitizedProposed = {
      ...sanitizedProposed,
      equipmentChanges: dedupedEquipChanges,
    };
  }

  if (
    sanitizedProposed?.passiveTreeChanges &&
    disconnectedIds.size > 0 &&
    !mentionsJewelSwap
  ) {
    const filteredRemoves = sanitizedProposed.passiveTreeChanges.removeNodeIds.filter(
      (id) => !disconnectedIds.has(id)
    );
    if (filteredRemoves.length !== sanitizedProposed.passiveTreeChanges.removeNodeIds.length) {
      sanitizedProposed = {
        ...sanitizedProposed,
        passiveTreeChanges: {
          ...sanitizedProposed.passiveTreeChanges,
          removeNodeIds: filteredRemoves,
        },
      };
    }
  }

  if (
    sanitizedProposed?.passiveTreeChanges &&
    usedGggTree &&
    treeData &&
    effectivePrefs.length > 0
  ) {
    const cleanAdds = sanitizedProposed.passiveTreeChanges.addNodeIds.filter((id) => {
      const node = treeData.nodeMap.get(id);
      if (!node) return true;
      return getNodePreferenceConflicts(node, effectivePrefs).length === 0;
    });
    if (cleanAdds.length !== sanitizedProposed.passiveTreeChanges.addNodeIds.length) {
      filteredCount +=
        sanitizedProposed.passiveTreeChanges.addNodeIds.length - cleanAdds.length;
      sanitizedProposed = {
        ...sanitizedProposed,
        passiveTreeChanges: {
          ...sanitizedProposed.passiveTreeChanges,
          addNodeIds: cleanAdds,
        },
      };
    }
  }

  if (sanitizedProposed?.skillChanges) {
    const cleanSkillChanges = sanitizedProposed.skillChanges.filter((sc) => {
      if (hasInvalidTriggerGem(sc.skillName)) {
        filteredCount += 1;
        return false;
      }
      return true;
    }).map((sc) => ({
      ...sc,
      // Never allow Meta-gems / Spirit gems (e.g. Cast on Critical) to be attached as support gems!
      addSupports: sc.addSupports.filter(
        (s) => !hasInvalidTriggerGem(s) && !isSpiritGemName(s)
      ),
      removeSupports: sc.removeSupports.filter((s) => !hasInvalidTriggerGem(s)),
      reason: sc.reason ? sanitizeInvalidPoE2GemMentions(sc.reason).text : sc.reason,
    }));
    sanitizedProposed = {
      ...sanitizedProposed,
      skillChanges: cleanSkillChanges,
    };
  }

  // Sanitize any remaining non-existent trigger mentions inside report prose/summary/other sections
  const sanitizeRecText = (rec: AiRecommendation): AiRecommendation => {
    const sTitle = sanitizeInvalidPoE2GemMentions(rec.title);
    const sIssue = sanitizeInvalidPoE2GemMentions(rec.currentIssue);
    const sChange = sanitizeInvalidPoE2GemMentions(rec.recommendedChange);
    const sImpact = sanitizeInvalidPoE2GemMentions(rec.expectedImpact);
    const allRep = [
      ...sTitle.replacements,
      ...sIssue.replacements,
      ...sChange.replacements,
      ...sImpact.replacements,
    ];
    if (allRep.length === 0) return rec;
    const warnings = [...(rec.validationWarnings ?? [])];
    const uniqueFrom = Array.from(new Set(allRep.map((r) => `«${r.from}» → «${r.to}»`)));
    warnings.push(`Validador local: corregido trigger inexistente (${uniqueFrom.join(', ')}).`);
    flaggedCount += 1;
    return {
      ...rec,
      title: sTitle.text,
      currentIssue: sIssue.text,
      recommendedChange: sChange.text,
      expectedImpact: sImpact.text,
      validationWarnings: warnings,
    };
  };

  const sanitizedSummaryText = sanitizeInvalidPoE2GemMentions(report.executiveSummary).text;
  const sanitizedStrengths = report.strengths.map((s) => sanitizeInvalidPoE2GemMentions(s).text);
  const sanitizedWeaknesses = report.weaknesses.map((s) => sanitizeInvalidPoE2GemMentions(s).text);
  const sanitizedQuickWins = report.quickWins.map((s) => sanitizeInvalidPoE2GemMentions(s).text);
  const sanitizedEqRecs = equipmentRecommendations.map(sanitizeRecText);
  const sanitizedPtRecs = passiveTreeRecommendations.map(sanitizeRecText);

  const summary: AiValidationSummary = {
    checked: true,
    filteredCount,
    flaggedCount,
    usedGggTree,
  };

  return {
    report: {
      ...report,
      executiveSummary: sanitizedSummaryText,
      strengths: sanitizedStrengths,
      weaknesses: sanitizedWeaknesses,
      quickWins: sanitizedQuickWins,
      equipmentRecommendations: sanitizedEqRecs,
      passiveTreeRecommendations: sanitizedPtRecs,
      gemsRecommendations,
      proposedChanges: sanitizedProposed,
      validationSummary: summary,
    },
    summary,
  };
}
