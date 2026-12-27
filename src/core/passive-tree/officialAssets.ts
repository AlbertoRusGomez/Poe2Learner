export const GGG_ASSETS_BASE =
  'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/assets';

export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteAtlas {
  image: HTMLImageElement;
  frames: Record<string, SpriteRect>;
  scale: number;
}

export interface CoreTreeAtlases {
  frames: SpriteAtlas;
  skillsActive: SpriteAtlas;
  skillsDisabled: SpriteAtlas;
  masteryInactive?: SpriteAtlas | null;
}

interface RawAtlasJson {
  frames?: Record<string, { frame?: SpriteRect } | SpriteRect>;
  meta?: { image?: string; scale?: string | number };
}

let cachedCoreAtlases: CoreTreeAtlases | null = null;
let inflightCorePromise: Promise<CoreTreeAtlases> | null = null;
const classBgCache = new Map<string, SpriteAtlas | 'failed'>();
const classBgInflight = new Map<string, Promise<SpriteAtlas | null>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load atlas image: ${url}`));
    img.src = url;
  });
}

async function fetchAtlas(jsonFile: string): Promise<SpriteAtlas> {
  const res = await fetch(`${GGG_ASSETS_BASE}/${jsonFile}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading ${jsonFile}`);
  }
  const raw = (await res.json()) as RawAtlasJson;
  const imageFile = raw.meta?.image ?? jsonFile.replace(/\.json$/i, '.webp');
  const scaleRaw = Number(raw.meta?.scale ?? 1);
  const scale = Number.isFinite(scaleRaw) && scaleRaw > 0 ? scaleRaw : 1;

  const frames: Record<string, SpriteRect> = {};
  if (raw.frames && typeof raw.frames === 'object') {
    for (const [key, entry] of Object.entries(raw.frames)) {
      if (!entry || typeof entry !== 'object') continue;
      const rect = 'frame' in entry && entry.frame ? entry.frame : (entry as SpriteRect);
      if (
        typeof rect.x === 'number' &&
        typeof rect.y === 'number' &&
        typeof rect.w === 'number' &&
        typeof rect.h === 'number'
      ) {
        frames[key] = rect;
      }
    }
  }

  const image = await loadImage(`${GGG_ASSETS_BASE}/${imageFile}`);
  return { image, frames, scale };
}

export function getCachedCoreAtlases(): CoreTreeAtlases | null {
  return cachedCoreAtlases;
}

export async function loadCoreTreeAtlases(): Promise<CoreTreeAtlases> {
  if (cachedCoreAtlases) return cachedCoreAtlases;
  if (inflightCorePromise) return inflightCorePromise;

  inflightCorePromise = Promise.all([
    fetchAtlas('frame.json'),
    fetchAtlas('skills.json'),
    fetchAtlas('skills-disabled.json'),
    fetchAtlas('mastery-inactive.json').catch(() =>
      fetchAtlas('mastery.json').catch(() => null)
    ),
  ])
    .then(([frames, skillsActive, skillsDisabled, masteryInactive]) => {
      cachedCoreAtlases = { frames, skillsActive, skillsDisabled, masteryInactive };
      return cachedCoreAtlases;
    })
    .finally(() => {
      inflightCorePromise = null;
    });

  return inflightCorePromise;
}

/**
 * Loads GGG's official 1500x1500 circular background spritesheet for a PoE2 class
 * (e.g. `background-sorceress.json/.webp`). Returns `Class0` for base class or
 * `Class1`..`Class3` matching the ascendancy ID suffix (`Sorceress1` -> `Class1`).
 */
export async function loadClassBackgroundAtlas(
  baseClassName: string,
): Promise<SpriteAtlas | null> {
  const slug = baseClassName.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!slug) return null;

  const existing = classBgCache.get(slug);
  if (existing === 'failed') return null;
  if (existing) return existing;

  const pending = classBgInflight.get(slug);
  if (pending) return pending;

  const promise = fetchAtlas(`background-${slug}.json`)
    .then((atlas) => {
      classBgCache.set(slug, atlas);
      return atlas;
    })
    .catch(() => {
      classBgCache.set(slug, 'failed');
      return null;
    })
    .finally(() => {
      classBgInflight.delete(slug);
    });

  classBgInflight.set(slug, promise);
  return promise;
}

/**
 * Resolves the exact frame key inside `background-<class>.json` (e.g. `classSorceress:Class1`).
 */
export function resolveClassBackgroundRect(
  atlas: SpriteAtlas,
  ascendancyId?: string,
): SpriteRect | null {
  const keys = Object.keys(atlas.frames);
  if (keys.length === 0) return null;

  let classIndex = '0';
  if (ascendancyId) {
    const match = ascendancyId.match(/(\d+)/);
    if (match) classIndex = match[1];
  }

  const exact = keys.find((k) => k.endsWith(`:Class${classIndex}`));
  if (exact) return atlas.frames[exact];
  const base = keys.find((k) => k.endsWith(':Class0'));
  return base ? atlas.frames[base] : atlas.frames[keys[0]];
}

/**
 * Looks up a passive icon rect inside GGG's `skills.json` or `skills-disabled.json`.
 */
export function resolveSkillIconRect(
  atlas: SpriteAtlas,
  iconPath: string | undefined,
  active: boolean,
  isNotableLike: boolean,
): SpriteRect | null {
  if (!iconPath) return null;
  const state = active ? 'Active' : 'Inactive';
  const primaryPrefix = isNotableLike ? `notable${state}` : `normal${state}`;
  const secondaryPrefix = isNotableLike ? `normal${state}` : `notable${state}`;

  return (
    atlas.frames[`${primaryPrefix}:${iconPath}`] ??
    atlas.frames[`${secondaryPrefix}:${iconPath}`] ??
    atlas.frames[`mastery${state}:${iconPath}`] ??
    atlas.frames[`mastery:${iconPath}`] ??
    atlas.frames[iconPath] ??
    null
  );
}

const emblemLookupCache = new WeakMap<
  CoreTreeAtlases,
  Map<string, { atlas: SpriteAtlas; rect: SpriteRect } | null>
>();

/**
 * Looks up a painted cluster emblem (GGG `isMastery` hub icon) across available atlases.
 * Memoized per `CoreTreeAtlases` instance for 60fps panning.
 */
export function resolveMasteryEmblemRect(
  atlases: CoreTreeAtlases,
  iconPath: string | undefined,
): { atlas: SpriteAtlas; rect: SpriteRect } | null {
  if (!iconPath) return null;
  const cleanName = iconPath.trim();

  let cache = emblemLookupCache.get(atlases);
  if (!cache) {
    cache = new Map();
    emblemLookupCache.set(atlases, cache);
  }
  if (cache.has(cleanName)) {
    return cache.get(cleanName) ?? null;
  }

  const candidates: SpriteAtlas[] = [
    ...(atlases.masteryInactive ? [atlases.masteryInactive] : []),
    atlases.skillsDisabled,
    atlases.skillsActive,
  ];

  for (const atlas of candidates) {
    const exact =
      atlas.frames[`masteryInactive:${cleanName}`] ??
      atlas.frames[`masteryActive:${cleanName}`] ??
      atlas.frames[`mastery:${cleanName}`] ??
      atlas.frames[`notableInactive:${cleanName}`] ??
      atlas.frames[`notableActive:${cleanName}`] ??
      atlas.frames[`normalInactive:${cleanName}`] ??
      atlas.frames[cleanName];
    if (exact) {
      const hit = { atlas, rect: exact };
      cache.set(cleanName, hit);
      return hit;
    }
  }

  // Suffix fallback when atlas keys prepend a different category namespace
  const filePart = cleanName.split('/').pop() ?? cleanName;
  for (const atlas of candidates) {
    const foundKey = Object.keys(atlas.frames).find(
      (k) => k.endsWith(`:${cleanName}`) || k.endsWith(`/${filePart}`)
    );
    if (foundKey) {
      const hit = { atlas, rect: atlas.frames[foundKey] };
      cache.set(cleanName, hit);
      return hit;
    }
  }

  cache.set(cleanName, null);
  return null;
}
