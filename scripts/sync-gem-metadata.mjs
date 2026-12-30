import fs from 'fs';
import path from 'path';

const BASE_URL =
  'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Data';
const GEMS_LUA_URL = `${BASE_URL}/Gems.lua`;
const SKILL_FILES = [
  'Skills/act_str.lua',
  'Skills/act_dex.lua',
  'Skills/act_int.lua',
  'Skills/other.lua',
  'Skills/minion.lua',
  'Skills/sup_str.lua',
  'Skills/sup_dex.lua',
  'Skills/sup_int.lua',
];

const METADATA_OUTPUT_PATH = path.resolve(process.cwd(), 'data', 'poe2-gem-metadata.json');
const CATALOG_OUTPUT_PATH = path.resolve(process.cwd(), 'data', 'poe2-gem-catalog.json');

function normalizeKey(str) {
  return str.trim().replace(/\s+/g, ' ').toLowerCase();
}

function extractSkillTypes(block, fieldName) {
  // Handles both map form: skillTypes = { [SkillType.Hit] = true, ... }
  // and list form: requireSkillTypes = { SkillType.Hit, ... }
  const re = new RegExp(`\\b${fieldName}\\s*=\\s*\\{([^}]*)\\}`);
  const m = block.match(re);
  if (!m) return undefined;
  const types = [];
  for (const tm of m[1].matchAll(/SkillType\.([A-Za-z0-9_]+)/g)) {
    const val = tm[1];
    if (!types.includes(val)) types.push(val);
  }
  return types.length > 0 ? types : undefined;
}

function parseSkillFile(lua) {
  const effects = new Map();
  // Match each skills["..."] = { ... \n}
  const entryRe = /^skills\["([^"]+)"\]\s*=\s*\{([\s\S]*?)^\}/gm;
  for (const m of lua.matchAll(entryRe)) {
    const effectId = m[1];
    const body = m[2];

    const nameMatch = body.match(/^\tname\s*=\s*"([^"]+)"/m);
    const descMatch = body.match(/^\tdescription\s*=\s*"([^"]*)"/m);
    const colorMatch = body.match(/^\tcolor\s*=\s*(\d+)/m);
    const isSupport = /^\tsupport\s*=\s*true/m.test(body);
    const fromItem = /^\tfromItem\s*=\s*true/m.test(body);

    const skillTypes = extractSkillTypes(body, 'skillTypes');
    const requireSkillTypes = extractSkillTypes(body, 'requireSkillTypes');
    const excludeSkillTypes = extractSkillTypes(body, 'excludeSkillTypes');

    // Parse levels block for spiritReservationFlat and levelRequirement
    let spiritCost;
    let lv20Req;
    let minLvReq;
    const levelsMatch = body.match(/^\tlevels\s*=\s*\{([\s\S]*?)^\t\},/m);
    if (levelsMatch) {
      const lvlBlock = levelsMatch[1];
      // Extract flat spirit reservation (pick first non-zero, or latest level if varying)
      for (const sm of lvlBlock.matchAll(/spiritReservationFlat\s*=\s*(\d+)/g)) {
        const val = Number(sm[1]);
        if (Number.isFinite(val) && val > 0) {
          spiritCost = val;
        }
      }
      const lvlReqs = [];
      for (const lm of lvlBlock.matchAll(/\[(\d+)\]\s*=\s*\{[^}]*levelRequirement\s*=\s*(\d+)/g)) {
        lvlReqs.push({ lvl: Number(lm[1]), req: Number(lm[2]) });
      }
      if (lvlReqs.length > 0) {
        minLvReq = lvlReqs[0].req;
        const lv20 = lvlReqs.find((x) => x.lvl === 20) ?? lvlReqs[lvlReqs.length - 1];
        if (lv20 && lv20.req > 0) lv20Req = lv20.req;
      }
    }

    const colorNum = colorMatch ? Number(colorMatch[1]) : 4;
    const color =
      colorNum === 1 ? 'str' : colorNum === 2 ? 'dex' : colorNum === 3 ? 'int' : 'white';

    // Trim description to first sentence / <= 150 chars so JSON stays compact
    let description;
    if (descMatch?.[1]) {
      const cleaned = descMatch[1].replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim();
      description = cleaned.length > 150 ? `${cleaned.slice(0, 147)}...` : cleaned;
    }

    effects.set(effectId, {
      name: nameMatch?.[1]?.trim(),
      color,
      isSupport,
      fromItem,
      spiritCost,
      skillTypes,
      requireSkillTypes,
      excludeSkillTypes,
      lv20Req,
      minLvReq,
      description,
    });
  }
  return effects;
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Poe2Learner-Sync/1.1' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  return res.text();
}

async function run() {
  console.log('Downloading Gems.lua and Skills/*.lua from PathOfBuilding-PoE2...');
  const [gemsLua, ...skillLuas] = await Promise.all([
    fetchText(GEMS_LUA_URL),
    ...SKILL_FILES.map((f) => fetchText(`${BASE_URL}/${f}`)),
  ]);

  const effectMap = new Map();
  for (let i = 0; i < SKILL_FILES.length; i += 1) {
    const parsed = parseSkillFile(skillLuas[i]);
    for (const [k, v] of parsed.entries()) {
      effectMap.set(k, v);
    }
  }
  console.log(`Parsed ${effectMap.size} granted effects from ${SKILL_FILES.length} skill files.`);

  const skills = {};
  const supports = {};
  const catalog = {};

  const entryRe = /\["(Metadata\/Items\/Gems?\/[^"]+)"\]\s*=\s*\{([\s\S]*?)\n\t\},/g;
  let count = 0;

  for (const m of gemsLua.matchAll(entryRe)) {
    const keyId = m[1];
    const body = m[2];

    const nameMatch = body.match(/\bname\s*=\s*"([^"]+)"/);
    const gameIdMatch = body.match(/\bgameId\s*=\s*"([^"]+)"/);
    const grantedIdMatch = body.match(/\bgrantedEffectId\s*=\s*"([^"]+)"/);
    const tagStringMatch = body.match(/\btagString\s*=\s*"([^"]+)"/);
    const reqStrMatch = body.match(/\breqStr\s*=\s*(\d+)/);
    const reqDexMatch = body.match(/\breqDex\s*=\s*(\d+)/);
    const reqIntMatch = body.match(/\breqInt\s*=\s*(\d+)/);
    const maxLevelMatch = body.match(/\bnaturalMaxLevel\s*=\s*(\d+)/);
    const isSupportFlag =
      /SupportGem/i.test(keyId) ||
      /\btags\s*=\s*\{[\s\S]*?\bsupport\s*=\s*true/.test(body);
    const hasMetaTag = /\btags\s*=\s*\{[\s\S]*?\bmeta\s*=\s*true/.test(body);
    const hasPersistentTag = /\btags\s*=\s*\{[\s\S]*?\bpersistent\s*=\s*true/.test(body);

    const name = nameMatch?.[1]?.trim();
    const gameId = (gameIdMatch?.[1] ?? keyId).trim();
    if (!name || !gameId || !/^Metadata\/Items\/Gems?\//.test(gameId)) continue;

    const grantedId = grantedIdMatch?.[1]?.trim();
    const eff = grantedId ? effectMap.get(grantedId) : undefined;
    const isSupport = isSupportFlag || Boolean(eff?.isSupport);

    const target = isSupport ? supports : skills;
    const norm = normalizeKey(name);
    if (!target[norm]) {
      target[norm] = gameId;
      count += 1;
    }

    const baseMatch = body.match(/\bbaseTypeName\s*=\s*"([^"]+)"/);
    if (baseMatch?.[1]) {
      const baseNorm = normalizeKey(baseMatch[1]);
      if (baseNorm && !target[baseNorm]) {
        target[baseNorm] = gameId;
      }
    }

    // Build rich structured catalog entry (prefer full/richest data if duplicate family key)
    const isMeta =
      !isSupport &&
      (hasMetaTag || Boolean(eff?.skillTypes?.includes('Meta')));
    const isSpirit =
      !isSupport &&
      (hasPersistentTag ||
        Boolean(eff?.spiritCost && eff.spiritCost > 0) ||
        Boolean(eff?.skillTypes?.includes('HasReservation')));
    const isBasicOrInnate =
      /SkillGemPlayerDefault|SkillGemParry$|SkillGemShieldBlock$/i.test(gameId);

    const kind = isSupport ? 'support' : isMeta ? 'meta' : isSpirit ? 'spirit' : 'skill';
    const reqStr = reqStrMatch ? Number(reqStrMatch[1]) : 0;
    const reqDex = reqDexMatch ? Number(reqDexMatch[1]) : 0;
    const reqInt = reqIntMatch ? Number(reqIntMatch[1]) : 0;
    const color =
      eff?.color ??
      (reqInt >= reqStr && reqInt >= reqDex && reqInt > 0
        ? 'int'
        : reqDex >= reqStr && reqDex > 0
          ? 'dex'
          : reqStr > 0
            ? 'str'
            : 'white');

    const entry = {
      name,
      kind,
      color,
      ...(eff?.spiritCost && eff.spiritCost > 0 ? { spiritCost: eff.spiritCost } : {}),
      ...(eff?.fromItem ? { fromItem: true } : {}),
      ...(isBasicOrInnate ? { isBasicOrInnate: true } : {}),
      ...(reqStr > 0 ? { reqStr } : {}),
      ...(reqDex > 0 ? { reqDex } : {}),
      ...(reqInt > 0 ? { reqInt } : {}),
      ...(maxLevelMatch && Number(maxLevelMatch[1]) > 0
        ? { maxLevel: Number(maxLevelMatch[1]) }
        : {}),
      ...(tagStringMatch?.[1] ? { tagString: tagStringMatch[1].trim() } : {}),
      ...(eff?.skillTypes ? { skillTypes: eff.skillTypes } : {}),
      ...(eff?.requireSkillTypes ? { requireSkillTypes: eff.requireSkillTypes } : {}),
      ...(eff?.excludeSkillTypes ? { excludeSkillTypes: eff.excludeSkillTypes } : {}),
      ...(eff?.lv20Req ? { lv20Req: eff.lv20Req } : {}),
      ...(eff?.description ? { description: eff.description } : {}),
    };

    if (!catalog[norm]) {
      catalog[norm] = entry;
    } else if (!catalog[norm].spiritCost && entry.spiritCost) {
      catalog[norm] = entry;
    }
  }

  // Also include item-only skills that appear in Skills/*.lua but not Gems.lua
  for (const [, eff] of effectMap.entries()) {
    if (!eff.name) continue;
    const norm = normalizeKey(eff.name);
    if (catalog[norm]) continue;
    if (!eff.spiritCost && !eff.fromItem) continue;
    const isMeta = Boolean(eff.skillTypes?.includes('Meta'));
    const isSpirit = Boolean(eff.spiritCost && eff.spiritCost > 0);
    catalog[norm] = {
      name: eff.name,
      kind: eff.isSupport ? 'support' : isMeta ? 'meta' : isSpirit ? 'spirit' : 'skill',
      color: eff.color,
      ...(eff.spiritCost ? { spiritCost: eff.spiritCost } : {}),
      ...(eff.fromItem ? { fromItem: true } : {}),
      ...(eff.skillTypes ? { skillTypes: eff.skillTypes } : {}),
      ...(eff.lv20Req ? { lv20Req: eff.lv20Req } : {}),
      ...(eff.description ? { description: eff.description } : {}),
    };
  }

  const sortObj = (obj) =>
    Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));

  const metaOut = {
    skills: sortObj(skills),
    supports: sortObj(supports),
  };
  const catalogOut = sortObj(catalog);

  fs.writeFileSync(METADATA_OUTPUT_PATH, JSON.stringify(metaOut, null, 2) + '\n', 'utf8');
  fs.writeFileSync(CATALOG_OUTPUT_PATH, JSON.stringify(catalogOut) + '\n', 'utf8');

  const sizeKb = (fs.statSync(CATALOG_OUTPUT_PATH).size / 1024).toFixed(1);
  const spiritCount = Object.values(catalogOut).filter((e) => e.spiritCost > 0).length;
  const metaCount = Object.values(catalogOut).filter((e) => e.kind === 'meta').length;
  const fromItemCount = Object.values(catalogOut).filter((e) => e.fromItem).length;
  console.log(
    `Saved ${METADATA_OUTPUT_PATH}: ${Object.keys(metaOut.skills).length} skills, ${Object.keys(metaOut.supports).length} supports (${count} unique entries).`
  );
  console.log(
    `Saved ${CATALOG_OUTPUT_PATH} (${sizeKb} KB): ${Object.keys(catalogOut).length} total entries (${spiritCount} with Spirit cost, ${metaCount} meta-gems, ${fromItemCount} fromItem).`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
