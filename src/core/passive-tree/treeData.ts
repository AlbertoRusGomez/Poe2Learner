export type PassiveNodeKind =
  | 'normal'
  | 'notable'
  | 'keystone'
  | 'mastery'
  | 'jewel'
  | 'ascendancy'
  | 'start';

export interface UnlockConstraint {
  nodes?: number[];
  ascendancy?: string;
}

export interface PassiveTreeNode {
  id: number;
  /** GGG string identifier from `data.json` (e.g. `"attack_speed25"`, `"AscendancyShadow1Notable1"`). */
  stringId?: string;
  name: string;
  kind: PassiveNodeKind;
  x: number;
  y: number;
  groupId: number;
  orbit: number;
  stats: string[];
  ascendancyId?: string;
  ascendancyName?: string;
  classStartIndices?: number[];
  /** True when the node belongs to the main connected passive tree. */
  isMainTree: boolean;
  /** True for GGG `isMastery` hub nodes (cluster art emblems, not allocatable passives). */
  isMastery: boolean;
  /** True for GGG `isGenericAttribute` nodes ("+5 to any Attribute"). */
  isGenericAttribute: boolean;
  /** True for GGG `isFree` quest-reward nodes (hidden ring around center unless allocated). */
  isFree: boolean;
  /** True for GGG `isBlighted` anoint/sinister-jewel nodes (hidden unless allocated). */
  isBlighted: boolean;
  /** True when GGG marks the node's connection as hidden (`hideConnection: true`). */
  hideConnection: boolean;
  /** Optional Ascendancy/node gate (e.g. Oracle hidden passives). */
  unlockConstraint?: UnlockConstraint;
  connections: number[];
  icon?: string;
}

export interface PassiveTreeArcEdge {
  cx: number;
  cy: number;
  r: number;
  startAngle: number;
  endAngle: number;
  anticlockwise: boolean;
}

export interface PassiveTreeEdge {
  a: number;
  b: number;
  arc?: PassiveTreeArcEdge;
}

export interface TreeBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface PassiveTreeData {
  schemaVersion: number;
  version: string;
  nodes: PassiveTreeNode[];
  nodeMap: Map<number, PassiveTreeNode>;
  edges: PassiveTreeEdge[];
  /** Bounding box of the visible main passive tree (used for clean initial centering). */
  bounds: TreeBounds;
  /** Bounding box covering all nodes including ascendancies. */
  fullBounds: TreeBounds;
  /** Base spacing unit for proportional node sizing. */
  nodeScale: number;
  /** World-space center and safe inner radius for the Ascendancy medallion. */
  centerX: number;
  centerY: number;
  centerHoleRadius: number;
  /** Standard jewel socket radius in world coordinates (derived from tree scale). */
  jewelRadiusWorld: number;
  classStarts: Record<string, number>;
  /** Map from lowercased ascendancy name or ID -> high-res PoE2DB artwork URLs. */
  ascendancyArtMap: Record<string, string[]>;
}

export const GGG_POE2_TREE_URL =
  'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/data.json';

const TREE_SCHEMA_VERSION = 7;

let cachedOfficialTree: PassiveTreeData | null = null;
let inflightTreePromise: Promise<PassiveTreeData> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumberId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

interface RawConnection {
  to: number;
  orbit: number;
  orbitX?: number;
  orbitY?: number;
}

function extractPoE2Connections(rawNode: Record<string, unknown>): RawConnection[] {
  const byTarget = new Map<number, RawConnection>();

  if (Array.isArray(rawNode.connections)) {
    for (const entry of rawNode.connections) {
      if (!isRecord(entry)) continue;
      const to = toNumberId(entry.to);
      if (to === null) continue;
      const orbit =
        typeof entry.orbit === 'number' && Number.isFinite(entry.orbit) ? entry.orbit : 0;
      const orbitX =
        typeof entry.orbitX === 'number' && Number.isFinite(entry.orbitX)
          ? entry.orbitX
          : undefined;
      const orbitY =
        typeof entry.orbitY === 'number' && Number.isFinite(entry.orbitY)
          ? entry.orbitY
          : undefined;
      byTarget.set(to, { to, orbit, orbitX, orbitY });
    }
  }

  for (const list of [rawNode.out, rawNode.in]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const to = toNumberId(entry);
      if (to !== null && !byTarget.has(to)) {
        byTarget.set(to, { to, orbit: 0 });
      }
    }
  }

  return Array.from(byTarget.values());
}

function cleanStatText(text: string): string {
  // GGG PoE2 export wraps glossary tags like "[Attack]" or "[BuffMagnitude|Magnitude]".
  return text
    .replace(/\[[^\]|]+\|([^\]]+)\]/g, '$1')
    .replace(/\[([^\]]+)\]/g, '$1')
    .trim();
}

function classifyNode(rawNode: Record<string, unknown>, ascendancyId?: string): PassiveNodeKind {
  if (
    Array.isArray(rawNode.classStartIndex) &&
    rawNode.classStartIndex.length > 0
  ) {
    return 'start';
  }
  if (rawNode.isAscendancyStart === true) return 'start';
  if (rawNode.isKeystone === true) return 'keystone';
  if (rawNode.isMastery === true) return 'mastery';
  if (rawNode.isJewelSocket === true) return 'jewel';
  if (rawNode.isNotable === true) return 'notable';
  if (ascendancyId) return 'ascendancy';
  return 'normal';
}

function parseUnlockConstraint(raw: unknown): UnlockConstraint | undefined {
  if (!isRecord(raw)) return undefined;
  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes.map(toNumberId).filter((n): n is number => n !== null)
    : undefined;
  const ascendancy =
    typeof raw.ascendancy === 'string' && raw.ascendancy.trim()
      ? raw.ascendancy.trim()
      : undefined;
  if ((!nodes || nodes.length === 0) && !ascendancy) return undefined;
  return { nodes, ascendancy };
}

export function computeBounds(nodes: PassiveTreeNode[]): TreeBounds {
  if (nodes.length === 0) {
    return {
      minX: -500,
      maxX: 500,
      minY: -500,
      maxY: 500,
      width: 1000,
      height: 1000,
      cx: 0,
      cy: 0,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    if (node.x < minX) minX = node.x;
    if (node.x > maxX) maxX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.y > maxY) maxY = node.y;
  }

  const width = Math.max(100, maxX - minX);
  const height = Math.max(100, maxY - minY);
  return {
    minX,
    maxX,
    minY,
    maxY,
    width,
    height,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

function buildExactPoE2Arc(
  a: PassiveTreeNode,
  b: PassiveTreeNode,
  conn: RawConnection,
): PassiveTreeArcEdge | undefined {
  if (conn.orbitX === undefined || conn.orbitY === undefined) {
    return undefined;
  }
  const cx = conn.orbitX;
  const cy = conn.orbitY;
  const rA = Math.hypot(a.x - cx, a.y - cy);
  const rB = Math.hypot(b.x - cx, b.y - cy);
  const r = (rA + rB) / 2;
  if (r <= 10 || Math.abs(rA - rB) > Math.max(20, r * 0.12)) {
    return undefined;
  }

  const startAngle = Math.atan2(a.y - cy, a.x - cx);
  const endAngle = Math.atan2(b.y - cy, b.x - cx);
  let delta = endAngle - startAngle;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  if (Math.abs(delta) <= 0.02 || Math.abs(delta) >= Math.PI * 0.96) {
    return undefined;
  }

  return { cx, cy, r, startAngle, endAngle, anticlockwise: delta < 0 };
}

function toPoe2DbArtUrls(artPath: string): string[] {
  const cleaned = artPath.replace(/^\/+/, '');
  const webp = cleaned.replace(/\.png$/i, '.webp');
  return [
    `https://cdn.poe2db.tw/image/${webp}`,
    `https://cdn.poe2db.tw/image/${cleaned}`,
  ];
}

/**
 * Checks whether a node gated by GGG's `unlockConstraint` (e.g. Oracle hidden nodes)
 * is unlocked for a given build's allocated nodes and ascendancy.
 */
export function isNodeUnlockedForBuild(
  node: PassiveTreeNode,
  allocatedSet: Set<number>,
  ascendancyId?: string,
  ascendancyName?: string,
): boolean {
  const constraint = node.unlockConstraint;
  if (!constraint) return true;
  if (allocatedSet.has(node.id)) return true;

  if (constraint.nodes && constraint.nodes.some((id) => allocatedSet.has(id))) {
    return true;
  }
  if (constraint.ascendancy) {
    const target = constraint.ascendancy.trim().toLowerCase();
    if (
      (ascendancyId && ascendancyId.toLowerCase() === target) ||
      (ascendancyName && ascendancyName.toLowerCase() === target)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Simplified official parser for `grindinggear/poe2-skilltree-export/main/data.json`.
 * Uses GGG's direct PoE2 fields (`x`, `y`, `connections[].to`, `orbitX`, `orbitY`, `ascendancyId`,
 * `isMastery`, `isFree`, `isBlighted`, `hideConnection`, `unlockConstraint`) without PoE1 fallbacks.
 */
export function parseOfficialTreeExport(raw: unknown): PassiveTreeData {
  if (!isRecord(raw) || !isRecord(raw.nodes)) {
    throw new Error('Formato de árbol de pasivas PoE2 no válido (falta nodes).');
  }

  // Map ascendancyId -> display name & official high-res illustration URL from `raw.classes`.
  const ascIdToName = new Map<string, string>();
  const ascendancyArtMap: Record<string, string[]> = {};
  if (Array.isArray(raw.classes)) {
    for (const cls of raw.classes) {
      if (!isRecord(cls) || !Array.isArray(cls.ascendancies)) continue;
      for (const asc of cls.ascendancies) {
        if (!isRecord(asc)) continue;
        const ascId = typeof asc.id === 'string' ? asc.id.trim() : '';
        const ascName = typeof asc.name === 'string' ? asc.name.trim() : '';
        if (ascId && ascName) ascIdToName.set(ascId, ascName);
        if (typeof asc.image === 'string' && asc.image.trim()) {
          const urls = toPoe2DbArtUrls(asc.image.trim());
          if (ascName) ascendancyArtMap[ascName.toLowerCase()] = urls;
          if (ascId) ascendancyArtMap[ascId.toLowerCase()] = urls;
        }
      }
    }
  }

  const rawNodes = raw.nodes as Record<string, Record<string, unknown>>;
  const nodes: PassiveTreeNode[] = [];
  const nodeMap = new Map<number, PassiveTreeNode>();
  const rawConnMap = new Map<number, RawConnection[]>();
  const classStarts: Record<string, number> = {};

  for (const [key, rawNode] of Object.entries(rawNodes)) {
    if (!isRecord(rawNode) || key === 'root') continue;

    const id = toNumberId(rawNode.skill) ?? toNumberId(key);
    if (id === null) continue;
    if (typeof rawNode.x !== 'number' || typeof rawNode.y !== 'number') continue;

    const ascendancyId =
      typeof rawNode.ascendancyId === 'string' && rawNode.ascendancyId.trim()
        ? rawNode.ascendancyId.trim()
        : undefined;
    const ascendancyName = ascendancyId
      ? ascIdToName.get(ascendancyId) ?? ascendancyId
      : undefined;

    const rawStats = Array.isArray(rawNode.stats)
      ? rawNode.stats.filter((s): s is string => typeof s === 'string')
      : [];
    const stats = rawStats.map(cleanStatText).filter((s) => s.length > 0);

    const classStartIndices = Array.isArray(rawNode.classStartIndex)
      ? rawNode.classStartIndex.filter((n): n is number => typeof n === 'number')
      : undefined;

    const rawConns = extractPoE2Connections(rawNode);
    rawConnMap.set(id, rawConns);

    const node: PassiveTreeNode = {
      id,
      stringId: typeof rawNode.id === 'string' && rawNode.id.trim() ? rawNode.id.trim() : undefined,
      name:
        typeof rawNode.name === 'string' && rawNode.name.trim()
          ? cleanStatText(rawNode.name)
          : `Node ${id}`,
      kind: classifyNode(rawNode, ascendancyId),
      x: rawNode.x,
      y: rawNode.y,
      groupId: toNumberId(rawNode.group) ?? 0,
      orbit: typeof rawNode.orbit === 'number' ? rawNode.orbit : 0,
      stats,
      ascendancyId,
      ascendancyName,
      classStartIndices,
      isMainTree: !ascendancyId,
      isMastery: rawNode.isMastery === true,
      isGenericAttribute: rawNode.isGenericAttribute === true,
      isFree: rawNode.isFree === true,
      isBlighted: rawNode.isBlighted === true,
      hideConnection: rawNode.hideConnection === true,
      unlockConstraint: parseUnlockConstraint(rawNode.unlockConstraint),
      connections: rawConns.map((c) => c.to),
      icon:
        typeof rawNode.icon === 'string' && rawNode.icon.trim()
          ? rawNode.icon.trim()
          : undefined,
    };

    nodes.push(node);
    nodeMap.set(id, node);

    if (classStartIndices && classStartIndices.length > 0 && Array.isArray(raw.classes)) {
      for (const idx of classStartIndices) {
        const clsObj = raw.classes[idx];
        if (isRecord(clsObj) && typeof clsObj.name === 'string') {
          classStarts[clsObj.name.toLowerCase()] = id;
        }
      }
    }
  }

  // Build clean undirected edges, skipping hidden connections (`hideConnection`) and mastery hubs.
  const edgeKeys = new Set<string>();
  const edges: PassiveTreeEdge[] = [];

  for (const node of nodes) {
    if (node.isMastery || node.hideConnection) continue;
    const rawConns = rawConnMap.get(node.id) ?? [];
    for (const conn of rawConns) {
      const target = nodeMap.get(conn.to);
      if (!target || target.id === node.id) continue;
      if (target.isMastery || target.hideConnection) continue;
      if (node.ascendancyId !== target.ascendancyId) continue;

      const lo = Math.min(node.id, target.id);
      const hi = Math.max(node.id, target.id);
      const key = `${lo}:${hi}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);

      edges.push({
        a: lo,
        b: hi,
        arc: buildExactPoE2Arc(node, target, conn),
      });
    }
  }

  // Isolate the single largest connected component as the real main tree (excluding isFree/isBlighted singletons).
  const adjacency = new Map<number, number[]>();
  for (const edge of edges) {
    let listA = adjacency.get(edge.a);
    if (!listA) {
      listA = [];
      adjacency.set(edge.a, listA);
    }
    listA.push(edge.b);

    let listB = adjacency.get(edge.b);
    if (!listB) {
      listB = [];
      adjacency.set(edge.b, listB);
    }
    listB.push(edge.a);
  }

  const visited = new Set<number>();
  let largestComponent = new Set<number>();
  for (const node of nodes) {
    if (visited.has(node.id) || node.ascendancyId || node.isMastery) continue;
    const comp = new Set<number>();
    const stack = [node.id];
    visited.add(node.id);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      comp.add(curr);
      const neighbors = adjacency.get(curr);
      if (!neighbors) continue;
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          stack.push(next);
        }
      }
    }
    if (comp.size > largestComponent.size) {
      largestComponent = comp;
    }
  }

  for (const node of nodes) {
    node.isMainTree = !node.ascendancyId && !node.isMastery && largestComponent.has(node.id);
  }

  const mainNodes = nodes.filter((node) => node.isMainTree && !node.unlockConstraint);
  const fullBounds = computeBounds(nodes.filter((n) => !n.isMastery));
  const bounds = computeBounds(mainNodes.length > 0 ? mainNodes : nodes);

  const centerX = 0;
  const centerY = 0;
  let nearestClassStartDist = Infinity;
  for (const node of mainNodes) {
    if (node.kind === 'start') {
      const dist = Math.hypot(node.x - centerX, node.y - centerY);
      if (dist > 200 && dist < nearestClassStartDist) {
        nearestClassStartDist = dist;
      }
    }
  }
  const minDim = Math.min(bounds.width, bounds.height);
  // All 6 class start nodes sit on a hexagonal ring of radius ~1443-1491 around exact (0, 0).
  const centerHoleRadius = Number.isFinite(nearestClassStartDist)
    ? nearestClassStartDist * 0.88
    : minDim * 0.068;

  // Approximate standard PoE2 medium/large jewel radius relative to the main tree span.
  const jewelRadiusWorld = Math.round(minDim * 0.044);

  return {
    schemaVersion: TREE_SCHEMA_VERSION,
    version: typeof raw.tree === 'string' ? raw.tree : 'PoE2',
    nodes,
    nodeMap,
    edges,
    bounds,
    fullBounds,
    nodeScale: 1,
    centerX,
    centerY,
    centerHoleRadius,
    jewelRadiusWorld,
    classStarts,
    ascendancyArtMap,
  };
}

/**
 * Loads the official GGG PoE2 passive skill tree export from GitHub and caches it in memory.
 */
export async function fetchOfficialPassiveTree(forceRefresh = false): Promise<PassiveTreeData> {
  if (
    !forceRefresh &&
    cachedOfficialTree &&
    cachedOfficialTree.schemaVersion === TREE_SCHEMA_VERSION
  ) {
    return cachedOfficialTree;
  }
  if (!forceRefresh && inflightTreePromise) {
    return inflightTreePromise;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 25000);

  inflightTreePromise = fetch(GGG_POE2_TREE_URL, { signal: controller.signal })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} al descargar el árbol oficial de GGG.`);
      }
      const json: unknown = await res.json();
      const parsed = parseOfficialTreeExport(json);
      cachedOfficialTree = parsed;
      return parsed;
    })
    .finally(() => {
      window.clearTimeout(timeoutId);
      inflightTreePromise = null;
    });

  return inflightTreePromise;
}

export function getCachedOfficialPassiveTree(): PassiveTreeData | null {
  if (cachedOfficialTree && cachedOfficialTree.schemaVersion === TREE_SCHEMA_VERSION) {
    return cachedOfficialTree;
  }
  return null;
}
