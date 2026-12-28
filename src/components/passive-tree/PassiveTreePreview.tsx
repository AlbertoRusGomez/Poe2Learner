import {
  AlertTriangle,
  Crosshair,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getAscendancyPortraitUrls } from '@/core/passive-tree/ascendancyArt';
import {
  getCachedCoreAtlases,
  loadClassBackgroundAtlas,
  loadCoreTreeAtlases,
  resolveClassBackgroundRect,
  resolveMasteryEmblemRect,
  resolveSkillIconRect,
  type CoreTreeAtlases,
  type SpriteAtlas,
  type SpriteRect,
} from '@/core/passive-tree/officialAssets';
import {
  computeBounds,
  fetchOfficialPassiveTree,
  getCachedOfficialPassiveTree,
  isNodeUnlockedForBuild,
  type PassiveNodeKind,
  type PassiveTreeData,
  type PassiveTreeNode,
} from '@/core/passive-tree/treeData';
import type {
  AttributeChoice,
  CharacterBuild,
  ItemRarity,
  JewelRadiusSize,
  SocketedJewel,
} from '@/types';

const JEWEL_RADIUS_MULT: Record<JewelRadiusSize, number> = {
  Small: 0.62,
  Medium: 0.9,
  Large: 1.25,
  'Very Large': 1.65,
};

const JEWEL_RARITY_STYLE: Record<
  ItemRarity,
  {
    borderClass: string;
    headerBg: string;
    titleClass: string;
    diamondFill: string;
    diamondStroke: string;
    ringStroke: string;
    ringFill: string;
  }
> = {
  unique: {
    borderClass: 'border-[#af6025]/80',
    headerBg: 'from-[#1f120b] via-[#3a1f10] to-[#1f120b]',
    titleClass: 'text-[#e38642]',
    diamondFill: '#af6025',
    diamondStroke: '#f0b17a',
    ringStroke: 'rgba(192, 132, 252, 0.85)',
    ringFill: 'rgba(168, 85, 247, 0.10)',
  },
  rare: {
    borderClass: 'border-[#c8aa4a]/80',
    headerBg: 'from-[#1d190c] via-[#332c14] to-[#1d190c]',
    titleClass: 'text-poe-rare',
    diamondFill: '#b89428',
    diamondStroke: '#fff199',
    ringStroke: 'rgba(232, 200, 96, 0.82)',
    ringFill: 'rgba(232, 200, 96, 0.09)',
  },
  magic: {
    borderClass: 'border-poe-magic/80',
    headerBg: 'from-[#101424] via-[#1c2440] to-[#101424]',
    titleClass: 'text-poe-magic',
    diamondFill: '#3b5bdb',
    diamondStroke: '#a5b4fc',
    ringStroke: 'rgba(129, 140, 248, 0.82)',
    ringFill: 'rgba(99, 102, 241, 0.09)',
  },
  normal: {
    borderClass: 'border-zinc-500/80',
    headerBg: 'from-[#181b22] via-[#262b36] to-[#181b22]',
    titleClass: 'text-zinc-100',
    diamondFill: '#52525b',
    diamondStroke: '#d4d4d8',
    ringStroke: 'rgba(74, 222, 128, 0.72)',
    ringFill: 'rgba(52, 211, 153, 0.08)',
  },
};

const ATTRIBUTE_META: Record<
  AttributeChoice,
  { label: string; short: string; fill: string; stroke: string; textClass: string; btnActive: string }
> = {
  str: {
    label: 'Strength',
    short: 'STR',
    fill: '#8f2c28',
    stroke: '#f0827a',
    textClass: 'text-[#f2877e]',
    btnActive: 'border-rose-400/70 bg-rose-500/20 text-rose-200',
  },
  dex: {
    label: 'Dexterity',
    short: 'DEX',
    fill: '#246e48',
    stroke: '#6ce0a0',
    textClass: 'text-emerald-300',
    btnActive: 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200',
  },
  int: {
    label: 'Intelligence',
    short: 'INT',
    fill: '#244e8a',
    stroke: '#7ab3ff',
    textClass: 'text-sky-300',
    btnActive: 'border-sky-400/70 bg-sky-500/20 text-sky-200',
  },
};

function getDisplayStats(
  node: PassiveTreeNode,
  chosenAttr?: AttributeChoice,
): Array<{ text: string; colorClass?: string }> {
  if (node.isGenericAttribute && chosenAttr) {
    const meta = ATTRIBUTE_META[chosenAttr];
    const replaced = node.stats.map((line) => {
      if (/any\s+attribute/i.test(line)) {
        return {
          text: line.replace(/any\s+attribute/i, meta.label),
          colorClass: meta.textClass,
        };
      }
      return { text: line };
    });
    return replaced.length > 0
      ? replaced
      : [{ text: `+5 to ${meta.label}`, colorClass: meta.textClass }];
  }
  return node.stats.map((text) => ({ text }));
}

interface PassiveTreePreviewProps {
  build: CharacterBuild;
  heightMode?: 'embedded' | 'fullscreen';
  onExpand?: () => void;
  /** Nodes proposed to be added now (highlighted in purple). */
  addedNodeIds?: number[];
  /** Nodes proposed to be removed/refunded (highlighted in orange). */
  removedNodeIds?: number[];
  /** Future nodes to continue allocating while leveling up (highlighted in cyan, distinct from Set 1 red / Set 2 green). */
  levelingNodeIds?: number[];
}

interface Camera {
  x: number;
  y: number;
  zoom: number;
}

interface ProjectedAscendancyNode {
  node: PassiveTreeNode;
  x: number;
  y: number;
}

type NodeSetMembership = 'main' | 'set1' | 'set2' | null;
type ActiveSetFilter = 'all' | 'main' | 'set1' | 'set2';

const MAX_MAIN_POINTS = 123;
const MAX_SET_POINTS = 24;

// Subtle, balanced PoE2 palette (no harsh blinding bloom).
const SET_PALETTE: Record<
  Exclude<NodeSetMembership, null>,
  {
    label: string;
    edgeGlow: string;
    edgeCore: string;
    ring: string;
    nodeFill: string;
    nodeStroke: string;
    badgeClass: string;
  }
> = {
  main: {
    label: 'Main',
    edgeGlow: 'rgba(214, 180, 102, 0.14)',
    edgeCore: 'rgba(222, 192, 120, 0.88)',
    ring: 'rgba(222, 192, 120, 0.82)',
    nodeFill: '#c9a65a',
    nodeStroke: '#e8d49c',
    badgeClass: 'border-poe-gold/50 bg-poe-gold/15 text-poe-goldBright',
  },
  set1: {
    label: 'Set 1',
    edgeGlow: 'rgba(224, 96, 74, 0.16)',
    edgeCore: 'rgba(232, 114, 92, 0.90)',
    ring: 'rgba(232, 114, 92, 0.90)',
    nodeFill: '#d6604c',
    nodeStroke: '#f2c0b6',
    badgeClass: 'border-[#e0604a]/50 bg-[#e0604a]/15 text-[#f29b8a]',
  },
  set2: {
    label: 'Set 2',
    edgeGlow: 'rgba(52, 211, 153, 0.16)',
    edgeCore: 'rgba(74, 222, 128, 0.90)',
    ring: 'rgba(74, 222, 128, 0.90)',
    nodeFill: '#34b87e',
    nodeStroke: '#bcefd6',
    badgeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
  },
};

const NODE_HIT_WORLD_RADIUS: Record<PassiveNodeKind, number> = {
  normal: 38,
  ascendancy: 48,
  notable: 60,
  jewel: 60,
  mastery: 52,
  keystone: 84,
  start: 68,
};

const NODE_MIN_SCREEN_PX: Record<PassiveNodeKind, number> = {
  normal: 1.5,
  ascendancy: 2.0,
  notable: 2.8,
  jewel: 3.1,
  mastery: 2.0,
  keystone: 4.2,
  start: 4.5,
};

const KIND_LABELS: Record<PassiveNodeKind, string> = {
  normal: 'Pasiva',
  notable: 'Notable',
  keystone: 'Keystone',
  mastery: 'Maestría',
  jewel: 'Engarce de Joya',
  ascendancy: 'Ascendancy',
  start: 'Inicio de Clase',
};

const KIND_BADGE_CLASSES: Record<PassiveNodeKind, string> = {
  normal: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
  notable: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  keystone: 'border-poe-gold/60 bg-poe-gold/20 text-poe-goldBright',
  mastery: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
  jewel: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  ascendancy: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  start: 'border-poe-gold/50 bg-poe-bg text-poe-gold',
};

// Scale factor converting GGG atlas pixels (meta.scale = 0.5) into crisp non-overlapping world units.
const ATLAS_WORLD_SCALE = 0.78;

function pickFrameRect(
  frames: Record<string, SpriteRect>,
  node: PassiveTreeNode,
  active: boolean,
  highlighted: boolean,
): SpriteRect | null {
  if (node.kind === 'keystone') {
    const key = active
      ? 'frame:KeystoneFrameAllocated'
      : highlighted
        ? 'frame:KeystoneFrameCanAllocate'
        : 'frame:KeystoneFrameUnallocated';
    return frames[key] ?? null;
  }
  if (node.kind === 'jewel') {
    const key = active
      ? 'frame:JewelFrameAllocated'
      : highlighted
        ? 'frame:JewelFrameCanAllocate'
        : 'frame:JewelFrameUnallocated';
    return frames[key] ?? null;
  }
  if (node.kind === 'notable') {
    if (node.ascendancyId) {
      const key = active
        ? 'frame:AscendancyFrameNotableAllocated'
        : highlighted
          ? 'frame:AscendancyFrameNotableCanAllocate'
          : 'frame:AscendancyFrameNotableUnallocated';
      return frames[key] ?? frames['frame:NotableFrameUnallocated'] ?? null;
    }
    const key = active
      ? 'frame:NotableFrameAllocated'
      : highlighted
        ? 'frame:NotableFrameCanAllocate'
        : 'frame:NotableFrameUnallocated';
    return frames[key] ?? null;
  }
  if (node.kind === 'start' && node.ascendancyId) {
    return frames['frame:AscendancyStartNode'] ?? null;
  }
  if (node.ascendancyId) {
    const key = active
      ? 'frame:AscendancyFrameNormalAllocated'
      : highlighted
        ? 'frame:AscendancyFrameNormalCanAllocate'
        : 'frame:AscendancyFrameNormalUnallocated';
    return frames[key] ?? null;
  }
  const key = active
    ? 'frame:PSSkillFrameActive'
    : highlighted
      ? 'frame:PSSkillFrameHighlighted'
      : 'frame:PSSkillFrame';
  return frames[key] ?? null;
}

function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
}

function computeFitCamera(
  bounds: { cx: number; cy: number; width: number; height: number },
  viewportW: number,
  viewportH: number,
  padding = 0.9,
): Camera {
  const safeW = Math.max(120, viewportW);
  const safeH = Math.max(120, viewportH);
  const scaleX = (safeW * padding) / Math.max(100, bounds.width);
  const scaleY = (safeH * padding) / Math.max(100, bounds.height);
  const zoom = Math.min(1.6, Math.max(0.015, Math.min(scaleX, scaleY)));
  return { x: bounds.cx, y: bounds.cy, zoom };
}

export function PassiveTreePreview({
  build,
  heightMode = 'embedded',
  onExpand,
  addedNodeIds,
  removedNodeIds,
  levelingNodeIds,
}: PassiveTreePreviewProps) {
  const isFullscreen = heightMode === 'fullscreen';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<Camera>({ x: 0, y: 0, zoom: 0.08 });
  const fallbackPortraitRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    camX: 0,
    camY: 0,
  });
  const rafRef = useRef<number | null>(null);
  const hasFittedRef = useRef(false);
  const searchCursorRef = useRef(0);
  const scrollHintTimerRef = useRef<number | null>(null);

  const [tree, setTree] = useState<PassiveTreeData | null>(() =>
    getCachedOfficialPassiveTree(),
  );
  const [atlases, setAtlases] = useState<CoreTreeAtlases | null>(() =>
    getCachedCoreAtlases(),
  );
  const [classBgAtlas, setClassBgAtlas] = useState<SpriteAtlas | null>(null);
  const [fallbackPortraitReady, setFallbackPortraitReady] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(
    () => getCachedOfficialPassiveTree() === null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSetFilter, setActiveSetFilter] = useState<ActiveSetFilter>('all');
  const [showAllAscendancies, setShowAllAscendancies] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [zoomPct, setZoomPct] = useState(8);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const [hovered, setHovered] = useState<{
    node: PassiveTreeNode;
    screenX: number;
    screenY: number;
  } | null>(null);
  const [hoveredMedallion, setHoveredMedallion] = useState<{
    screenX: number;
    screenY: number;
  } | null>(null);
  const [selectedNode, setSelectedNode] = useState<PassiveTreeNode | null>(null);
  const [attrOverrides, setAttrOverrides] = useState<Record<number, AttributeChoice>>({});
  const [isDragging, setIsDragging] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    setAttrOverrides({});
  }, [build.id]);

  const getChosenAttribute = useCallback(
    (nodeId: number): AttributeChoice | undefined =>
      attrOverrides[nodeId] ?? build.passiveTree.attributeSelections?.[nodeId],
    [attrOverrides, build.passiveTree.attributeSelections],
  );

  const loadTree = useCallback(async (forceRefresh = false) => {
    setLoadError(null);
    setIsLoading(true);
    try {
      const [treeData, coreAtlases] = await Promise.all([
        fetchOfficialPassiveTree(forceRefresh),
        loadCoreTreeAtlases().catch(() => null),
      ]);
      setTree(treeData);
      if (coreAtlases) setAtlases(coreAtlases);
      hasFittedRef.current = false;
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el árbol oficial de PoE2.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!tree) {
      void loadTree(false);
    } else if (!atlases) {
      void loadCoreTreeAtlases()
        .then((loaded) => setAtlases(loaded))
        .catch(() => undefined);
    }
  }, [atlases, loadTree, tree]);

  // Load GGG's official 1500x1500 circular background atlas for the build's class/ascendancy.
  useEffect(() => {
    let cancelled = false;
    setClassBgAtlas(null);
    void loadClassBackgroundAtlas(build.class).then((atlas) => {
      if (!cancelled && atlas) setClassBgAtlas(atlas);
    });
    return () => {
      cancelled = true;
    };
  }, [build.class]);

  // Fallback portrait only used if GGG's class background atlas isn't available.
  useEffect(() => {
    if (classBgAtlas) return;
    const officialUrls =
      tree && build.ascendancy
        ? tree.ascendancyArtMap[build.ascendancy.trim().toLowerCase()] ?? []
        : [];
    const fallbackUrls = getAscendancyPortraitUrls(build.class, build.ascendancy);
    const urls = [...new Set([...officialUrls, ...fallbackUrls])];

    let cancelled = false;
    fallbackPortraitRef.current = null;
    setFallbackPortraitReady(false);

    const tryLoad = (index: number) => {
      if (cancelled || index >= urls.length) return;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.onload = () => {
        if (cancelled) return;
        fallbackPortraitRef.current = img;
        setFallbackPortraitReady(true);
      };
      img.onerror = () => {
        if (!cancelled) tryLoad(index + 1);
      };
      img.src = urls[index];
    };

    tryLoad(0);
    return () => {
      cancelled = true;
    };
  }, [build.ascendancy, build.class, classBgAtlas, tree]);

  const addedDiffSet = useMemo(() => new Set<number>(addedNodeIds ?? []), [addedNodeIds]);
  const removedDiffSet = useMemo(() => new Set<number>(removedNodeIds ?? []), [removedNodeIds]);
  const levelingDiffSet = useMemo(() => new Set<number>(levelingNodeIds ?? []), [levelingNodeIds]);

  const { mainSet, set1Set, set2Set, allAllocatedSet } = useMemo(() => {
    const main = new Set<number>(build.passiveTree.allocatedNodeIds);
    const s1Raw = new Set<number>(build.passiveTree.weaponSet1NodeIds ?? []);
    const s2Raw = new Set<number>(build.passiveTree.weaponSet2NodeIds ?? []);

    const s1 = new Set<number>();
    const s2 = new Set<number>();
    for (const id of s1Raw) {
      if (s2Raw.has(id)) main.add(id);
      else if (!main.has(id)) s1.add(id);
    }
    for (const id of s2Raw) {
      if (!s1Raw.has(id) && !main.has(id)) s2.add(id);
    }

    return {
      mainSet: main,
      set1Set: s1,
      set2Set: s2,
      allAllocatedSet: new Set<number>([...main, ...s1, ...s2]),
    };
  }, [
    build.passiveTree.allocatedNodeIds,
    build.passiveTree.weaponSet1NodeIds,
    build.passiveTree.weaponSet2NodeIds,
  ]);

  const getNodeMembership = useCallback(
    (nodeId: number): NodeSetMembership => {
      if (mainSet.has(nodeId)) return 'main';
      if (set1Set.has(nodeId)) return 'set1';
      if (set2Set.has(nodeId)) return 'set2';
      return null;
    },
    [mainSet, set1Set, set2Set],
  );

  const masteryIdSet = useMemo(
    () => new Set(Object.keys(build.passiveTree.masterySelections ?? {}).map(Number)),
    [build.passiveTree.masterySelections],
  );

  // Project the build's Ascendancy nodes directly onto the central (0, 0) medallion.
  const medallionAscendancy = useMemo(() => {
    if (!tree || !build.ascendancy) {
      return {
        ascendancyId: undefined as string | undefined,
        nodes: [] as ProjectedAscendancyNode[],
        edges: [] as Array<[number, number]>,
        map: new Map<number, ProjectedAscendancyNode>(),
        startProjected: null as ProjectedAscendancyNode | null,
        linkedClassStart: null as PassiveTreeNode | null,
      };
    }

    const targetName = build.ascendancy.trim().toLowerCase();
    const rawAscNodes = tree.nodes.filter(
      (n) => n.ascendancyName?.trim().toLowerCase() === targetName,
    );
    if (rawAscNodes.length === 0) {
      return {
        ascendancyId: undefined,
        nodes: [],
        edges: [],
        map: new Map(),
        startProjected: null,
        linkedClassStart: null,
      };
    }

    const b = computeBounds(rawAscNodes);
    const maxSpan = Math.max(b.width, b.height, 1);
    const targetRadius = tree.centerHoleRadius * 0.72;
    const scale = (targetRadius * 1.9) / maxSpan;

    const projected: ProjectedAscendancyNode[] = rawAscNodes.map((node) => ({
      node,
      x: tree.centerX + (node.x - b.cx) * scale,
      y: tree.centerY + (node.y - b.cy) * scale,
    }));
    const map = new Map<number, ProjectedAscendancyNode>(
      projected.map((p) => [p.node.id, p]),
    );

    const edgeKeys = new Set<string>();
    const edges: Array<[number, number]> = [];
    for (const p of projected) {
      for (const targetId of p.node.connections) {
        if (!map.has(targetId) || targetId === p.node.id) continue;
        const lo = Math.min(p.node.id, targetId);
        const hi = Math.max(p.node.id, targetId);
        const key = `${lo}:${hi}`;
        if (edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        edges.push([lo, hi]);
      }
    }

    // Find the ascendancy start node and its connected main-tree class start node (e.g. 40721 -> 54447).
    const startProjected = projected.find((p) => p.node.kind === 'start') ?? null;
    let linkedClassStart: PassiveTreeNode | null = null;
    if (startProjected) {
      for (const targetId of startProjected.node.connections) {
        const candidate = tree.nodeMap.get(targetId);
        if (candidate && candidate.isMainTree && candidate.kind === 'start') {
          linkedClassStart = candidate;
          break;
        }
      }
    }

    return {
      ascendancyId: rawAscNodes[0]?.ascendancyId,
      nodes: projected,
      edges,
      map,
      startProjected,
      linkedClassStart,
    };
  }, [build.ascendancy, tree]);

  const isNodeDisplayed = useCallback(
    (node: PassiveTreeNode) => {
      if (node.isMastery && !masteryIdSet.has(node.id)) return false;
      if ((node.isFree || node.isBlighted) && !allAllocatedSet.has(node.id)) return false;
      if (
        !isNodeUnlockedForBuild(
          node,
          allAllocatedSet,
          medallionAscendancy.ascendancyId,
          build.ascendancy,
        )
      ) {
        return false;
      }
      if (!showAllAscendancies && node.isMainTree === false) {
        return false;
      }
      return true;
    },
    [
      allAllocatedSet,
      build.ascendancy,
      masteryIdSet,
      medallionAscendancy.ascendancyId,
      showAllAscendancies,
    ],
  );

  const getSocketedJewel = useCallback(
    (nodeId: number): SocketedJewel | undefined => build.passiveTree.jewels?.[nodeId],
    [build.passiveTree.jewels],
  );

  // Only draw a highlighted radius circle when a jewel actually enables allocating disconnected nodes
  // (e.g. From Nothing / Controlled Metamorphosis / Thread of Hope), OR when an allocated main-tree node
  // is not path-connected to the class start node. Normal allocated/empty sockets do NOT show a circle.
  const jewelHighlightRings = useMemo(() => {
    if (!tree) {
      return [] as Array<{
        x: number;
        y: number;
        r: number;
        stroke: string;
        fill: string;
      }>;
    }

    const allocatedMain = tree.nodes.filter(
      (n) => n.isMainTree && allAllocatedSet.has(n.id),
    );
    const startNodes = allocatedMain.filter((n) => n.kind === 'start');
    const reached = new Set<number>();

    if (startNodes.length > 0) {
      const queue = startNodes.map((n) => n.id);
      for (const id of queue) reached.add(id);
      while (queue.length > 0) {
        const currId = queue.shift()!;
        const curr = tree.nodeMap.get(currId);
        if (!curr) continue;
        for (const nextId of curr.connections) {
          if (reached.has(nextId) || !allAllocatedSet.has(nextId)) continue;
          const next = tree.nodeMap.get(nextId);
          if (!next || !next.isMainTree) continue;
          reached.add(nextId);
          queue.push(nextId);
        }
      }
    }

    const rings: Array<{ x: number; y: number; r: number; stroke: string; fill: string }> = [];
    const seen = new Set<string>();
    const addRing = (x: number, y: number, r: number, stroke: string, fill: string) => {
      const key = `${Math.round(x / 50)}:${Math.round(y / 50)}`;
      if (seen.has(key)) return;
      seen.add(key);
      rings.push({ x, y, r, stroke, fill });
    };

    // 1. Explicit jewels that allow allocating disconnected nodes (e.g. From Nothing -> highlight target Keystone).
    const jewels = build.passiveTree.jewels ?? {};
    for (const [idStr, jewel] of Object.entries(jewels)) {
      if (!jewel.enablesDisconnected) continue;
      const socketNode = tree.nodeMap.get(Number(idStr));
      if (!socketNode) continue;
      const targetNode = jewel.targetNodeId ? tree.nodeMap.get(jewel.targetNodeId) : socketNode;
      if (!targetNode) continue;
      const style = JEWEL_RARITY_STYLE[jewel.rarity];
      const mult = jewel.radius ? JEWEL_RADIUS_MULT[jewel.radius] : 0.85;
      addRing(
        targetNode.x,
        targetNode.y,
        tree.jewelRadiusWorld * mult,
        style.ringStroke,
        style.ringFill,
      );
    }

    // 2. Any genuinely disconnected allocated main-tree nodes grouped into connected islands
    //    so each disconnected cluster shows ONE clean circle (instead of one circle per node).
    if (startNodes.length > 0) {
      const disconnected = allocatedMain.filter(
        (n) => !reached.has(n.id) && n.kind !== 'jewel',
      );
      const discSet = new Set(disconnected.map((n) => n.id));
      const visitedIsland = new Set<number>();

      for (const seed of disconnected) {
        if (visitedIsland.has(seed.id)) continue;
        const island: PassiveTreeNode[] = [];
        const q = [seed.id];
        visitedIsland.add(seed.id);

        while (q.length > 0) {
          const cid = q.shift()!;
          const cNode = tree.nodeMap.get(cid);
          if (!cNode) continue;
          island.push(cNode);
          for (const nextId of cNode.connections) {
            if (!discSet.has(nextId) || visitedIsland.has(nextId)) continue;
            visitedIsland.add(nextId);
            q.push(nextId);
          }
        }

        // Skip island if an explicit jewel ring already covers its nodes
        const alreadyCovered = island.some((node) =>
          rings.some((ring) => Math.hypot(node.x - ring.x, node.y - ring.y) <= ring.r * 1.05),
        );
        if (alreadyCovered) continue;

        // Center on the island's Keystone (if present, matching From Nothing) or centroid
        const keystone = island.find((n) => n.kind === 'keystone');
        const cx = keystone
          ? keystone.x
          : island.reduce((sum, n) => sum + n.x, 0) / island.length;
        const cy = keystone
          ? keystone.y
          : island.reduce((sum, n) => sum + n.y, 0) / island.length;
        const maxDist = island.reduce(
          (mx, n) => Math.max(mx, Math.hypot(n.x - cx, n.y - cy)),
          0,
        );
        const radius =
          island.length === 1
            ? tree.jewelRadiusWorld * 0.52
            : Math.max(tree.jewelRadiusWorld * 0.58, maxDist + 130);

        addRing(
          cx,
          cy,
          radius,
          'rgba(129, 140, 248, 0.85)',
          'rgba(99, 102, 241, 0.08)',
        );
      }
    }

    return rings;
  }, [allAllocatedSet, build.passiveTree.jewels, tree]);

  // Precompute real GGG cluster emblem hubs (`isMastery` nodes) + tight subtle rings
  // (replaces oversized neon radial "fireworks" blobs with PoB2-style centered cluster art).
  const clusterHubs = useMemo(() => {
    if (!tree) {
      return [] as Array<{
        x: number;
        y: number;
        r: number;
        rgb: string;
        icon?: string;
        allocatedCount: number;
      }>;
    }

    const pickClusterRgb = (text: string): string => {
      if (/\bfire\b|ignite|burn|flammab/i.test(text)) return '234, 88, 12';
      if (/\bcold\b|freeze|chill|frost/i.test(text)) return '56, 189, 248';
      if (/\blightning\b|shock|electrocute/i.test(text)) return '250, 204, 21';
      if (/\bchaos\b|poison|wither|curse/i.test(text)) return '168, 85, 247';
      if (/\bmaximum life\b|life regeneration|life leech|flask/i.test(text)) return '220, 38, 38';
      if (/\benergy shield\b|recharge|ward/i.test(text)) return '59, 130, 246';
      if (/\bevasion\b|movement speed|projectile|\bbow\b|attack speed|dexterity/i.test(text)) {
        return '34, 197, 94';
      }
      if (/\bcritical\b/i.test(text)) return '234, 179, 8';
      if (/\barmour\b|block|\bshield\b|melee|physical|bleed|stun|strength/i.test(text)) {
        return '217, 119, 6';
      }
      if (/\bspell\b|\bmana\b|minion|totem|spirit|intelligence/i.test(text)) return '99, 102, 241';
      return '180, 155, 108';
    };

    const byGroup = new Map<number, PassiveTreeNode[]>();
    const masteryByGroup = new Map<number, PassiveTreeNode>();
    for (const node of tree.nodes) {
      if (!node.isMainTree || node.isFree || node.isBlighted) continue;
      if (node.isMastery) {
        masteryByGroup.set(node.groupId, node);
        continue;
      }
      if (node.kind === 'start' || node.kind === 'jewel') continue;
      const list = byGroup.get(node.groupId);
      if (list) list.push(node);
      else byGroup.set(node.groupId, [node]);
    }

    const result: Array<{
      x: number;
      y: number;
      r: number;
      rgb: string;
      icon?: string;
      allocatedCount: number;
    }> = [];

    for (const [groupId, nodes] of byGroup.entries()) {
      const mastery = masteryByGroup.get(groupId);
      if (!mastery && nodes.length < 2) continue;

      const cx = mastery ? mastery.x : nodes.reduce((s, n) => s + n.x, 0) / nodes.length;
      const cy = mastery ? mastery.y : nodes.reduce((s, n) => s + n.y, 0) / nodes.length;
      const maxDist = nodes.reduce(
        (mx, n) => Math.max(mx, Math.hypot(n.x - cx, n.y - cy)),
        0,
      );
      const r = mastery
        ? Math.max(145, Math.min(280, maxDist * 0.72))
        : Math.max(125, Math.min(240, maxDist * 0.66));
      const combined = nodes.map((n) => `${n.name} ${n.stats.join(' ')}`).join(' ');
      const allocatedCount = nodes.filter((n) => allAllocatedSet.has(n.id)).length;
      // Prefer GGG mastery hub icon, falling back to the cluster's main Notable icon for real PoE2 art
      const fallbackIcon =
        nodes.find((n) => n.kind === 'notable' && n.icon)?.icon ??
        nodes.find((n) => n.icon)?.icon;

      result.push({
        x: cx,
        y: cy,
        r,
        rgb: pickClusterRgb(combined),
        icon: mastery?.icon ?? fallbackIcon,
        allocatedCount,
      });
    }
    return result;
  }, [allAllocatedSet, tree]);

  const matchedAllocatedNodes = useMemo(() => {
    if (!tree) return [];
    const matched: PassiveTreeNode[] = [];
    for (const id of allAllocatedSet) {
      const node = tree.nodeMap.get(id);
      if (node) matched.push(node);
    }
    return matched;
  }, [tree, allAllocatedSet]);

  const allocatedStats = useMemo(() => {
    let keystones = 0;
    let notables = 0;
    let jewels = 0;
    for (const node of matchedAllocatedNodes) {
      if (node.kind === 'keystone') keystones += 1;
      else if (node.kind === 'notable') notables += 1;
      else if (node.kind === 'jewel') jewels += 1;
    }
    return {
      matched: matchedAllocatedNodes.length,
      total: allAllocatedSet.size,
      keystones,
      notables,
      jewels,
    };
  }, [matchedAllocatedNodes, allAllocatedSet.size]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !tree) return new Set<number>();
    const hits = new Set<number>();
    for (const node of tree.nodes) {
      if (!isNodeDisplayed(node) && !medallionAscendancy.map.has(node.id)) {
        continue;
      }
      if (
        node.name.toLowerCase().includes(q) ||
        node.stats.some((line) => line.toLowerCase().includes(q)) ||
        String(node.id) === q
      ) {
        hits.add(node.id);
      }
    }
    return hits;
  }, [isNodeDisplayed, medallionAscendancy.map, searchQuery, tree]);

  const updateZoomReadout = useCallback(() => {
    setZoomPct(Math.max(1, Math.round(cameraRef.current.zoom * 100)));
  }, []);

  const isSetHighlighted = useCallback(
    (membership: NodeSetMembership) => {
      if (membership === null) return false;
      if (activeSetFilter === 'all') return true;
      return activeSetFilter === membership;
    },
    [activeSetFilter],
  );

  const renderTree = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !tree || canvasSize.w <= 0 || canvasSize.h <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvasSize.w;
    const height = canvasSize.h;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.fillStyle = '#050608';
    ctx.fillRect(0, 0, width, height);

    const cam = cameraRef.current;
    const zoom = cam.zoom;

    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);

    const medR = tree.centerHoleRadius;
    const auraR = medR * 1.9;
    const aura = ctx.createRadialGradient(
      tree.centerX,
      tree.centerY,
      medR * 0.45,
      tree.centerX,
      tree.centerY,
      auraR,
    );
    aura.addColorStop(0, 'rgba(180, 118, 86, 0.22)');
    aura.addColorStop(0.55, 'rgba(110, 72, 54, 0.06)');
    aura.addColorStop(1, 'rgba(5, 6, 8, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(tree.centerX, tree.centerY, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Draw highlighted radius circles ONLY for jewels that allow allocating disconnected nodes
    // (or genuinely disconnected allocated nodes). Normal sockets do NOT display a circle.
    for (const ring of jewelHighlightRings) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.fillStyle = ring.fill;
      ctx.fill();
      ctx.lineWidth = Math.max(2.0 / zoom, 16);
      ctx.strokeStyle = ring.stroke;
      ctx.stroke();
      ctx.restore();
    }

    const padWorld = 240 / Math.max(0.02, zoom);
    const minVisX = cam.x - width / (2 * zoom) - padWorld;
    const maxVisX = cam.x + width / (2 * zoom) + padWorld;
    const minVisY = cam.y - height / (2 * zoom) - padWorld;
    const maxVisY = cam.y + height / (2 * zoom) + padWorld;

    // PoB2-style centered cluster emblem hubs (real GGG mastery art clipped tightly inside each cluster ring)
    for (const hub of clusterHubs) {
      if (
        hub.x + hub.r < minVisX ||
        hub.x - hub.r > maxVisX ||
        hub.y + hub.r < minVisY ||
        hub.y - hub.r > maxVisY
      ) {
        continue;
      }

      const isActiveCluster = hub.allocatedCount > 0;
      const emblem = atlases ? resolveMasteryEmblemRect(atlases, hub.icon) : null;

      ctx.save();
      ctx.beginPath();
      ctx.arc(hub.x, hub.y, hub.r, 0, Math.PI * 2);
      ctx.clip();

      // Crisp, contained colored medallion strictly inside the cluster ring (no fireworks bleed!)
      const wash = ctx.createRadialGradient(hub.x, hub.y, hub.r * 0.1, hub.x, hub.y, hub.r);
      wash.addColorStop(0, `rgba(${hub.rgb}, ${isActiveCluster ? 0.36 : 0.22})`);
      wash.addColorStop(0.68, `rgba(${hub.rgb}, ${isActiveCluster ? 0.14 : 0.08})`);
      wash.addColorStop(1, `rgba(${hub.rgb}, 0)`);
      ctx.fillStyle = wash;
      ctx.fillRect(hub.x - hub.r, hub.y - hub.r, hub.r * 2, hub.r * 2);

      // Painted PoE2 cluster emblem / notable artwork inside the medallion
      if (emblem) {
        const size = hub.r * 1.25;
        ctx.globalAlpha = isActiveCluster ? 0.55 : 0.30;
        ctx.drawImage(
          emblem.atlas.image,
          emblem.rect.x,
          emblem.rect.y,
          emblem.rect.w,
          emblem.rect.h,
          hub.x - size / 2,
          hub.y - size / 2,
          size,
          size,
        );
      }
      ctx.restore();

      // Clean colored bezel defining the cluster footprint
      if (hub.r * zoom >= 8) {
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, hub.r * 0.86, 0, Math.PI * 2);
        ctx.strokeStyle = isActiveCluster
          ? `rgba(${hub.rgb}, 0.44)`
          : `rgba(${hub.rgb}, 0.20)`;
        ctx.lineWidth = Math.max(0.9 / zoom, 6);
        ctx.stroke();
      }
    }

    const { nodeMap, edges } = tree;
    ctx.lineCap = 'round';

    const drawEdgePath = (edge: (typeof edges)[number], a: PassiveTreeNode, b: PassiveTreeNode) => {
      ctx.beginPath();
      if (edge.arc) {
        ctx.arc(
          edge.arc.cx,
          edge.arc.cy,
          edge.arc.r,
          edge.arc.startAngle,
          edge.arc.endAngle,
          edge.arc.anticlockwise,
        );
      } else {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    };

    const allocatedEdgeBuckets: Record<
      Exclude<NodeSetMembership, null>,
      Array<{ edge: (typeof edges)[number]; a: PassiveTreeNode; b: PassiveTreeNode }>
    > = {
      main: [],
      set1: [],
      set2: [],
    };
    const addedDiffEdges: Array<{
      edge: (typeof edges)[number];
      a: PassiveTreeNode;
      b: PassiveTreeNode;
    }> = [];
    const levelingDiffEdges: Array<{
      edge: (typeof edges)[number];
      a: PassiveTreeNode;
      b: PassiveTreeNode;
    }> = [];
    const removedDiffEdges: Array<{
      edge: (typeof edges)[number];
      a: PassiveTreeNode;
      b: PassiveTreeNode;
    }> = [];

    // Unallocated connections in warm native PoE2 antique bronze-gold (matching the in-game tree).
    ctx.strokeStyle = 'rgba(154, 134, 92, 0.42)';
    ctx.lineWidth = Math.max(1.0 / zoom, 10);

    for (const edge of edges) {
      const a = nodeMap.get(edge.a);
      const b = nodeMap.get(edge.b);
      if (!a || !b || !isNodeDisplayed(a) || !isNodeDisplayed(b)) continue;
      if (
        (a.x < minVisX && b.x < minVisX) ||
        (a.x > maxVisX && b.x > maxVisX) ||
        (a.y < minVisY && b.y < minVisY) ||
        (a.y > maxVisY && b.y > maxVisY)
      ) {
        continue;
      }

      const memA = getNodeMembership(a.id);
      const memB = getNodeMembership(b.id);
      const isAddedEdge =
        (addedDiffSet.has(a.id) || addedDiffSet.has(b.id)) &&
        (memA || addedDiffSet.has(a.id)) &&
        (memB || addedDiffSet.has(b.id));
      const isLevelingEdge =
        (levelingDiffSet.has(a.id) || levelingDiffSet.has(b.id)) &&
        (memA || addedDiffSet.has(a.id) || levelingDiffSet.has(a.id)) &&
        (memB || addedDiffSet.has(b.id) || levelingDiffSet.has(b.id));
      const isRemovedEdge =
        (removedDiffSet.has(a.id) || removedDiffSet.has(b.id)) &&
        (memA || removedDiffSet.has(a.id)) &&
        (memB || removedDiffSet.has(b.id));

      if (isRemovedEdge) {
        removedDiffEdges.push({ edge, a, b });
      } else if (isAddedEdge) {
        addedDiffEdges.push({ edge, a, b });
      } else if (isLevelingEdge) {
        levelingDiffEdges.push({ edge, a, b });
      } else if (memA && memB) {
        const edgeSet: Exclude<NodeSetMembership, null> =
          memA === 'set1' || memB === 'set1'
            ? memA === 'set2' || memB === 'set2'
              ? 'main'
              : 'set1'
            : memA === 'set2' || memB === 'set2'
              ? 'set2'
              : 'main';
        allocatedEdgeBuckets[edgeSet].push({ edge, a, b });
      } else {
        drawEdgePath(edge, a, b);
      }
    }

    // Subtle double-pass allocated paths (Main gold, Set 1 coral-red, Set 2 emerald green).
    for (const setKey of ['main', 'set1', 'set2'] as const) {
      const list = allocatedEdgeBuckets[setKey];
      if (list.length === 0) continue;
      const palette = SET_PALETTE[setKey];
      const dimmed = !isSetHighlighted(setKey);

      if (!dimmed) {
        ctx.strokeStyle = palette.edgeGlow;
        ctx.lineWidth = Math.max(4.0 / zoom, 32);
        for (const item of list) drawEdgePath(item.edge, item.a, item.b);
      }

      ctx.strokeStyle = dimmed ? 'rgba(146, 128, 92, 0.24)' : palette.edgeCore;
      ctx.lineWidth = dimmed ? Math.max(1.0 / zoom, 10) : Math.max(1.9 / zoom, 18);
      for (const item of list) drawEdgePath(item.edge, item.a, item.b);
    }

    // Proposed removed paths in dashed orange
    if (removedDiffEdges.length > 0) {
      ctx.save();
      ctx.setLineDash([Math.max(5 / zoom, 28), Math.max(4 / zoom, 22)]);
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.35)';
      ctx.lineWidth = Math.max(4.5 / zoom, 36);
      for (const item of removedDiffEdges) drawEdgePath(item.edge, item.a, item.b);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = Math.max(2.2 / zoom, 20);
      for (const item of removedDiffEdges) drawEdgePath(item.edge, item.a, item.b);
      ctx.restore();
    }

    // Proposed added paths in glowing purple
    if (addedDiffEdges.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.38)';
      ctx.lineWidth = Math.max(4.8 / zoom, 38);
      for (const item of addedDiffEdges) drawEdgePath(item.edge, item.a, item.b);
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = Math.max(2.3 / zoom, 22);
      for (const item of addedDiffEdges) drawEdgePath(item.edge, item.a, item.b);
      ctx.restore();
    }

    // Future leveling path in glowing dashed cyan (distinct from Set 1 red / Set 2 green)
    if (levelingDiffEdges.length > 0) {
      ctx.save();
      ctx.setLineDash([Math.max(6 / zoom, 32), Math.max(4 / zoom, 20)]);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
      ctx.lineWidth = Math.max(4.5 / zoom, 36);
      for (const item of levelingDiffEdges) drawEdgePath(item.edge, item.a, item.b);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = Math.max(2.2 / zoom, 20);
      for (const item of levelingDiffEdges) drawEdgePath(item.edge, item.a, item.b);
      ctx.restore();
    }

    // Official bridge connector between the Ascendancy start node and the class start node on the ring.
    if (medallionAscendancy.startProjected && medallionAscendancy.linkedClassStart) {
      const ascStart = medallionAscendancy.startProjected;
      const clsStart = medallionAscendancy.linkedClassStart;
      const bothAlloc =
        allAllocatedSet.has(ascStart.node.id) && allAllocatedSet.has(clsStart.id);
      ctx.beginPath();
      ctx.moveTo(ascStart.x, ascStart.y);
      ctx.lineTo(clsStart.x, clsStart.y);
      ctx.strokeStyle = bothAlloc
        ? SET_PALETTE.main.edgeCore
        : 'rgba(196, 168, 108, 0.45)';
      ctx.lineWidth = bothAlloc ? Math.max(1.8 / zoom, 16) : Math.max(1.0 / zoom, 10);
      ctx.stroke();
    }

    // Draw official GGG Center Ascendancy Medallion BEFORE projected nodes so nodes sit crisp on top.
    const medX = tree.centerX;
    const medY = tree.centerY;
    const clipR = medR * 0.96;

    ctx.save();
    ctx.beginPath();
    ctx.arc(medX, medY, medR, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0908';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(medX, medY, clipR, 0, Math.PI * 2);
    ctx.clip();

    const bgRect = classBgAtlas
      ? resolveClassBackgroundRect(classBgAtlas, medallionAscendancy.ascendancyId)
      : null;

    if (classBgAtlas && bgRect) {
      // Scale up slightly (+7%) so GGG's circular illustration reaches cleanly to the gold bezel rim.
      const diameter = clipR * 2.14;
      ctx.drawImage(
        classBgAtlas.image,
        bgRect.x,
        bgRect.y,
        bgRect.w,
        bgRect.h,
        medX - diameter / 2,
        medY - diameter / 2,
        diameter,
        diameter,
      );
    } else if (fallbackPortraitRef.current && fallbackPortraitRef.current.complete) {
      const img = fallbackPortraitRef.current;
      const diameter = clipR * 2;
      const scale = Math.max(diameter / img.naturalWidth, diameter / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = Math.min(medX - clipR, Math.max(medX + clipR - dw, medX - dw / 2));
      const dy = Math.min(medY - clipR, Math.max(medY + clipR - dh, medY - dh / 2));
      ctx.drawImage(img, dx, dy, dw, dh);
    }

    const vig = ctx.createRadialGradient(medX, medY, clipR * 0.56, medX, medY, clipR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(5,4,4,0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(medX - clipR, medY - clipR, clipR * 2, clipR * 2);
    ctx.restore();

    // Subtle double gold bezel around medallion
    ctx.beginPath();
    ctx.arc(medX, medY, medR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(202, 172, 112, 0.78)';
    ctx.lineWidth = Math.max(1.8 / zoom, medR * 0.024);
    ctx.stroke();
    ctx.restore();

    // Helper to draw a node with GGG's official ornate frame + spritesheet icon.
    const hoveredId = hovered?.node.id ?? null;
    const selectedId = selectedNode?.id ?? null;
    const hasSearch = searchMatches.size > 0;

    const drawOfficialNode = (
      node: PassiveTreeNode,
      nx: number,
      ny: number,
      scaleMultiplier = 1,
    ) => {
      const membership = getNodeMembership(node.id);
      const isDiffAdded = addedDiffSet.has(node.id);
      const isDiffLeveling = levelingDiffSet.has(node.id);
      const isDiffRemoved = removedDiffSet.has(node.id);
      const allocated = membership !== null;
      const setActive = isSetHighlighted(membership);
      const isHighlighted = node.id === hoveredId || node.id === selectedId;
      const isSearchHit = hasSearch && searchMatches.has(node.id);
      const activeVisual = (allocated && setActive) || isDiffAdded || isDiffLeveling;

      const minR = NODE_MIN_SCREEN_PX[node.kind] / zoom;
      const baseWorldR = NODE_HIT_WORLD_RADIUS[node.kind] * scaleMultiplier;
      const fallbackR = Math.max(baseWorldR, minR);

      if (isSearchHit) {
        ctx.beginPath();
        ctx.arc(nx, ny, fallbackR + 6 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.fill();
        ctx.lineWidth = 1.6 / zoom;
        ctx.strokeStyle = '#38bdf8';
        ctx.stroke();
      }

      if (isDiffAdded) {
        ctx.beginPath();
        ctx.arc(nx, ny, fallbackR + 7 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.34)';
        ctx.fill();
        ctx.lineWidth = Math.max(2.0 / zoom, 10 * scaleMultiplier);
        ctx.strokeStyle = '#c084fc';
        ctx.stroke();
      } else if (isDiffLeveling) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(nx, ny, fallbackR + 7 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
        ctx.fill();
        ctx.setLineDash([Math.max(4 / zoom, 18), Math.max(3 / zoom, 14)]);
        ctx.lineWidth = Math.max(2.0 / zoom, 10 * scaleMultiplier);
        ctx.strokeStyle = '#22d3ee';
        ctx.stroke();
        ctx.restore();
      } else if (isDiffRemoved) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(nx, ny, fallbackR + 7 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
        ctx.fill();
        ctx.setLineDash([Math.max(4 / zoom, 18), Math.max(3 / zoom, 14)]);
        ctx.lineWidth = Math.max(2.0 / zoom, 10 * scaleMultiplier);
        ctx.strokeStyle = '#fb923c';
        ctx.stroke();
        ctx.restore();
      } else if (activeVisual && membership) {
        ctx.beginPath();
        ctx.arc(nx, ny, fallbackR + 4 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = SET_PALETTE[membership].edgeGlow;
        ctx.fill();
      }

      // Draw crisp official GGG icon + frame when atlases are ready and zoomed past micro-overview.
      if (atlases && fallbackR * zoom >= 2.2) {
        const frameRect = pickFrameRect(
          atlases.frames.frames,
          node,
          activeVisual,
          isHighlighted,
        );
        const isNotableLike = node.kind === 'notable' || node.kind === 'keystone';
        const iconAtlas = activeVisual ? atlases.skillsActive : atlases.skillsDisabled;
        const iconRect = resolveSkillIconRect(
          iconAtlas,
          node.icon,
          activeVisual,
          isNotableLike,
        );

        const drawScale = (ATLAS_WORLD_SCALE * scaleMultiplier) / atlases.frames.scale;

        const chosenAttr = node.isGenericAttribute ? getChosenAttribute(node.id) : undefined;
        if (chosenAttr && activeVisual) {
          const meta = ATTRIBUTE_META[chosenAttr];
          const frameSpan = frameRect
            ? Math.max(frameRect.w, frameRect.h) * drawScale
            : fallbackR * 2;
          const attrR = frameSpan * 0.31;
          ctx.save();
          ctx.beginPath();
          ctx.arc(nx, ny, attrR, 0, Math.PI * 2);
          ctx.fillStyle = meta.fill;
          ctx.fill();
          ctx.lineWidth = Math.max(1.0 / zoom, 5 * scaleMultiplier);
          ctx.strokeStyle = meta.stroke;
          ctx.stroke();

          // Crisp attribute cross emblem matching the native PoE2 attribute node icon.
          const arm = attrR * 0.5;
          ctx.beginPath();
          ctx.moveTo(nx - arm, ny);
          ctx.lineTo(nx + arm, ny);
          ctx.moveTo(nx, ny - arm);
          ctx.lineTo(nx, ny + arm);
          ctx.lineWidth = Math.max(1.2 / zoom, 6 * scaleMultiplier);
          ctx.strokeStyle = '#f8fafc';
          ctx.stroke();
          ctx.restore();
        } else if (iconRect && node.kind !== 'jewel' && node.kind !== 'start') {
          const iconScale = (ATLAS_WORLD_SCALE * scaleMultiplier) / iconAtlas.scale;
          const iw = iconRect.w * iconScale;
          const ih = iconRect.h * iconScale;
          const iconR = Math.max(iw, ih) * 0.5;
          ctx.save();
          ctx.beginPath();
          ctx.arc(nx, ny, iconR * 0.94, 0, Math.PI * 2);
          ctx.clip();
          ctx.globalAlpha = activeVisual ? 0.98 : isHighlighted ? 0.92 : 0.72;
          ctx.drawImage(
            iconAtlas.image,
            iconRect.x,
            iconRect.y,
            iconRect.w,
            iconRect.h,
            nx - iw / 2,
            ny - ih / 2,
            iw,
            ih,
          );
          ctx.restore();
        }

        if (frameRect) {
          const fw = frameRect.w * drawScale;
          const fh = frameRect.h * drawScale;
          ctx.drawImage(
            atlases.frames.image,
            frameRect.x,
            frameRect.y,
            frameRect.w,
            frameRect.h,
            nx - fw / 2,
            ny - fh / 2,
            fw,
            fh,
          );

          // Render socketed jewel gem colored by rarity (unique orange, rare gold, magic blue).
          if (node.kind === 'jewel') {
            const jewel = getSocketedJewel(node.id);
            if (jewel) {
              const jStyle = JEWEL_RARITY_STYLE[jewel.rarity];
              drawDiamond(ctx, nx, ny, Math.max(fw, fh) * 0.31);
              ctx.fillStyle = jStyle.diamondFill;
              ctx.fill();
              ctx.lineWidth = Math.max(1.3 / zoom, 6 * scaleMultiplier);
              ctx.strokeStyle = jStyle.diamondStroke;
              ctx.stroke();
            } else {
              drawDiamond(ctx, nx, ny, Math.max(fw, fh) * 0.42);
              ctx.lineWidth = Math.max(1.0 / zoom, 5 * scaleMultiplier);
              ctx.strokeStyle = activeVisual
                ? 'rgba(110, 231, 183, 0.85)'
                : 'rgba(120, 148, 138, 0.42)';
              ctx.stroke();
            }
          }

          // Colored subtle accent ring for added (purple), removed (orange), Set 1 (coral), Set 2 (emerald).
          if (isDiffAdded) {
            ctx.beginPath();
            ctx.arc(nx, ny, Math.max(fw, fh) * 0.52, 0, Math.PI * 2);
            ctx.lineWidth = Math.max(2.2 / zoom, 10 * scaleMultiplier);
            ctx.strokeStyle = '#c084fc';
            ctx.stroke();
          } else if (isDiffRemoved) {
            ctx.save();
            ctx.setLineDash([Math.max(4 / zoom, 18), Math.max(3 / zoom, 14)]);
            ctx.beginPath();
            ctx.arc(nx, ny, Math.max(fw, fh) * 0.52, 0, Math.PI * 2);
            ctx.lineWidth = Math.max(2.2 / zoom, 10 * scaleMultiplier);
            ctx.strokeStyle = '#fb923c';
            ctx.stroke();
            ctx.restore();
          } else if (activeVisual && membership && membership !== 'main') {
            ctx.beginPath();
            ctx.arc(nx, ny, Math.max(fw, fh) * 0.48, 0, Math.PI * 2);
            ctx.lineWidth = Math.max(1.6 / zoom, 8 * scaleMultiplier);
            ctx.strokeStyle = SET_PALETTE[membership].ring;
            ctx.stroke();
          }

          if (isHighlighted) {
            ctx.beginPath();
            ctx.arc(nx, ny, Math.max(fw, fh) * 0.54, 0, Math.PI * 2);
            ctx.lineWidth = 2.0 / zoom;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
          }
          return;
        }
      }

      // Ultra-clean overview dot fallback when zoomed far out (before icons are legible).
      let fill = '#222733';
      let stroke = 'rgba(116, 128, 152, 0.52)';
      if (isDiffAdded) {
        fill = '#9333ea';
        stroke = '#e9d5ff';
      } else if (isDiffRemoved) {
        fill = '#ea580c';
        stroke = '#fed7aa';
      } else if (activeVisual && membership) {
        fill = SET_PALETTE[membership].nodeFill;
        stroke = SET_PALETTE[membership].nodeStroke;
      } else if (node.kind === 'keystone') {
        fill = '#2a2114';
        stroke = 'rgba(226, 190, 114, 0.85)';
      } else if (node.kind === 'jewel') {
        fill = '#102420';
        stroke = 'rgba(68, 196, 164, 0.85)';
      } else if (node.kind === 'notable') {
        fill = '#1e1c1a';
        stroke = 'rgba(182, 152, 98, 0.68)';
      }

      if (node.kind === 'keystone' || node.kind === 'jewel') {
        drawDiamond(ctx, nx, ny, fallbackR * 1.15);
      } else {
        ctx.beginPath();
        ctx.arc(nx, ny, fallbackR, 0, Math.PI * 2);
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = (isHighlighted ? 2.0 : activeVisual ? 1.2 : 0.6) / zoom;
      ctx.strokeStyle = isHighlighted ? '#ffffff' : stroke;
      ctx.stroke();
    };

    // Draw main tree nodes
    for (const node of tree.nodes) {
      if (!isNodeDisplayed(node)) continue;
      if (node.x < minVisX || node.x > maxVisX || node.y < minVisY || node.y > maxVisY) {
        continue;
      }
      drawOfficialNode(node, node.x, node.y, 1);
    }

    // Draw projected Ascendancy nodes & connections ON TOP of the central (0,0) medallion
    if (medallionAscendancy.nodes.length > 0) {
      for (const [idA, idB] of medallionAscendancy.edges) {
        const a = medallionAscendancy.map.get(idA);
        const b = medallionAscendancy.map.get(idB);
        if (!a || !b) continue;
        const alloc = allAllocatedSet.has(idA) && allAllocatedSet.has(idB);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = alloc ? SET_PALETTE.main.edgeCore : 'rgba(200, 170, 110, 0.34)';
        ctx.lineWidth = alloc ? Math.max(1.7 / zoom, 16) : Math.max(0.9 / zoom, 9);
        ctx.stroke();
      }

      for (const p of medallionAscendancy.nodes) {
        drawOfficialNode(p.node, p.x, p.y, 0.92);
      }
    }

    ctx.restore();
  }, [
    addedDiffSet,
    allAllocatedSet,
    atlases,
    canvasSize.h,
    canvasSize.w,
    classBgAtlas,
    clusterHubs,
    fallbackPortraitReady,
    getChosenAttribute,
    getNodeMembership,
    getSocketedJewel,
    hovered,
    isNodeDisplayed,
    isSetHighlighted,
    jewelHighlightRings,
    medallionAscendancy,
    levelingDiffSet,
    removedDiffSet,
    searchMatches,
    selectedNode,
    tree,
  ]);

  const scheduleRender = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      renderTree();
    });
  }, [renderTree]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tree]);

  const fitBuild = useCallback(() => {
    if (!tree || canvasSize.w <= 0 || canvasSize.h <= 0) return;
    const mainMatched = matchedAllocatedNodes.filter((n) => n.isMainTree);
    const hasReliableMatch =
      mainMatched.length > 0 &&
      (allAllocatedSet.size <= 10 || matchedAllocatedNodes.length >= allAllocatedSet.size * 0.5);

    if (hasReliableMatch) {
      const focusNodes = [...mainMatched];
      focusNodes.push({ ...focusNodes[0], x: tree.centerX, y: tree.centerY });
      const bounds = computeBounds(focusNodes);
      // Include generous padding so the full circular medallion fits cleanly inside the viewport.
      cameraRef.current = computeFitCamera(
        {
          cx: bounds.cx,
          cy: bounds.cy,
          width: bounds.width + tree.centerHoleRadius * 1.4,
          height: bounds.height + tree.centerHoleRadius * 2.1,
        },
        canvasSize.w,
        canvasSize.h,
        0.84,
      );
    } else {
      const targetBounds = showAllAscendancies ? tree.fullBounds : tree.bounds;
      cameraRef.current = computeFitCamera(targetBounds, canvasSize.w, canvasSize.h, 0.92);
    }
    updateZoomReadout();
    scheduleRender();
  }, [
    allAllocatedSet.size,
    canvasSize.h,
    canvasSize.w,
    matchedAllocatedNodes,
    scheduleRender,
    showAllAscendancies,
    tree,
    updateZoomReadout,
  ]);

  const fitAll = useCallback(() => {
    if (!tree || canvasSize.w <= 0 || canvasSize.h <= 0) return;
    const targetBounds = showAllAscendancies ? tree.fullBounds : tree.bounds;
    cameraRef.current = computeFitCamera(targetBounds, canvasSize.w, canvasSize.h, 0.92);
    updateZoomReadout();
    scheduleRender();
  }, [canvasSize.h, canvasSize.w, scheduleRender, showAllAscendancies, tree, updateZoomReadout]);

  useEffect(() => {
    hasFittedRef.current = false;
  }, [build.id, tree]);

  useEffect(() => {
    if (!tree || canvasSize.w <= 0 || canvasSize.h <= 0) return;
    if (!hasFittedRef.current) {
      hasFittedRef.current = true;
      fitBuild();
    } else {
      scheduleRender();
    }
  }, [canvasSize.h, canvasSize.w, fitBuild, scheduleRender, tree]);

  useEffect(() => {
    scheduleRender();
  }, [
    activeSetFilter,
    atlases,
    classBgAtlas,
    fallbackPortraitReady,
    hovered,
    scheduleRender,
    searchMatches,
    selectedNode,
    showAllAscendancies,
  ]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (scrollHintTimerRef.current !== null) window.clearTimeout(scrollHintTimerRef.current);
    };
  }, []);

  const findNodeAtScreen = (screenX: number, screenY: number): PassiveTreeNode | null => {
    if (!tree) return null;
    const cam = cameraRef.current;
    const worldX = (screenX - canvasSize.w / 2) / cam.zoom + cam.x;
    const worldY = (screenY - canvasSize.h / 2) / cam.zoom + cam.y;

    const medR = tree.centerHoleRadius;
    if (
      medallionAscendancy.nodes.length > 0 &&
      Math.hypot(worldX - tree.centerX, worldY - tree.centerY) <= medR * 0.96
    ) {
      let closestAsc: PassiveTreeNode | null = null;
      let bestDistSq = Infinity;
      for (const p of medallionAscendancy.nodes) {
        const dx = worldX - p.x;
        const dy = worldY - p.y;
        const hitR = Math.max(NODE_HIT_WORLD_RADIUS[p.node.kind] * 0.92, 6 / cam.zoom);
        const d2 = dx * dx + dy * dy;
        if (d2 <= hitR * hitR && d2 < bestDistSq) {
          closestAsc = p.node;
          bestDistSq = d2;
        }
      }
      if (closestAsc) return closestAsc;
    }

    let closest: PassiveTreeNode | null = null;
    let closestDistSq = Infinity;
    const padWorld = 6 / cam.zoom;

    for (const node of tree.nodes) {
      if (!isNodeDisplayed(node)) continue;
      const dx = worldX - node.x;
      const dy = worldY - node.y;
      const hitR =
        Math.max(NODE_HIT_WORLD_RADIUS[node.kind], NODE_MIN_SCREEN_PX[node.kind] / cam.zoom) +
        padWorld;
      const distSq = dx * dx + dy * dy;
      if (distSq <= hitR * hitR && distSq < closestDistSq) {
        closest = node;
        closestDistSq = distSq;
      }
    }

    return closest;
  };

  const isPointInMedallion = (screenX: number, screenY: number): boolean => {
    if (!tree) return false;
    const cam = cameraRef.current;
    const worldX = (screenX - canvasSize.w / 2) / cam.zoom + cam.x;
    const worldY = (screenY - canvasSize.h / 2) / cam.zoom + cam.y;
    return Math.hypot(worldX - tree.centerX, worldY - tree.centerY) <= tree.centerHoleRadius;
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      camX: cameraRef.current.x,
      camY: cameraRef.current.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      cameraRef.current = {
        ...cameraRef.current,
        x: dragRef.current.camX - dx / cameraRef.current.zoom,
        y: dragRef.current.camY - dy / cameraRef.current.zoom,
      };
      setHovered(null);
      setHoveredMedallion(null);
      scheduleRender();
      return;
    }

    const hit = findNodeAtScreen(sx, sy);
    if (hit) {
      setHovered({ node: hit, screenX: sx, screenY: sy });
      setHoveredMedallion(null);
    } else if (isPointInMedallion(sx, sy)) {
      setHovered(null);
      setHoveredMedallion({ screenX: sx, screenY: sy });
    } else {
      if (hovered !== null) setHovered(null);
      if (hoveredMedallion !== null) setHoveredMedallion(null);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);

    if (!wasMoved) {
      const rect = e.currentTarget.getBoundingClientRect();
      setSelectedNode(findNodeAtScreen(e.clientX - rect.left, e.clientY - rect.top));
    }
  };

  const handleWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    if (!e.ctrlKey && !e.metaKey) {
      setShowScrollHint(true);
      if (scrollHintTimerRef.current !== null) window.clearTimeout(scrollHintTimerRef.current);
      scrollHintTimerRef.current = window.setTimeout(() => setShowScrollHint(false), 1500);
      return;
    }

    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cam = cameraRef.current;

    const worldBeforeX = (sx - canvasSize.w / 2) / cam.zoom + cam.x;
    const worldBeforeY = (sy - canvasSize.h / 2) / cam.zoom + cam.y;
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    const nextZoom = Math.min(2.5, Math.max(0.015, cam.zoom * factor));

    cameraRef.current = {
      x: worldBeforeX - (sx - canvasSize.w / 2) / nextZoom,
      y: worldBeforeY - (sy - canvasSize.h / 2) / nextZoom,
      zoom: nextZoom,
    };
    updateZoomReadout();
    scheduleRender();
  };

  const adjustZoom = (factor: number) => {
    const cam = cameraRef.current;
    cameraRef.current = {
      ...cam,
      zoom: Math.min(2.5, Math.max(0.015, cam.zoom * factor)),
    };
    updateZoomReadout();
    scheduleRender();
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || searchMatches.size === 0 || !tree) return;
    const ids = Array.from(searchMatches);
    const id = ids[searchCursorRef.current % ids.length];
    searchCursorRef.current += 1;
    const node = tree.nodeMap.get(id);
    if (node) {
      cameraRef.current = {
        x: node.x,
        y: node.y,
        zoom: Math.max(cameraRef.current.zoom, 0.35),
      };
      setSelectedNode(node);
      updateZoomReadout();
      scheduleRender();
    }
  };

  const toggleSetFilter = (target: Exclude<ActiveSetFilter, 'all'>) => {
    setActiveSetFilter((prev) => (prev === target ? 'all' : target));
  };

  const hoveredMembership = hovered ? getNodeMembership(hovered.node.id) : null;
  const selectedMembership = selectedNode ? getNodeMembership(selectedNode.id) : null;

  return (
    <div className="flex h-full flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleSetFilter('main')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition ${
              activeSetFilter === 'main'
                ? 'border-poe-gold/70 bg-poe-gold/15 text-zinc-100'
                : 'border-poe-border bg-[#161922] text-zinc-300 hover:border-zinc-500'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#c9a65a]" />
            <span>Main:</span>
            <strong className="font-semibold text-zinc-100">{mainSet.size}</strong>
            <span className="text-zinc-500">{MAX_MAIN_POINTS}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleSetFilter('set1')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition ${
              activeSetFilter === 'set1'
                ? 'border-[#e0604a]/70 bg-[#e0604a]/15 text-zinc-100'
                : 'border-poe-border bg-[#161922] text-zinc-300 hover:border-zinc-500'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#d6604c]" />
            <span>Set 1:</span>
            <strong className="font-semibold text-zinc-100">{set1Set.size}</strong>
            <span className="text-zinc-500">{MAX_SET_POINTS}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleSetFilter('set2')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition ${
              activeSetFilter === 'set2'
                ? 'border-emerald-400/70 bg-emerald-500/15 text-zinc-100'
                : 'border-poe-border bg-[#161922] text-zinc-300 hover:border-zinc-500'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#34b87e]" />
            <span>Set 2:</span>
            <strong className="font-semibold text-zinc-100">{set2Set.size}</strong>
            <span className="text-zinc-500">{MAX_SET_POINTS}</span>
          </button>

          {addedDiffSet.size > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-purple-400/55 bg-purple-500/20 px-2 py-1 text-xs font-medium text-purple-200">
              <span className="h-2 w-2 rounded-full bg-purple-400" />
              +{addedDiffSet.size} Nuevos
            </span>
          )}

          {removedDiffSet.size > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-orange-400/55 bg-orange-500/20 px-2 py-1 text-xs font-medium text-orange-200">
              <span className="h-2 w-2 rounded-full bg-orange-400" />
              −{removedDiffSet.size} Quitados
            </span>
          )}

          {levelingDiffSet.size > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/55 bg-cyan-500/20 px-2 py-1 text-xs font-medium text-cyan-200">
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              ↗{levelingDiffSet.size} Subir nivel
            </span>
          )}

          {tree && (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                allocatedStats.matched < allocatedStats.total
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              GGG · {allocatedStats.matched}/{allocatedStats.total}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                id={isFullscreen ? 'passive-tree-search-modal' : 'passive-tree-search-inline'}
                name={isFullscreen ? 'passive-tree-search-modal' : 'passive-tree-search-inline'}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  searchCursorRef.current = 0;
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Buscar nodo o stat..."
                disabled={!tree}
                className="w-44 rounded-md border border-poe-border bg-poe-bg py-1 pl-7 pr-2 text-[11px] text-zinc-200 placeholder-zinc-500 focus:border-poe-gold/60 focus:outline-none disabled:opacity-50 sm:w-52"
              />
            </div>
            {searchQuery.trim() && (
              <span className="text-[10px] font-medium text-sky-400">
                {searchMatches.size}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAllAscendancies((prev) => !prev)}
            disabled={!tree}
            className={`rounded-md border px-2 py-1 text-[11px] transition disabled:opacity-40 ${
              showAllAscendancies
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                : 'border-poe-border bg-poe-bg text-zinc-300 hover:border-zinc-500'
            }`}
          >
            Todas las Ascendancies
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={`relative w-full overflow-hidden rounded-lg border border-poe-border bg-[#050608] ${
          isFullscreen ? 'min-h-[420px] flex-1' : 'h-[540px]'
        }`}
      >
        {isLoading && !tree && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-xs text-zinc-300">
            <Loader2 className="h-7 w-7 animate-spin text-poe-gold" />
            <div className="font-medium">
              Descargando árbol y assets oficiales de Path of Exile 2 (GGG)...
            </div>
          </div>
        )}

        {loadError && !tree && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertTriangle className="h-7 w-7 text-red-400" />
            <div className="max-w-md text-xs text-red-300">{loadError}</div>
            <button
              type="button"
              onClick={() => void loadTree(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/40 bg-poe-gold/10 px-3 py-1.5 text-xs font-medium text-poe-goldBright transition hover:bg-poe-gold/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar descarga
            </button>
          </div>
        )}

        {tree && (
          <div className="absolute left-3 top-3 z-10 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => adjustZoom(1.35)}
              title="Acercar (+)"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700/80 bg-[#232732]/90 text-zinc-100 shadow-lg backdrop-blur-sm transition hover:border-poe-gold/60 hover:text-poe-goldBright"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(1 / 1.35)}
              title="Alejar (−)"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700/80 bg-[#232732]/90 text-zinc-100 shadow-lg backdrop-blur-sm transition hover:border-poe-gold/60 hover:text-poe-goldBright"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={fitBuild}
              title="Centrar en la build"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700/80 bg-[#232732]/90 text-zinc-100 shadow-lg backdrop-blur-sm transition hover:border-poe-gold/60 hover:text-poe-goldBright"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExpand ? onExpand : fitAll}
              title={onExpand ? 'Expandir árbol' : 'Ver árbol completo'}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700/80 bg-[#232732]/90 text-zinc-100 shadow-lg backdrop-blur-sm transition hover:border-poe-gold/60 hover:text-poe-goldBright"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <div className="mt-0.5 rounded bg-[#0c0d10]/85 px-1 py-0.5 text-center font-mono text-[9px] text-zinc-400">
              {zoomPct}%
            </div>
          </div>
        )}

        {showScrollHint && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-md border border-zinc-700/80 bg-[#1a1d26]/95 px-3 py-1.5 text-[11px] font-medium text-zinc-200 shadow-lg backdrop-blur-sm">
            Ctrl + Scroll para hacer zoom
          </div>
        )}

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!dragRef.current.active) {
              setHovered(null);
              setHoveredMedallion(null);
            }
          }}
          onWheel={handleWheel}
          className={`block h-full w-full ${
            !tree
              ? 'pointer-events-none opacity-0'
              : isDragging
                ? 'cursor-grabbing'
                : hovered
                  ? 'cursor-pointer'
                  : 'cursor-grab'
          }`}
        />

        {hoveredMedallion && (
          <div
            className="pointer-events-none absolute z-10 w-52 rounded-md border border-poe-gold/60 bg-[#0d0f14]/95 p-2.5 text-[11px] shadow-2xl backdrop-blur-sm"
            style={{
              left: Math.min(
                Math.max(12, hoveredMedallion.screenX + 16),
                Math.max(12, canvasSize.w - 220),
              ),
              top: Math.min(
                Math.max(12, hoveredMedallion.screenY + 16),
                Math.max(12, canvasSize.h - 90),
              ),
            }}
          >
            <div className="text-[10px] uppercase tracking-wider text-poe-gold">
              Ascendancy
            </div>
            <div className="mt-0.5 text-sm font-semibold text-zinc-100">
              {build.ascendancy ?? build.class}
            </div>
            <div className="text-[11px] text-zinc-400">
              {build.name} · Nivel {build.level} {build.class}
            </div>
          </div>
        )}

        {hovered && (() => {
          const hoveredJewel =
            hovered.node.kind === 'jewel' ? getSocketedJewel(hovered.node.id) : undefined;
          const jStyle = hoveredJewel ? JEWEL_RARITY_STYLE[hoveredJewel.rarity] : null;
          return (
            <div
              className={`pointer-events-none absolute z-10 w-[310px] overflow-hidden rounded-md border bg-[#0d0f14]/95 shadow-2xl backdrop-blur-sm ${
                jStyle ? jStyle.borderClass : 'border-zinc-600/80'
              }`}
              style={{
                left: Math.min(
                  Math.max(12, hovered.screenX - 155),
                  Math.max(12, canvasSize.w - 322),
                ),
                top:
                  hovered.screenY > 210
                    ? Math.max(12, hovered.screenY - (hoveredJewel?.flavourText ? 195 : 155))
                    : Math.min(Math.max(12, canvasSize.h - 190), hovered.screenY + 20),
              }}
            >
              <div
                className={`flex items-center justify-between gap-2 border-b border-zinc-700/70 bg-gradient-to-r px-3 py-2 ${
                  jStyle ? jStyle.headerBg : 'from-[#181b22] via-[#262b36] to-[#181b22]'
                }`}
              >
                <span className="h-1.5 w-1.5 rotate-45 border border-current opacity-60" />
                <span
                  className={`truncate text-center text-sm font-semibold tracking-wide ${
                    jStyle ? jStyle.titleClass : 'text-zinc-100'
                  }`}
                >
                  {hoveredJewel ? hoveredJewel.name : hovered.node.name}
                </span>
                <span className="h-1.5 w-1.5 rotate-45 border border-current opacity-60" />
              </div>

              <div className="px-3.5 py-2.5 text-center">
                {hoveredJewel ? (
                  <>
                    {hoveredJewel.radius && (
                      <div className="mb-1.5 text-[11px] text-zinc-400">
                        Radius:{' '}
                        <span className="font-semibold text-zinc-100">
                          {hoveredJewel.radius}
                        </span>
                      </div>
                    )}
                    {hoveredJewel.stats.length > 0 && (
                      <ul className="space-y-1 text-xs leading-snug text-[#8d9eff]">
                        {hoveredJewel.stats.map((stat, idx) => (
                          <li key={idx}>{stat}</li>
                        ))}
                      </ul>
                    )}
                    {hoveredJewel.flavourText && (
                      <p className="mt-2.5 border-t border-zinc-800/80 pt-2 text-[11px] italic leading-snug text-[#b87338]">
                        {hoveredJewel.flavourText}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {hovered.node.ascendancyName && (
                      <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-sky-300">
                        {hovered.node.ascendancyName}
                      </div>
                    )}

                    {(() => {
                      const chosenAttr = hovered.node.isGenericAttribute
                        ? getChosenAttribute(hovered.node.id)
                        : undefined;
                      const displayStats = getDisplayStats(hovered.node, chosenAttr);
                      return (
                        <>
                          {displayStats.length > 0 ? (
                            <ul className="space-y-1 text-xs leading-snug text-[#8d9eff]">
                              {displayStats.slice(0, 6).map((stat, idx) => (
                                <li key={idx} className={stat.colorClass}>
                                  {stat.text}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <div className="text-[11px] text-zinc-500">
                              Sin modificadores adicionales
                            </div>
                          )}
                          {hovered.node.isGenericAttribute &&
                            !chosenAttr &&
                            hoveredMembership && (
                              <div className="mt-1 text-[10px] text-amber-300/80">
                                Clic para especificar STR / DEX / INT
                              </div>
                            )}
                        </>
                      );
                    })()}
                  </>
                )}

                <div className="mt-2.5 flex items-center justify-between border-t border-zinc-800/90 pt-1.5 text-[10px] text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${KIND_BADGE_CLASSES[hovered.node.kind]}`}
                    >
                      {KIND_LABELS[hovered.node.kind]}
                    </span>
                    <span className="font-mono">#{hovered.node.id}</span>
                  </span>
                  {addedDiffSet.has(hovered.node.id) ? (
                    <span className="rounded border border-purple-400/60 bg-purple-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-purple-200">
                      + Añadir
                    </span>
                  ) : levelingDiffSet.has(hovered.node.id) ? (
                    <span className="rounded border border-cyan-400/60 bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200">
                      ↗ Subir nivel
                    </span>
                  ) : removedDiffSet.has(hovered.node.id) ? (
                    <span className="rounded border border-orange-400/60 bg-orange-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-orange-200">
                      − Quitar
                    </span>
                  ) : hoveredMembership ? (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${SET_PALETTE[hoveredMembership].badgeClass}`}
                    >
                      {SET_PALETTE[hoveredMembership].label}
                    </span>
                  ) : (
                    <span>No asignado</span>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {tree && (
          <div className="pointer-events-none absolute bottom-2.5 left-3 flex flex-wrap items-center gap-3 rounded-md border border-poe-border/70 bg-[#0b0d12]/85 px-2.5 py-1 text-[10px] text-zinc-400 backdrop-blur-sm">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#c9a65a]" />
              Main
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#d6604c]" />
              Set 1
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#34b87e]" />
              Set 2
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rotate-45 bg-[#c9a65a]" />
              Keystone
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rotate-45 bg-emerald-400" />
              Joya
            </span>
            {(addedDiffSet.size > 0 || removedDiffSet.size > 0 || levelingDiffSet.size > 0) && (
              <>
                <span className="inline-flex items-center gap-1.5 text-purple-300">
                  <span className="h-2 w-2 rounded-full bg-purple-400" />
                  Añadir
                </span>
                <span className="inline-flex items-center gap-1.5 text-orange-300">
                  <span className="h-2 w-2 rounded-full bg-orange-400" />
                  Quitar
                </span>
                <span className="inline-flex items-center gap-1.5 text-cyan-300">
                  <span className="h-2 w-2 rounded-full bg-cyan-400" />
                  Subir nivel
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {selectedNode && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-poe-border bg-poe-bg px-3.5 py-2.5 text-xs">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-zinc-100">{selectedNode.name}</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${KIND_BADGE_CLASSES[selectedNode.kind]}`}
              >
                {KIND_LABELS[selectedNode.kind]}
              </span>
              {selectedMembership && (
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${SET_PALETTE[selectedMembership].badgeClass}`}
                >
                  {SET_PALETTE[selectedMembership].label}
                </span>
              )}
              {selectedNode.ascendancyName && (
                <span className="text-[10px] text-sky-300">
                  {selectedNode.ascendancyName}
                </span>
              )}
              <span className="font-mono text-[10px] text-zinc-500">ID {selectedNode.id}</span>
            </div>
            {(() => {
              const chosenAttr = selectedNode.isGenericAttribute
                ? getChosenAttribute(selectedNode.id)
                : undefined;
              const displayStats = getDisplayStats(selectedNode, chosenAttr);
              return (
                <>
                  {displayStats.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-[#8d9eff]">
                      {displayStats.map((line, idx) => (
                        <span key={idx} className={line.colorClass}>
                          • {line.text}
                        </span>
                      ))}
                    </div>
                  )}
                  {selectedNode.isGenericAttribute && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-zinc-400">Atributo elegido:</span>
                      {(['str', 'dex', 'int'] as const).map((attr) => {
                        const meta = ATTRIBUTE_META[attr];
                        const isSelected = chosenAttr === attr;
                        return (
                          <button
                            key={attr}
                            type="button"
                            onClick={() =>
                              setAttrOverrides((prev) => ({
                                ...prev,
                                [selectedNode.id]: attr,
                              }))
                            }
                            className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition ${
                              isSelected
                                ? meta.btnActive
                                : 'border-poe-border bg-poe-panel text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                            }`}
                          >
                            {meta.short} · {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          <button
            type="button"
            onClick={() => setSelectedNode(null)}
            className="rounded p-1 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
            title="Cerrar detalle"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {tree && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-400">
          <span>
            Keystones: <strong className="text-poe-goldBright">{allocatedStats.keystones}</strong>
          </span>
          <span>
            Notables: <strong className="text-amber-300">{allocatedStats.notables}</strong>
          </span>
          <span>
            Joyas: <strong className="text-emerald-300">{allocatedStats.jewels}</strong>
          </span>
          <span className="ml-auto text-zinc-500">
            Botones +/− o Ctrl+Scroll para zoom · Arrastra para mover
          </span>
        </div>
      )}
    </div>
  );
}

interface PassiveTreeModalProps {
  build: CharacterBuild;
  isOpen: boolean;
  onClose: () => void;
  addedNodeIds?: number[];
  removedNodeIds?: number[];
  levelingNodeIds?: number[];
}

export function PassiveTreeModal({
  build,
  isOpen,
  onClose,
  addedNodeIds,
  removedNodeIds,
  levelingNodeIds,
}: PassiveTreeModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[92vh] w-full max-w-[96vw] flex-col rounded-xl border border-poe-border bg-poe-panel p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
              Árbol de Pasivas — {build.name}
            </h2>
            <p className="text-xs text-zinc-400">
              Nivel {build.level} {build.ascendancy ?? build.class} ·{' '}
              {build.passiveTree.allocatedNodeIds.length} Main
              {build.passiveTree.weaponSet1NodeIds?.length
                ? ` · ${build.passiveTree.weaponSet1NodeIds.length} Set 1`
                : ''}
              {build.passiveTree.weaponSet2NodeIds?.length
                ? ` · ${build.passiveTree.weaponSet2NodeIds.length} Set 2`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-poe-border bg-poe-bg p-1.5 text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-100"
            title="Cerrar (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1">
          <PassiveTreePreview
            build={build}
            heightMode="fullscreen"
            addedNodeIds={addedNodeIds}
            removedNodeIds={removedNodeIds}
            levelingNodeIds={levelingNodeIds}
          />
        </div>
      </div>
    </div>
  );
}
