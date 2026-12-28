import type { AiOptimizationPreference } from '@/types/ai';
import type { CharacterBuild } from '@/types/build';
import type { AppliedNodeChange } from './buildPatcher';
import {
  isNodeUnlockedForBuild,
  type PassiveTreeData,
  type PassiveTreeNode,
} from '../passive-tree/treeData';

const MAX_MAIN_PASSIVE_POINTS = 123;
const MAX_CHARACTER_LEVEL = 100;

export interface PassiveTreePlanResult {
  addedNodes: AppliedNodeChange[];
  removedNodes: AppliedNodeChange[];
  /** Follow-up nodes to allocate progressively while leveling (rendered in cyan). */
  levelingNodes: AppliedNodeChange[];
  mode: 'leveling' | 'respec' | 'hybrid';
  source: 'ai' | 'planner';
  currentLevel: number;
  targetLevel: number;
  currentMainPoints: number;
  maxMainPoints: number;
  pointsAvailableByLevel: number;
  pointsFromLeveling: number;
  refundsRequired: number;
  summary: string;
}

const PREF_KEYWORDS: Record<AiOptimizationPreference, Array<{ pattern: RegExp; weight: number }>> = {
  survivability: [
    { pattern: /maximum energy shield/i, weight: 8 },
    { pattern: /energy shield/i, weight: 5 },
    { pattern: /maximum life/i, weight: 8 },
    { pattern: /chaos resistance/i, weight: 9 },
    { pattern: /evasion rating/i, weight: 4 },
    { pattern: /armour/i, weight: 3 },
    { pattern: /recharge|recovery|regen|leech/i, weight: 3 },
    { pattern: /all elemental resistances|resistance/i, weight: 4 },
  ],
  aoe_clear: [
    { pattern: /area of effect/i, weight: 9 },
    { pattern: /area damage/i, weight: 7 },
    { pattern: /herald|explode|shatter|chain|pierce/i, weight: 6 },
    { pattern: /attack damage|elemental damage|cold damage/i, weight: 3 },
  ],
  single_target: [
    { pattern: /melee damage|attack damage/i, weight: 6 },
    { pattern: /critical damage bonus|critical hit/i, weight: 7 },
    { pattern: /bleed|aggravat|ailment|exposure/i, weight: 6 },
    { pattern: /cold damage|physical damage|elemental damage/i, weight: 4 },
    { pattern: /attack speed/i, weight: 4 },
  ],
  crit_scaling: [
    { pattern: /critical damage bonus/i, weight: 10 },
    { pattern: /critical hit chance/i, weight: 8 },
    { pattern: /critical/i, weight: 5 },
  ],
  mapping_speed: [
    { pattern: /movement speed/i, weight: 10 },
    { pattern: /attack speed|skill speed/i, weight: 7 },
    { pattern: /onslaught|frenzy/i, weight: 6 },
  ],
  chaos_res: [
    { pattern: /chaos resistance/i, weight: 14 },
    { pattern: /chaos/i, weight: 4 },
    { pattern: /resistance/i, weight: 3 },
  ],
  low_budget: [
    { pattern: /maximum life|energy shield|resistance/i, weight: 5 },
    { pattern: /attack damage|movement speed/i, weight: 4 },
  ],
  endgame_minmax: [
    { pattern: /critical damage bonus|maximum energy shield|maximum life/i, weight: 7 },
    { pattern: /chaos resistance|area of effect|attack speed/i, weight: 5 },
  ],
};

const NEGATIVE_STAT_PATTERN = /\b(?:reduced|less|minus|cannot)\b|-\s*\d+\s*%/i;

const PREF_CONFLICT_RULES: Record<
  AiOptimizationPreference,
  { label: string; pattern: RegExp; penalty: number }
> = {
  survivability: {
    label: 'Supervivencia',
    pattern:
      /armour|evasion|energy\s+shield|global\s+defenc|maximum\s+life|life\s+recov|recharge|resist/i,
    penalty: 24,
  },
  chaos_res: {
    label: 'Chaos Res',
    pattern: /chaos\s+resist|all\s+resist|elemental\s+resist/i,
    penalty: 22,
  },
  crit_scaling: {
    label: 'Crítico',
    pattern: /critical/i,
    penalty: 20,
  },
  mapping_speed: {
    label: 'Velocidad de mapping',
    pattern: /movement\s+speed|attack\s+speed|skill\s+speed|cast\s+speed/i,
    penalty: 18,
  },
  aoe_clear: {
    label: 'Daño en área (AoE)',
    pattern: /area\s+of\s+effect|area\s+damage/i,
    penalty: 18,
  },
  single_target: {
    label: 'Single Target',
    pattern: /attack\s+damage|melee\s+damage|hit\s+damage|critical\s+damage/i,
    penalty: 16,
  },
  low_budget: {
    label: 'Presupuesto bajo',
    pattern: /maximum\s+life|energy\s+shield|resist/i,
    penalty: 14,
  },
  endgame_minmax: {
    label: 'Min-max',
    pattern: /maximum\s+life|energy\s+shield|armour|evasion/i,
    penalty: 12,
  },
};

export interface NodePreferenceConflict {
  preference: AiOptimizationPreference;
  label: string;
  statLine: string;
}

/**
 * Checks whether any negative modifier line on a passive node directly contradicts
 * one of the user's selected optimization preferences (e.g. "25% reduced Armour,
 * Evasion and Energy Shield" when "Supervivencia" is enabled).
 */
export function getNodePreferenceConflicts(
  node: PassiveTreeNode,
  preferences: AiOptimizationPreference[]
): NodePreferenceConflict[] {
  if (preferences.length === 0) return [];
  const conflicts: NodePreferenceConflict[] = [];
  const seen = new Set<string>();

  for (const rawLine of node.stats) {
    const line = rawLine.trim();
    if (!NEGATIVE_STAT_PATTERN.test(line)) continue;
    for (const pref of preferences) {
      const rule = PREF_CONFLICT_RULES[pref];
      if (rule && rule.pattern.test(line)) {
        const key = `${pref}::${line}`;
        if (!seen.has(key)) {
          seen.add(key);
          conflicts.push({ preference: pref, label: rule.label, statLine: line });
        }
      }
    }
  }

  return conflicts;
}

function scoreNodeForPreferences(
  node: PassiveTreeNode,
  preferences: AiOptimizationPreference[],
  goalText = ''
): number {
  const positiveLines = node.stats.filter((line) => !NEGATIVE_STAT_PATTERN.test(line));
  const negativeLines = node.stats.filter((line) => NEGATIVE_STAT_PATTERN.test(line));
  const positiveText = `${node.name} ${positiveLines.join(' ')}`;
  let score = node.kind === 'notable' ? 6 : node.kind === 'keystone' ? 4 : 1;

  const activePrefs: AiOptimizationPreference[] =
    preferences.length > 0 ? preferences : ['survivability', 'single_target'];

  // Score positive lines only so "reduced Energy Shield" never adds a +ES bonus
  for (const pref of activePrefs) {
    for (const rule of PREF_KEYWORDS[pref]) {
      if (rule.pattern.test(positiveText)) {
        score += rule.weight;
      }
    }
  }

  // Strongly penalize negative stat lines that contradict active preferences
  const conflicts = getNodePreferenceConflicts(node, activePrefs);
  for (const conflict of conflicts) {
    score -= PREF_CONFLICT_RULES[conflict.preference]?.penalty ?? 18;
  }

  // Also apply a mild penalty for generic defensive downsides even if survivability isn't selected
  if (!activePrefs.includes('survivability')) {
    for (const line of negativeLines) {
      if (/armour|evasion|energy\s+shield|maximum\s+life|resist/i.test(line)) {
        score -= 6;
      }
    }
  }

  // Also boost nodes matching explicit Spanish/English words in the AI recommendation or custom goal
  const goalLower = goalText.toLowerCase();
  if (/escudo|energy shield|es\b/.test(goalLower) && /energy shield/i.test(positiveText)) score += 9;
  if (/vida|life/.test(goalLower) && /maximum life/i.test(positiveText)) score += 9;
  if (/caos|chaos/.test(goalLower) && /chaos resistance/i.test(positiveText)) score += 10;
  if (/cr[íi]tico|crit/.test(goalLower) && /critical/i.test(positiveText)) score += 8;
  if (/aoe|[áa]rea/.test(goalLower) && /area of effect|area damage/i.test(positiveText)) score += 9;
  if (/velocidad|speed/.test(goalLower) && /movement speed|attack speed/i.test(positiveText)) score += 8;
  if (/evasi[óo]n|evasion/.test(goalLower) && /evasion/i.test(positiveText)) score += 6;

  return score;
}

function detectBuildWeaponContext(build: CharacterBuild): {
  hasAnyWeapon: boolean;
  equippedText: string;
  hasType: (pattern: RegExp) => boolean;
} {
  const weapons = [
    build.equipment.weapon1,
    build.equipment.weapon2,
    build.weaponSets?.set2?.weapon1,
    build.weaponSets?.set2?.weapon2,
    build.weaponSets?.set3?.weapon1,
    build.weaponSets?.set3?.weapon2,
  ].filter(Boolean);

  const equippedText = weapons
    .map((w) => `${w!.name} ${w!.baseType}`)
    .join(' ')
    .toLowerCase();

  return {
    hasAnyWeapon: weapons.length > 0,
    equippedText,
    hasType: (pattern: RegExp) => pattern.test(equippedText),
  };
}

/**
 * Prevents the planner (and LLM suggestions) from recommending build-breaking nodes
 * incompatible with the character's equipped weapons (e.g. `Hollow Palm Technique`
 * on a sword build, or Bow/Wand/Quarterstaff/Shield nodes without that weapon).
 */
export function isNodeCompatibleWithBuild(
  node: PassiveTreeNode,
  build: CharacterBuild
): boolean {
  const text = `${node.name} ${node.stats.join(' ')}`.toLowerCase();
  const wep = detectBuildWeaponContext(build);

  // Never suggest unarmed / empty-hand keystones or nodes when the build equips a weapon
  if (
    wep.hasAnyWeapon &&
    (node.name.toLowerCase().includes('hollow palm') ||
      /both of your hand slots are empty|while unarmed|unarmed attacks|no weapon equipped/.test(
        text
      ))
  ) {
    return false;
  }

  // Block weapon-specific nodes when the build does not wield that weapon class
  const weaponChecks: Array<{ nodePattern: RegExp; gearPattern: RegExp }> = [
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:quarterstaff|quarterstaves)\b/, gearPattern: /quarterstaff/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:staves|staff)\b/, gearPattern: /\bstaff\b|quarterstaff/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:bows?)\b|\bquivers?\b/, gearPattern: /\bbow\b|quiver/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:crossbows?)\b/, gearPattern: /crossbow/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:wands?)\b/, gearPattern: /\bwand\b/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:maces?)\b/, gearPattern: /\bmace\b/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:axes?)\b/, gearPattern: /\baxe\b/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:swords?)\b/, gearPattern: /\bsword\b/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:spears?)\b/, gearPattern: /\bspear\b/ },
    { nodePattern: /\b(with|using|while wielding|for)\s+(?:a\s+)?(?:flails?)\b/, gearPattern: /\bflail\b/ },
    { nodePattern: /\b(with|using|while holding|while wielding)\s+(?:a\s+)?(?:shields?|bucklers?)\b/, gearPattern: /shield|buckler/ },
    { nodePattern: /\b(with|using|while holding)\s+(?:a\s+)?(?:focus)\b/, gearPattern: /\bfocus\b/ },
  ];

  for (const check of weaponChecks) {
    if (check.nodePattern.test(text) && !wep.hasType(check.gearPattern)) {
      return false;
    }
  }

  return true;
}

function toNodeChange(node: PassiveTreeNode): AppliedNodeChange {
  return {
    id: node.id,
    name: node.name,
    kind: node.kind,
    stats: node.stats.slice(0, 4),
  };
}

/**
 * Identifies allocated passive nodes that are NOT reachable from any class start node
 * in the main tree (i.e. disconnected islands enabled by jewels such as From Nothing
 * or Controlled Metamorphosis). Excludes Ascendancy and Mastery nodes.
 */
export function getDisconnectedAllocatedNodeIds(
  treeData: PassiveTreeData | null | undefined,
  allocatedIds: Set<number>
): Set<number> {
  const disconnected = new Set<number>();
  if (!treeData || treeData.nodeMap.size === 0 || allocatedIds.size === 0) {
    return disconnected;
  }

  const startIds: number[] = [];
  for (const id of allocatedIds) {
    const node = treeData.nodeMap.get(id);
    if (!node) continue;
    if (node.kind === 'start' && !node.ascendancyId && !node.ascendancyName) {
      startIds.push(id);
    }
  }

  // If no explicit start node is inside allocatedIds, check allocated neighbors of any non-ascendancy start node
  if (startIds.length === 0) {
    for (const node of treeData.nodeMap.values()) {
      if (node.kind !== 'start' || node.ascendancyId || node.ascendancyName) continue;
      if (node.connections.some((cid) => allocatedIds.has(cid))) {
        startIds.push(node.id);
      }
    }
  }

  // Without a reliable root, don't mistakenly treat the whole tree as disconnected
  if (startIds.length === 0) {
    return disconnected;
  }

  const visited = new Set<number>(startIds);
  const queue = [...startIds];
  let head = 0;
  while (head < queue.length) {
    const currId = queue[head++];
    const curr = treeData.nodeMap.get(currId);
    if (!curr) continue;
    for (const nextId of curr.connections) {
      if (!allocatedIds.has(nextId) || visited.has(nextId)) continue;
      visited.add(nextId);
      queue.push(nextId);
    }
  }

  for (const id of allocatedIds) {
    if (visited.has(id)) continue;
    const node = treeData.nodeMap.get(id);
    if (!node || node.isMastery || node.ascendancyId || node.ascendancyName) continue;
    if (node.kind === 'start') continue;
    disconnected.add(id);
  }

  return disconnected;
}

/**
 * Finds the best connected unallocated Notable/Keystone path (BFS, max 5 hops) from the
 * currently allocated passive tree matching the user's preferences & recommendation goal.
 */
function findBestConnectedPaths(
  build: CharacterBuild,
  treeData: PassiveTreeData,
  allAllocated: Set<number>,
  preferences: AiOptimizationPreference[],
  goalText: string,
  maxTotalNodes: number
): PassiveTreeNode[] {
  const chosenIds = new Set<number>();
  const addedNodes: PassiveTreeNode[] = [];
  const workingAllocated = new Set<number>(allAllocated);

  for (let round = 0; round < 2 && addedNodes.length < maxTotalNodes; round += 1) {
    const parentMap = new Map<number, number | null>();
    const depthMap = new Map<number, number>();
    const queue: number[] = [];

    for (const id of workingAllocated) {
      const node = treeData.nodeMap.get(id);
      if (!node || node.isMastery) continue;
      if (node.ascendancyName || node.ascendancyId) continue;
      queue.push(id);
      parentMap.set(id, null);
      depthMap.set(id, 0);
    }

    const candidates: Array<{ node: PassiveTreeNode; path: PassiveTreeNode[]; efficiency: number }> = [];

    let head = 0;
    while (head < queue.length) {
      const currId = queue[head++];
      const currDepth = depthMap.get(currId) ?? 0;
      if (currDepth >= 5) continue;
      const currNode = treeData.nodeMap.get(currId);
      if (!currNode) continue;

      for (const nextId of currNode.connections) {
        if (parentMap.has(nextId)) continue;
        const nextNode = treeData.nodeMap.get(nextId);
        if (
          !nextNode ||
          nextNode.isMastery ||
          nextNode.isFree ||
          nextNode.isBlighted ||
          nextNode.kind === 'start' ||
          nextNode.kind === 'jewel' ||
          nextNode.ascendancyName ||
          nextNode.ascendancyId ||
          !isNodeCompatibleWithBuild(nextNode, build) ||
          !isNodeUnlockedForBuild(nextNode, allAllocated, undefined, build.ascendancy)
        ) {
          continue;
        }

        parentMap.set(nextId, currId);
        depthMap.set(nextId, currDepth + 1);
        queue.push(nextId);

        // Only auto-target Notables (never auto-pick build-rewriting Keystones via BFS)
        if (
          nextNode.kind === 'notable' &&
          !workingAllocated.has(nextId) &&
          !chosenIds.has(nextId)
        ) {
          // Reconstruct unallocated path from frontier to target
          const path: PassiveTreeNode[] = [];
          let trace: number | null | undefined = nextId;
          while (trace !== null && trace !== undefined && !workingAllocated.has(trace)) {
            const pNode = treeData.nodeMap.get(trace);
            if (pNode) path.push(pNode);
            trace = parentMap.get(trace);
          }
          path.reverse();

          if (path.length === 0 || addedNodes.length + path.length > maxTotalNodes) {
            continue;
          }

          const hasConflict = path.some(
            (n) => getNodePreferenceConflicts(n, preferences).length > 0
          );
          if (hasConflict) {
            continue;
          }

          const rawScore = path.reduce(
            (acc, n) => acc + scoreNodeForPreferences(n, preferences, goalText),
            0
          );
          const efficiency = rawScore / Math.pow(path.length, 0.72);
          if (rawScore >= 10) {
            candidates.push({ node: nextNode, path, efficiency });
          }
        }
      }
    }

    candidates.sort((a, b) => b.efficiency - a.efficiency);
    const best = candidates[0];
    if (!best) break;

    for (const node of best.path) {
      if (!chosenIds.has(node.id)) {
        chosenIds.add(node.id);
        addedNodes.push(node);
        workingAllocated.add(node.id);
      }
    }
  }

  return addedNodes;
}

/**
 * Picks safe, connected leaf nodes from the current MAIN passive tree to refund (marked orange)
 * without ever disconnecting the tree or touching Ascendancy / Keystone / Jewel sockets / Start nodes.
 */
function findSafeRefundLeaves(
  build: CharacterBuild,
  treeData: PassiveTreeData,
  mainAllocated: Set<number>,
  allAllocated: Set<number>,
  countNeeded: number,
  preferences: AiOptimizationPreference[],
  goalText: string
): PassiveTreeNode[] {
  if (countNeeded <= 0) return [];

  const remaining = new Set<number>(mainAllocated);
  const jewelIds = new Set(Object.keys(build.passiveTree.jewels ?? {}).map(Number));
  const disconnectedIds = getDisconnectedAllocatedNodeIds(treeData, allAllocated);
  const refunded: PassiveTreeNode[] = [];

  for (let step = 0; step < countNeeded; step += 1) {
    const leafCandidates: Array<{ node: PassiveTreeNode; keepScore: number }> = [];

    for (const id of remaining) {
      const node = treeData.nodeMap.get(id);
      if (!node) continue;
      if (
        node.kind === 'start' ||
        node.kind === 'keystone' ||
        node.kind === 'jewel' ||
        node.ascendancyId ||
        node.ascendancyName ||
        node.isMastery ||
        node.isFree ||
        jewelIds.has(id) ||
        disconnectedIds.has(id)
      ) {
        continue;
      }

      // Count active connections inside the remaining allocated graph
      const activeNeighbors = node.connections.filter(
        (nid) => remaining.has(nid) || (allAllocated.has(nid) && !mainAllocated.has(nid))
      );
      if (activeNeighbors.length > 1) continue;

      // Prefer refunding low-priority normal/small nodes before notables
      const baseKeep =
        node.kind === 'notable'
          ? 25
          : node.isGenericAttribute
            ? 2
            : 5;
      const prefValue = scoreNodeForPreferences(node, preferences, goalText);
      leafCandidates.push({ node, keepScore: baseKeep + prefValue });
    }

    if (leafCandidates.length === 0) break;
    leafCandidates.sort((a, b) => a.keepScore - b.keepScore);
    const chosen = leafCandidates[0].node;
    remaining.delete(chosen.id);
    refunded.push(chosen);
  }

  return refunded;
}

/**
 * Produces a concrete, guaranteed-connected passive tree upgrade plan that ALWAYS shows
 * real purple (add) and orange (refund when needed or in immediate respec mode) nodes.
 */
export function buildPassiveTreeUpgradePlan(params: {
  build: CharacterBuild;
  treeData: PassiveTreeData | null;
  aiAddedNodes: AppliedNodeChange[];
  aiRemovedNodes: AppliedNodeChange[];
  preferences: AiOptimizationPreference[];
  goalText: string;
  planMode: 'leveling' | 'respec';
}): PassiveTreePlanResult | null {
  const {
    build,
    treeData,
    aiAddedNodes,
    aiRemovedNodes,
    preferences,
    goalText,
    planMode,
  } = params;

  const mainSet = new Set<number>(build.passiveTree.allocatedNodeIds);
  const set1Set = new Set<number>(build.passiveTree.weaponSet1NodeIds ?? []);
  const set2Set = new Set<number>(build.passiveTree.weaponSet2NodeIds ?? []);
  const allAllocated = new Set<number>([...mainSet, ...set1Set, ...set2Set]);

  const levelsTo100 = Math.max(0, MAX_CHARACTER_LEVEL - build.level);
  const freeMainBudget = Math.max(0, MAX_MAIN_PASSIVE_POINTS - mainSet.size);
  const pointsAvailableByLevel = Math.min(levelsTo100, freeMainBudget);

  // Filter out weapon-incompatible nodes even if the LLM proposed them explicitly
  let source: 'ai' | 'planner' = 'ai';
  let addedNodes =
    treeData && treeData.nodeMap.size > 0
      ? aiAddedNodes.filter((n) => {
          const def = treeData.nodeMap.get(n.id);
          return !def || isNodeCompatibleWithBuild(def, build);
        })
      : aiAddedNodes;
  const disconnectedIds = getDisconnectedAllocatedNodeIds(treeData, allAllocated);
  const removedNodes = aiRemovedNodes.filter((n) => !disconnectedIds.has(n.id));
  const skippedDisconnectedCount = aiRemovedNodes.length - removedNodes.length;
  let finalRemovedNodes = removedNodes;
  let levelingNodes: AppliedNodeChange[] = [];

  if (planMode === 'leveling') {
    let targetLevelNodes = addedNodes;
    if (targetLevelNodes.length === 0 && treeData && treeData.nodeMap.size > 0) {
      source = 'planner';
      const maxLevelNodes =
        pointsAvailableByLevel > 0 ? Math.min(10, Math.max(6, pointsAvailableByLevel)) : 6;
      targetLevelNodes = findBestConnectedPaths(
        build,
        treeData,
        allAllocated,
        preferences,
        goalText,
        maxLevelNodes
      ).map(toNodeChange);
    }

    if (finalRemovedNodes.length === 0 && pointsAvailableByLevel > 0) {
      const immediateCount = Math.min(targetLevelNodes.length, pointsAvailableByLevel);
      levelingNodes = targetLevelNodes.slice(0, immediateCount);
      addedNodes = [];
    } else {
      addedNodes = targetLevelNodes;
    }
  } else if (addedNodes.length === 0 && treeData && treeData.nodeMap.size > 0) {
    source = 'planner';
    const foundPath = findBestConnectedPaths(
      build,
      treeData,
      allAllocated,
      preferences,
      goalText,
      6
    );
    addedNodes = foundPath.map(toNodeChange);
  }

  if (addedNodes.length === 0 && finalRemovedNodes.length === 0 && levelingNodes.length === 0) {
    return null;
  }

  const netNeeded = Math.max(0, addedNodes.length - finalRemovedNodes.length);
  let pointsFromLeveling = 0;
  let refundsRequired = 0;

  if (planMode === 'respec') {
    refundsRequired = netNeeded;
  } else {
    pointsFromLeveling = Math.min(netNeeded + levelingNodes.length, pointsAvailableByLevel);
    refundsRequired = Math.max(0, netNeeded - pointsFromLeveling);
  }

  // Fill exact orange refund leaves whenever refunds are required (immediate respec or over level cap)
  if (refundsRequired > 0 && treeData && treeData.nodeMap.size > 0) {
    const existingRemoved = new Set(finalRemovedNodes.map((n) => n.id));
    const safeLeaves = findSafeRefundLeaves(
      build,
      treeData,
      mainSet,
      allAllocated,
      refundsRequired,
      preferences,
      goalText
    ).filter((n) => !existingRemoved.has(n.id));
    finalRemovedNodes = [...finalRemovedNodes, ...safeLeaves.map(toNodeChange)];
  }

  // Compute follow-up cyan leveling nodes from the projected tree so the user always
  // sees where to continue allocating after applying immediate changes!
  if (
    treeData &&
    treeData.nodeMap.size > 0 &&
    levelingNodes.length === 0 &&
    levelsTo100 > 0
  ) {
    const projectedAllocated = new Set<number>(allAllocated);
    for (const r of finalRemovedNodes) projectedAllocated.delete(r.id);
    for (const a of addedNodes) projectedAllocated.add(a.id);

    const maxFollowUp = Math.min(8, Math.max(4, levelsTo100));
    const followUpPath = findBestConnectedPaths(
      build,
      treeData,
      projectedAllocated,
      preferences,
      goalText,
      maxFollowUp
    );
    const takenIds = new Set<number>([
      ...addedNodes.map((n) => n.id),
      ...finalRemovedNodes.map((n) => n.id),
    ]);
    levelingNodes = followUpPath
      .filter((n) => !takenIds.has(n.id))
      .map(toNodeChange);
  }

  const actualRefundCount = finalRemovedNodes.length;
  const totalUpcoming = pointsFromLeveling > 0 ? pointsFromLeveling : levelingNodes.length;
  const targetLevel = Math.min(MAX_CHARACTER_LEVEL, build.level + totalUpcoming);

  const effectiveMode: PassiveTreePlanResult['mode'] =
    planMode === 'respec'
      ? 'respec'
      : actualRefundCount > 0 && (pointsFromLeveling > 0 || levelingNodes.length > 0)
        ? 'hybrid'
        : actualRefundCount > 0
          ? 'respec'
          : 'leveling';

  const disconnectedNote =
    skippedDisconnectedCount > 0
      ? ` (Se conservaron ${skippedDisconnectedCount} nodo(s) desconectado(s) porque dependen de una joya equipada.)`
      : '';

  const followUpNote =
    levelingNodes.length > 0 && effectiveMode !== 'leveling'
      ? ` Después, al subir de nivel (Lvl ${build.level}→${targetLevel}), continúa por los ${levelingNodes.length} nodo(s) cian.`
      : '';

  const summary =
    (effectiveMode === 'leveling'
      ? `Ruta de subida de nivel (Lvl ${build.level} → ${targetLevel}): ve asignando los ${levelingNodes.length} nodo(s) cian en orden sin quitar nodos actuales.`
      : effectiveMode === 'hybrid'
        ? `Quita ${actualRefundCount} nodo(s) naranja y añade ${addedNodes.length} morado(s).`
        : `Plan inmediato a nivel ${build.level}: quita ${actualRefundCount} nodo(s) naranja y añade los +${addedNodes.length} nodo(s) morado(s).`) +
    followUpNote +
    disconnectedNote;

  return {
    addedNodes,
    removedNodes: finalRemovedNodes,
    levelingNodes,
    mode: effectiveMode,
    source,
    currentLevel: build.level,
    targetLevel,
    currentMainPoints: mainSet.size,
    maxMainPoints: MAX_MAIN_PASSIVE_POINTS,
    pointsAvailableByLevel,
    pointsFromLeveling,
    refundsRequired: actualRefundCount,
    summary,
  };
}
