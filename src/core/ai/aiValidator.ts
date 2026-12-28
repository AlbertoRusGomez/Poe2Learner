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
import { isTwoHandedWeapon } from '../optimizer/buildAnalyzer';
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

const INVALID_TRIGGER_GEM_WARNINGS: Array<{ pattern: RegExp; badName: string; hint: string }> = [
  {
    pattern: /\bcast\s+on\s+damage\b/i,
    badName: 'Cast on Damage',
    hint: 'Cast on Elemental Ailment o Cast on Critical',
  },
  {
    pattern: /\bcast\s+when\s+damage\s+taken\b|\bcwdt?\b/i,
    badName: 'Cast when Damage Taken',
    hint: 'Cast on Block / Cast on Charm Use / Cast on Dodge',
  },
  {
    pattern: /\bcast\s+on\s+hit\b/i,
    badName: 'Cast on Hit',
    hint: 'Cast on Critical o Cast on Elemental Ailment',
  },
  {
    pattern: /\bcast\s+on\s+(?:freeze|shock|ignite)\b/i,
    badName: 'Cast on Freeze/Shock/Ignite',
    hint: 'Cast on Elemental Ailment',
  },
];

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

  // 1. Validate equipment recommendations
  const equipmentRecommendations: AiRecommendation[] = [];
  for (const rec of report.equipmentRecommendations) {
    const warnings: string[] = [];
    const slot =
      matchEquipmentSlot(rec.target) ??
      EQUIPMENT_SLOTS.find((s) => {
        const item = equipment[s];
        return item && rec.target?.toLowerCase().includes(item.name.toLowerCase());
      }) ??
      null;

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

  // 3. Validate gem/support recommendations (filter fake resistance support gems, flag duplicates)
  const gemsRecommendations: AiRecommendation[] = [];

  for (const rec of report.gemsRecommendations) {
    const combinedText = `${rec.title} ${rec.recommendedChange}`;
    const isFakeResSupport = FAKE_SUPPORT_GEM_PATTERNS.some((pat) =>
      pat.test(combinedText)
    );
    const isNonExistentTrigger = INVALID_TRIGGER_GEM_WARNINGS.some((rule) =>
      rule.pattern.test(combinedText)
    );

    if (isFakeResSupport || isNonExistentTrigger) {
      filteredCount += 1;
      continue;
    }

    const warnings: string[] = [];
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

  const summary: AiValidationSummary = {
    checked: true,
    filteredCount,
    flaggedCount,
    usedGggTree,
  };

  let sanitizedProposed =
    offHandBlockedByTwoHand && report.proposedChanges
      ? {
          ...report.proposedChanges,
          equipmentChanges: report.proposedChanges.equipmentChanges.filter(
            (c) => c.slot !== 'weapon2'
          ),
        }
      : report.proposedChanges;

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

  return {
    report: {
      ...report,
      equipmentRecommendations,
      passiveTreeRecommendations,
      gemsRecommendations,
      proposedChanges: sanitizedProposed,
      validationSummary: summary,
    },
    summary,
  };
}
