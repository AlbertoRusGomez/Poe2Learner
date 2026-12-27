import type {
  GemGroupAnalysis,
  GemsAnalysis,
  PassiveNodeSummary,
  PassiveTreeAnalysis,
  SlotIssue,
} from '../../types/analysis';
import type { CharacterBuild } from '../../types/build';
import type { PassiveTreeData, PassiveTreeNode } from '../passive-tree/treeData';

const UTILITY_SKILL_KEYWORDS = [
  'blink',
  'mark',
  'curse',
  'ghost dance',
  'charge infusion',
  'herald',
  'archmage',
  'banner',
  'blasphemy',
  'fangs of',
  'cast on',
];

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isLikelyUtilityOrBuff(skillName: string): boolean {
  const lower = skillName.toLowerCase();
  return UTILITY_SKILL_KEYWORDS.some((kw) => lower.includes(kw));
}

function toNodeSummary(node: PassiveTreeNode): PassiveNodeSummary {
  return {
    id: node.id,
    name: node.name,
    kind: node.kind,
    stats: node.stats.slice(0, 6),
    ascendancyName: node.ascendancyName,
  };
}

/**
 * Deterministically analyzes the build's passive skill tree.
 * When `treeData` (official GGG `data.json`) is available, it resolves real node names,
 * stats, Keystones, Notables, Ascendancy passives, and nearby unallocated Notables/Keystones.
 */
export function analyzePassiveTree(
  build: CharacterBuild,
  treeData?: PassiveTreeData | null
): PassiveTreeAnalysis {
  const tree = build.passiveTree;
  const mainIds = Array.from(new Set(tree.allocatedNodeIds));
  const set1Ids = Array.from(new Set(tree.weaponSet1NodeIds ?? []));
  const set2Ids = Array.from(new Set(tree.weaponSet2NodeIds ?? []));
  const allAllocatedIds = new Set<number>([...mainIds, ...set1Ids, ...set2Ids]);

  const attrSelections = tree.attributeSelections ?? {};
  const attributeCounts = { str: 0, dex: 0, int: 0 };
  for (const choice of Object.values(attrSelections)) {
    if (choice === 'str' || choice === 'dex' || choice === 'int') {
      attributeCounts[choice] += 1;
    }
  }

  const socketedJewelCount = Object.keys(tree.jewels ?? {}).length;

  let ascendancyCount = 0;
  let keystoneCount = 0;
  let notableCount = 0;
  let jewelSocketCount = 0;
  let genericAttrCount = 0;

  const keystones: PassiveNodeSummary[] = [];
  const notables: PassiveNodeSummary[] = [];
  const ascendancyNodes: PassiveNodeSummary[] = [];
  const nearbySuggestions: PassiveNodeSummary[] = [];

  const enrichedWithGgg = Boolean(treeData && treeData.nodeMap.size > 0);

  if (treeData && enrichedWithGgg) {
    for (const id of allAllocatedIds) {
      const node = treeData.nodeMap.get(id);
      if (!node) continue;

      if (node.isGenericAttribute) {
        genericAttrCount += 1;
      }

      if (node.ascendancyId || node.ascendancyName || node.kind === 'ascendancy') {
        ascendancyCount += 1;
        ascendancyNodes.push(toNodeSummary(node));
      } else if (node.kind === 'keystone') {
        keystoneCount += 1;
        keystones.push(toNodeSummary(node));
      } else if (node.kind === 'notable') {
        notableCount += 1;
        notables.push(toNodeSummary(node));
      } else if (node.kind === 'jewel') {
        jewelSocketCount += 1;
      }
    }

    // BFS 1–2 hops from allocated nodes to discover reachable high-value unallocated Notables/Keystones
    const seenNearby = new Set<number>();
    const frontier: Array<{ id: number; depth: number }> = [];

    for (const id of allAllocatedIds) {
      const node = treeData.nodeMap.get(id);
      if (!node) continue;
      // Do not walk outside ascendancy unless it's already an ascendancy node
      if (node.isMastery) continue;
      for (const nextId of node.connections) {
        if (!allAllocatedIds.has(nextId) && !seenNearby.has(nextId)) {
          seenNearby.add(nextId);
          frontier.push({ id: nextId, depth: 1 });
        }
      }
    }

    while (frontier.length > 0 && nearbySuggestions.length < 18) {
      const current = frontier.shift();
      if (!current) break;
      const node = treeData.nodeMap.get(current.id);
      if (!node || node.isMastery || node.isFree || node.isBlighted) continue;

      const isRelevantAsc =
        !node.ascendancyName ||
        (build.ascendancy &&
          node.ascendancyName.toLowerCase() === build.ascendancy.toLowerCase());
      if (!isRelevantAsc) continue;

      if (node.kind === 'keystone' || node.kind === 'notable') {
        nearbySuggestions.push(toNodeSummary(node));
      }

      if (current.depth < 2) {
        for (const nextId of node.connections) {
          if (!allAllocatedIds.has(nextId) && !seenNearby.has(nextId)) {
            seenNearby.add(nextId);
            frontier.push({ id: nextId, depth: current.depth + 1 });
          }
        }
      }
    }
  } else {
    jewelSocketCount = socketedJewelCount;
  }

  const issues: SlotIssue[] = [];
  const suggestions: string[] = [];
  let penalty = 0;

  // Check allocated passive count against typical level budget
  const expectedMainBudget = Math.max(20, Math.min(123, build.level + 12));
  if (mainIds.length < expectedMainBudget - 15) {
    const p = 10;
    penalty += p;
    issues.push({
      kind: 'low_tier',
      severity: 'medium',
      title: `Pocos puntos principales asignados (${mainIds.length})`,
      detail: `Para nivel ${build.level}, una build completa suele aprovechar ~${expectedMainBudget - 5}–123 puntos.`,
      penalty: p,
    });
    suggestions.push('Revisa si te quedan puntos de pasivas de campaña o niveles sin asignar.');
  }

  // Check empty jewel sockets
  const emptyJewelSockets = Math.max(0, jewelSocketCount - socketedJewelCount);
  if (enrichedWithGgg && emptyJewelSockets > 0) {
    const p = Math.min(15, emptyJewelSockets * 7);
    penalty += p;
    issues.push({
      kind: 'missing_rune',
      severity: 'high',
      title: `${emptyJewelSockets} ${emptyJewelSockets === 1 ? 'hueco de joya vacío' : 'huecos de joya vacíos'}`,
      detail: `Tienes ${jewelSocketCount} huecos asignados y solo ${socketedJewelCount} joya(s) engarzada(s).`,
      penalty: p,
    });
    suggestions.push('Engarza una joya rara o única en cada hueco de joya asignado antes de buscar otros upgrades.');
  }

  // Check generic attribute assignments if GGG tree identifies generic attribute nodes
  const totalAttrChoices = attributeCounts.str + attributeCounts.dex + attributeCounts.int;
  if (enrichedWithGgg && genericAttrCount > totalAttrChoices + 3) {
    const unassigned = genericAttrCount - totalAttrChoices;
    const p = 4;
    penalty += p;
    issues.push({
      kind: 'open_suffix',
      severity: 'low',
      title: `${unassigned} nodo(s) de atributo genérico sin especificar`,
      detail: 'No se registró si se eligió STR, DEX o INT en esos nodos de viaje.',
      penalty: p,
    });
  }

  // Check weapon-set specialization balance
  const setDiff = Math.abs(set1Ids.length - set2Ids.length);
  if (set1Ids.length > 0 || set2Ids.length > 0) {
    if (setDiff >= 6) {
      issues.push({
        kind: 'open_prefix',
        severity: 'info',
        title: `Reparto asimétrico entre Set 1 (${set1Ids.length}) y Set 2 (${set2Ids.length})`,
        detail: 'Un set usa bastantes más puntos dedicados que el otro; asegúrate de que sea intencionado.',
        penalty: 0,
      });
    }
  }

  // Check ascendancy points for high-level characters
  if (enrichedWithGgg && build.level >= 75 && ascendancyCount < 6) {
    const p = 8;
    penalty += p;
    issues.push({
      kind: 'low_ilvl',
      severity: 'medium',
      title: `Pocos nodos de ascendencia (${ascendancyCount})`,
      detail: 'Una build endgame suele tener los 8 puntos de ascendencia asignados (Sekhema / Chaos).',
      penalty: p,
    });
    suggestions.push('Completa tus pruebas de Ascendencia para desbloquear todos los nodos clave de tu clase.');
  }

  if (suggestions.length === 0) {
    suggestions.push(
      enrichedWithGgg
        ? 'Estructura de árbol coherente. Usa el modo IA para evaluar sinergias concretas entre notables y joyas.'
        : 'Carga el árbol oficial de GGG para enriquecer el análisis con nombres reales de notables, keystones y nodos vecinos.'
    );
  }

  return {
    score: clampScore(100 - penalty),
    totalAllocated: allAllocatedIds.size,
    mainCount: mainIds.length,
    weaponSet1Count: set1Ids.length,
    weaponSet2Count: set2Ids.length,
    ascendancyCount,
    keystoneCount,
    notableCount,
    jewelSocketCount,
    socketedJewelCount,
    attributeCounts,
    enrichedWithGgg,
    keystones,
    notables,
    ascendancyNodes,
    nearbySuggestions,
    issues,
    suggestions,
  };
}

/**
 * Deterministically analyzes equipped active skill gems and support links.
 */
export function analyzeGems(build: CharacterBuild): GemsAnalysis {
  const skills = build.skills ?? [];
  const groups: GemGroupAnalysis[] = [];
  const globalIssues: SlotIssue[] = [];
  const globalSuggestions: string[] = [];

  if (skills.length === 0) {
    return {
      score: 0,
      totalActiveSkills: 0,
      totalSupports: 0,
      avgLevel: 0,
      underleveledCount: 0,
      lowLinkCount: 0,
      groups: [],
      issues: [
        {
          kind: 'empty_slot',
          severity: 'high',
          title: 'Sin habilidades registradas',
          detail: 'Esta build no incluye gemas de habilidad ni soportes en el JSON.',
          penalty: 100,
        },
      ],
      suggestions: ['Importa una build con sus grupos de habilidades para analizar enlaces y sinergias.'],
    };
  }

  let totalSupports = 0;
  let underleveledCount = 0;
  let lowLinkCount = 0;
  let levelSum = 0;

  for (const skill of skills) {
    const issues: SlotIssue[] = [];
    const suggestions: string[] = [];
    const supportCount = skill.supports.length;
    totalSupports += supportCount;
    levelSum += skill.level;

    const isUtility = isLikelyUtilityOrBuff(skill.name);
    let penalty = 0;

    // Duplicate support inside the SAME skill group
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const sup of skill.supports) {
      const key = sup.trim().toLowerCase();
      if (seen.has(key)) dupes.push(sup);
      seen.add(key);
    }
    if (dupes.length > 0) {
      const p = 15;
      penalty += p;
      issues.push({
        kind: 'overcap_res',
        severity: 'high',
        title: `Soporte duplicado: ${dupes.join(', ')}`,
        detail: 'No se debe repetir la misma gema de asistencia en un único grupo de habilidad.',
        penalty: p,
      });
      suggestions.push(`Sustituye el soporte duplicado (${dupes[0]}) por un multiplicador distinto.`);
    }

    // Gem level check for endgame builds
    if (build.level >= 85 && skill.level < 18) {
      underleveledCount += 1;
      const p = 10;
      penalty += p;
      issues.push({
        kind: 'low_tier',
        severity: 'medium',
        title: `Nivel bajo de gema (Lv ${skill.level})`,
        detail: `Para personaje nivel ${build.level}, las gemas principales rinden mucho mejor en Lv 19–20.`,
        penalty: p,
      });
      suggestions.push(`Sube ${skill.name} a Lv 19–20 con Uncut Skill Gems.`);
    } else if (build.level >= 90 && skill.level < 20) {
      underleveledCount += 1;
      const p = 4;
      penalty += p;
      issues.push({
        kind: 'low_ilvl',
        severity: 'low',
        title: `Gema cerca del máximo (Lv ${skill.level}/20)`,
        detail: 'Subir a Lv 20 suele ofrecer una mejora directa de DPS o utilidad.',
        penalty: p,
      });
    }

    // Gem quality check when quality is included in the build import
    if (!isUtility && typeof skill.quality === 'number' && skill.quality < 20) {
      const p = skill.quality === 0 ? 8 : 4;
      penalty += p;
      issues.push({
        kind: 'low_tier',
        severity: skill.quality === 0 ? 'medium' : 'low',
        title: `Calidad mejorable (${skill.quality}% / 20%)`,
        detail: `Subir ${skill.name} al 20% de calidad con Gemcutter's Prism mejora directamente su rendimiento y DPS.`,
        penalty: p,
      });
      suggestions.push(`Sube la calidad de ${skill.name} de ${skill.quality}% a 20% con Gemcutter's Prism.`);
    }

    // Support link count check
    if (!isUtility && supportCount < 3) {
      lowLinkCount += 1;
      const p = supportCount === 0 ? 22 : 12;
      penalty += p;
      issues.push({
        kind: 'open_prefix',
        severity: supportCount === 0 ? 'high' : 'medium',
        title: `Pocos soportes en habilidad activa (${supportCount}/5)`,
        detail: 'En PoE2 las habilidades de daño principales escalan enormemente con 4–5 soportes.',
        penalty: p,
      });
      suggestions.push(`Añade más Jeweller's Orbs y gemas de asistencia a ${skill.name}.`);
    } else if (!isUtility && supportCount === 3) {
      issues.push({
        kind: 'open_suffix',
        severity: 'low',
        title: `Enlace parcial (${supportCount}/5 soportes)`,
        detail: 'Hay espacio para 1–2 gemas de asistencia extra cuando subas los sockets.',
        penalty: 3,
      });
      penalty += 3;
    }

    groups.push({
      name: skill.name,
      level: skill.level,
      supportCount,
      supports: skill.supports,
      score: clampScore(100 - penalty),
      issues,
      suggestions,
    });
  }

  // Sort worst → best
  groups.sort((a, b) => a.score - b.score);

  const avgLevel = Math.round((levelSum / skills.length) * 10) / 10;
  const avgScore =
    groups.length > 0
      ? clampScore(groups.reduce((acc, g) => acc + g.score, 0) / groups.length)
      : 0;

  if (underleveledCount > 0) {
    globalIssues.push({
      kind: 'low_tier',
      severity: 'medium',
      title: `${underleveledCount} ${underleveledCount === 1 ? 'gema por debajo de Lv 20' : 'gemas por debajo de Lv 20'}`,
      detail: 'Subir gemas principales a Lv 20 es una de las mejoras más baratas y fiables.',
      penalty: 0,
    });
    globalSuggestions.push('Prioriza subir tus gemas de daño principales a nivel 20.');
  }

  if (lowLinkCount > 0) {
    globalIssues.push({
      kind: 'open_prefix',
      severity: 'high',
      title: `${lowLinkCount} ${lowLinkCount === 1 ? 'habilidad ofensiva' : 'habilidades ofensivas'} con pocos soportes (<3)`,
      detail: 'Usar más soportes de daño multiplicativo suele superar a mejoras pequeñas de equipo.',
      penalty: 0,
    });
    globalSuggestions.push('Desbloquea el 4º y 5º engarce de soporte en tu habilidad principal.');
  }

  if (globalSuggestions.length === 0) {
    globalSuggestions.push(
      'Links y niveles sólidos. Usa el modo IA para evaluar sinergias reales entre soportes y posibles reemplazos de meta.'
    );
  }

  return {
    score: avgScore,
    totalActiveSkills: skills.length,
    totalSupports,
    avgLevel,
    underleveledCount,
    lowLinkCount,
    groups,
    issues: globalIssues,
    suggestions: globalSuggestions,
  };
}
