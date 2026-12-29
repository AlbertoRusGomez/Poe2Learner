import type { ActiveWeaponSet, CharacterBuild } from '../../types/build';
import {
  checkSupportCompatibility,
  estimateGemAttributeReq,
  lookupGem,
  searchGems,
  type GemCatalogKind,
} from '../gems/gemCatalog';
import {
  getRuneEffectForSlot,
  lookupRune,
  lookupUnique,
  searchRunes,
  searchUniques,
} from '../items/itemCatalog';
import {
  computeBuildConstraints,
  estimateSpiritReservation,
  getBasicOrWeaponInnateInfo,
  suggestAttributeNodeRebalance,
} from '../optimizer/buildConstraints';
import type { PassiveTreeData } from '../passive-tree/treeData';

export interface AiToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface AiToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AiToolExecutionContext {
  build: CharacterBuild;
  weaponSet: ActiveWeaponSet;
  treeData?: PassiveTreeData | null;
}

export const POE2_AI_TOOL_DECLARATIONS: AiToolDeclaration[] = [
  {
    name: 'lookup_gem',
    description:
      'Consulta los datos EXACTOS de Path of Building 2 para una gema (tipo skill/spirit/meta/support, coste real de Spirit, si es fromItem o básica, requisitos STR/DEX/INT al nivel indicado, tags y descripción). Úsala SIEMPRE antes de afirmar el coste de Spirit o requisitos de una gema.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nombre exacto en inglés de la gema (ej. "Cast on Critical", "Ghost Dance", "Eviscerate").' },
        level: { type: 'number', description: 'Nivel de gema (1-20, por defecto 20).' },
      },
      required: ['name'],
    },
  },
  {
    name: 'search_gems',
    description:
      'Busca gemas reales de PoE2 en el catálogo local de PoB2 por nombre, tag o efecto.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar (ej. "critical", "cold", "cast on", "area").' },
        kind: {
          type: 'string',
          enum: ['skill', 'spirit', 'meta', 'support'],
          description: 'Filtro opcional por tipo de gema.',
        },
        limit: { type: 'number', description: 'Máximo de resultados (1-15, por defecto 8).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'check_support_compatibility',
    description:
      'Verifica según los tags oficiales de PoB2 si una gema de soporte es compatible con una habilidad activa.',
    parameters: {
      type: 'object',
      properties: {
        supportName: { type: 'string', description: 'Nombre de la gema de soporte.' },
        skillName: { type: 'string', description: 'Nombre de la habilidad activa.' },
      },
      required: ['supportName', 'skillName'],
    },
  },
  {
    name: 'simulate_spirit_swap',
    description:
      'Simula el saldo REAL de Spirit y comprueba si es legal quitar/añadir gemas (bloquea ataques básicos/innatas, detecta fromItem y calcula requisitos STR/DEX/INT contra la build actual).',
    parameters: {
      type: 'object',
      properties: {
        removeSkills: {
          type: 'array',
          items: { type: 'string' },
          description: 'Gemas activas de Spirit que planeas quitar.',
        },
        addSkills: {
          type: 'array',
          items: { type: 'string' },
          description: 'Gemas nuevas que planeas añadir (incluyendo Meta-gems).',
        },
      },
    },
  },
  {
    name: 'search_tree_nodes',
    description:
      'Busca nodos reales del árbol oficial GGG de PoE2 por nombre o estadística (devuelve id, nombre, tipo, stats y si ya está asignado).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar (ej. "critical", "spirit", "chaos resistance", "intelligence").' },
        limit: { type: 'number', description: 'Máximo de resultados (1-12, por defecto 6).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_build_constraints',
    description:
      'Devuelve las restricciones exactas actuales de la build: presupuesto de Spirit, atributos STR/DEX/INT con requisitos/margen, habilidades innatas de equipo y ataques básicos protegidos.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'lookup_unique',
    description:
      'Consulta en el catálogo oficial de PoB2 los mods, implícitos y habilidades otorgadas (grantedSkills) de un ítem único de PoE2.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nombre exacto del único (ej. "Agnar", "The Pandemonius", "Coward\'s Legacy").' },
      },
      required: ['name'],
    },
  },
  {
    name: 'search_uniques',
    description:
      'Busca ítems únicos reales de PoE2 por nombre, base, efecto o habilidad otorgada.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar (ej. "cold penetration", "spirit", "leech").' },
        category: { type: 'string', description: 'Categoría opcional (amulet, belt, ring, boots, gloves, body, helmet, sword, etc.).' },
        limit: { type: 'number', description: 'Máximo de resultados (1-12, por defecto 6).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'lookup_rune',
    description:
      'Consulta el efecto real de una Runa o Soul Core de PoE2 en cada slot (arma, armadura, botas, casco, guantes, etc.).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nombre de la runa o Soul Core (ej. "Iron Rune", "Soul Core of Citaqualotl").' },
        slot: { type: 'string', description: 'Slot opcional (weapon1, helm, body, gloves, boots).' },
      },
      required: ['name'],
    },
  },
  {
    name: 'search_runes',
    description:
      'Busca Runas o Soul Cores reales de PoE2 por efecto (ej. "chaos resistance", "cold", "spirit", "elemental").',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar en el efecto o nombre.' },
        slot: { type: 'string', description: 'Slot opcional para mostrar el efecto exacto en esa pieza.' },
        limit: { type: 'number', description: 'Máximo de resultados (1-12, por defecto 6).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'suggest_attribute_rebalance',
    description:
      'Calcula si cambiar nodos de viaje +5 STR/DEX/INT ya asignados en el árbol resuelve déficits de atributos sin gastar puntos extra.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
];

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((s) => s.trim());
}

/**
 * Executes a single local PoE2 tool call against authoritative PoB2 gem data,
 * GGG passive tree data, and the live character build.
 */
export function executePoE2Tool(
  call: AiToolCall,
  ctx: AiToolExecutionContext
): Record<string, unknown> {
  const args = call.args ?? {};

  if (call.name === 'lookup_gem') {
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    const level = typeof args.level === 'number' && Number.isFinite(args.level) ? args.level : 20;
    if (!name) return { found: false, error: 'Missing gem name' };
    const entry = lookupGem(name);
    if (!entry) {
      return {
        found: false,
        name,
        message: `"${name}" no existe en el catálogo oficial de PoB2. Usa search_gems para encontrar el nombre real.`,
      };
    }
    const req = estimateGemAttributeReq(entry, level);
    return {
      found: true,
      name: entry.name,
      kind: entry.kind,
      color: entry.color,
      spiritCost: entry.isBasicOrInnate ? 0 : (entry.spiritCost ?? 0),
      fromItem: Boolean(entry.fromItem),
      isBasicOrInnate: Boolean(entry.isBasicOrInnate),
      maxLevel: entry.maxLevel ?? 20,
      tags: entry.tagString ?? '',
      estimatedReqAtLevel: { level: Math.min(level, entry.maxLevel ?? 20), ...req },
      description: entry.description ?? '',
    };
  }

  if (call.name === 'search_gems') {
    const query = typeof args.query === 'string' ? args.query : '';
    const kind =
      args.kind === 'skill' ||
      args.kind === 'spirit' ||
      args.kind === 'meta' ||
      args.kind === 'support'
        ? (args.kind as GemCatalogKind)
        : undefined;
    const limit =
      typeof args.limit === 'number' && Number.isFinite(args.limit)
        ? Math.max(1, Math.min(15, Math.round(args.limit)))
        : 8;
    const results = searchGems(query, { kind, limit });
    return {
      count: results.length,
      gems: results.map((g) => ({
        name: g.name,
        kind: g.kind,
        color: g.color,
        spiritCost: g.spiritCost ?? 0,
        fromItem: Boolean(g.fromItem),
        tags: g.tagString ?? '',
      })),
    };
  }

  if (call.name === 'check_support_compatibility') {
    const supportName = typeof args.supportName === 'string' ? args.supportName : '';
    const skillName = typeof args.skillName === 'string' ? args.skillName : '';
    return checkSupportCompatibility(supportName, skillName);
  }

  if (call.name === 'simulate_spirit_swap') {
    const constraints = computeBuildConstraints(ctx.build, ctx.weaponSet, ctx.treeData);
    const removeSkills = asStringArray(args.removeSkills);
    const addSkills = asStringArray(args.addSkills);
    const blockedRemovals: string[] = [];
    const warnings: string[] = [];

    let freedSpirit = 0;
    for (const rName of removeSkills) {
      const basic = getBasicOrWeaponInnateInfo(rName);
      if (basic) {
        blockedRemovals.push(`${rName}: ${basic.reason}`);
        continue;
      }
      const granted = constraints.itemGrantedSkills.find(
        (g) => g.skillName.toLowerCase() === rName.toLowerCase()
      );
      if (granted) {
        warnings.push(`${rName} es innata de ${granted.itemName} (${granted.slot}): no puedes quitarla sin cambiar esa pieza.`);
      }
      freedSpirit += estimateSpiritReservation(rName);
    }

    let addedSpirit = 0;
    const attrChecks: Array<Record<string, unknown>> = [];
    for (const aName of addSkills) {
      const entry = lookupGem(aName);
      if (!entry) {
        warnings.push(`"${aName}" no existe en el catálogo oficial de PoB2.`);
        continue;
      }
      if (entry.fromItem) {
        warnings.push(`"${entry.name}" es fromItem (otorgada por equipo): no se engarza libremente.`);
      }
      addedSpirit += estimateSpiritReservation(entry.name);
      const req = estimateGemAttributeReq(entry, entry.maxLevel ?? 20);
      const deficit: string[] = [];
      if (req.str > constraints.attributes.str) deficit.push(`STR ${constraints.attributes.str}/${req.str}`);
      if (req.dex > constraints.attributes.dex) deficit.push(`DEX ${constraints.attributes.dex}/${req.dex}`);
      if (req.int > constraints.attributes.int) deficit.push(`INT ${constraints.attributes.int}/${req.int}`);
      attrChecks.push({
        gem: entry.name,
        spiritCost: entry.spiritCost ?? 0,
        reqAtMaxLv: req,
        meetsAttributes: deficit.length === 0,
        ...(deficit.length > 0 ? { deficit } : {}),
      });
    }

    const netSpiritDelta = freedSpirit - addedSpirit;
    const projectedUnreserved =
      constraints.spirit.unreserved !== null
        ? constraints.spirit.unreserved + netSpiritDelta
        : null;

    return {
      currentSpirit: {
        total: constraints.spirit.total,
        unreserved: constraints.spirit.unreserved,
        source: constraints.spirit.source,
      },
      freedSpirit,
      addedSpirit,
      netSpiritDelta,
      projectedUnreserved,
      feasibleSpirit: projectedUnreserved !== null ? projectedUnreserved >= 0 : null,
      blockedRemovals,
      attrChecks,
      warnings,
    };
  }

  if (call.name === 'search_tree_nodes') {
    const query = (typeof args.query === 'string' ? args.query : '').trim().toLowerCase();
    const limit =
      typeof args.limit === 'number' && Number.isFinite(args.limit)
        ? Math.max(1, Math.min(12, Math.round(args.limit)))
        : 6;
    if (!ctx.treeData || ctx.treeData.nodeMap.size === 0) {
      return { available: false, message: 'Árbol oficial GGG aún no cargado en memoria.' };
    }
    const allocated = new Set<number>([
      ...ctx.build.passiveTree.allocatedNodeIds,
      ...(ctx.build.passiveTree.weaponSet1NodeIds ?? []),
      ...(ctx.build.passiveTree.weaponSet2NodeIds ?? []),
    ]);
    const hits: Array<{ id: number; name: string; kind: string; allocated: boolean; stats: string[] }> = [];
    for (const node of ctx.treeData.nodeMap.values()) {
      if (node.isMastery || !node.name) continue;
      const hay = `${node.name} ${node.stats.join(' ')}`.toLowerCase();
      if (!query || !hay.includes(query)) continue;
      hits.push({
        id: node.id,
        name: node.name,
        kind: node.kind,
        allocated: allocated.has(node.id),
        stats: node.stats.slice(0, 4),
      });
      if (hits.length >= limit * 3) break;
    }
    hits.sort((a, b) => Number(a.kind === 'normal') - Number(b.kind === 'normal') || Number(b.allocated) - Number(a.allocated));
    return {
      count: Math.min(limit, hits.length),
      nodes: hits.slice(0, limit),
    };
  }

  if (call.name === 'get_build_constraints') {
    const c = computeBuildConstraints(ctx.build, ctx.weaponSet, ctx.treeData);
    return {
      spirit: {
        total: c.spirit.total,
        reserved: c.spirit.reserved,
        unreserved: c.spirit.unreserved,
        source: c.spirit.source,
        activeSpiritSkills: c.spirit.spiritSkills.map((s) => s.name),
        gearContributors: c.spirit.gearContributors,
      },
      attributes: c.attributes,
      itemGrantedSkills: c.itemGrantedSkills,
      basicOrInnateSkills: c.basicOrInnateSkills,
    };
  }

  if (call.name === 'lookup_unique') {
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name) return { found: false, error: 'Missing unique name' };
    const entry = lookupUnique(name);
    if (!entry) {
      return { found: false, name, message: `"${name}" no aparece en el catálogo de únicos de PoB2.` };
    }
    return { found: true, ...entry };
  }

  if (call.name === 'search_uniques') {
    const query = typeof args.query === 'string' ? args.query : '';
    const category = typeof args.category === 'string' ? args.category : undefined;
    const limit =
      typeof args.limit === 'number' && Number.isFinite(args.limit)
        ? Math.max(1, Math.min(12, Math.round(args.limit)))
        : 6;
    const items = searchUniques(query, { category, limit });
    return { count: items.length, uniques: items };
  }

  if (call.name === 'lookup_rune') {
    const name = typeof args.name === 'string' ? args.name.trim() : '';
    const slot = typeof args.slot === 'string' ? args.slot.trim() : undefined;
    if (!name) return { found: false, error: 'Missing rune name' };
    const entry = lookupRune(name);
    if (!entry) {
      return { found: false, name, message: `"${name}" no aparece en el catálogo de Runas/Soul Cores de PoB2.` };
    }
    const slotEffect = slot ? getRuneEffectForSlot(entry.name, slot) : undefined;
    return { found: true, ...entry, ...(slotEffect ? { slotEffect } : {}) };
  }

  if (call.name === 'search_runes') {
    const query = typeof args.query === 'string' ? args.query : '';
    const slot = typeof args.slot === 'string' ? args.slot.trim() : undefined;
    const limit =
      typeof args.limit === 'number' && Number.isFinite(args.limit)
        ? Math.max(1, Math.min(12, Math.round(args.limit)))
        : 6;
    const runes = searchRunes(query, { slot, limit });
    return { count: runes.length, runes };
  }

  if (call.name === 'suggest_attribute_rebalance') {
    return suggestAttributeNodeRebalance(ctx.build, ctx.weaponSet, ctx.treeData) as unknown as Record<string, unknown>;
  }

  return { error: `Unknown tool: ${call.name}` };
}
