import fs from 'fs';
import path from 'path';

const BASE_URL =
  'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Data';
const MOD_RUNES_URL = `${BASE_URL}/ModRunes.lua`;
const UNIQUE_FILES = [
  'amulet',
  'axe',
  'belt',
  'body',
  'boots',
  'bow',
  'buckler',
  'claw',
  'crestshield',
  'crossbow',
  'dagger',
  'flail',
  'flask',
  'focus',
  'gloves',
  'helmet',
  'jewel',
  'mace',
  'quarterstaff',
  'quiver',
  'ring',
  'sceptre',
  'spear',
  'staff',
  'sword',
  'talisman',
  'targe',
  'towershield',
  'wand',
];

const UNIQUES_OUT = path.resolve(process.cwd(), 'data', 'poe2-uniques-catalog.json');
const RUNES_OUT = path.resolve(process.cwd(), 'data', 'poe2-runes-catalog.json');

function normalizeKey(str) {
  return str.trim().replace(/\s+/g, ' ').toLowerCase();
}

function stripPobModTags(line) {
  return line
    .replace(/\{[^}]*\}/g, '')
    .replace(/<<[^>]+>>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseUniqueFile(lua, category) {
  const entries = {};
  const blockRe = /\[\[\s*\n([\s\S]*?)\n\]\]/g;
  for (const m of lua.matchAll(blockRe)) {
    const rawLines = m[1]
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length < 2) continue;

    const name = stripPobModTags(rawLines[0]);
    const baseType = stripPobModTags(rawLines[1]);
    if (!name || !baseType || name.startsWith('--')) continue;

    const implicits = [];
    const mods = [];
    const grantedSkills = [];
    let implicitsRemaining = 0;
    let inImplicits = false;
    let sawImplicitsHeader = false;
    let league;

    for (let i = 2; i < rawLines.length; i += 1) {
      const line = rawLines[i];
      if (/^League:\s*/i.test(line)) {
        league = line.replace(/^League:\s*/i, '').trim();
        continue;
      }
      if (/^(?:Variant|Selected Variant|Has Alt Variant|Source|Note|Limited to|Radius|Requires|Sockets|LevelReq|Quality):/i.test(line)) {
        continue;
      }
      if (/^Implicits:\s*(\d+)/i.test(line)) {
        const im = line.match(/(\d+)/);
        implicitsRemaining = im ? Number(im[1]) : 0;
        inImplicits = implicitsRemaining > 0;
        sawImplicitsHeader = true;
        continue;
      }

      const cleaned = stripPobModTags(line);
      if (!cleaned) continue;

      const grantMatch = cleaned.match(/^Grants\s+Skill:\s*(?:Level\s+(?:\(\d+-\d+\)|\d+)\s+)?(.+)$/i);
      if (grantMatch?.[1]) {
        const g = grantMatch[1].trim();
        if (g && !grantedSkills.some((s) => s.toLowerCase() === g.toLowerCase())) {
          grantedSkills.push(g);
        }
      }

      // Skip variant-only duplicate markers cleanly by deduplicating identical cleaned strings
      if (inImplicits && implicitsRemaining > 0) {
        if (!implicits.includes(cleaned)) implicits.push(cleaned);
        implicitsRemaining -= 1;
        if (implicitsRemaining <= 0) inImplicits = false;
      } else if (sawImplicitsHeader || !cleaned.includes(':')) {
        if (!mods.includes(cleaned) && mods.length < 10) {
          mods.push(cleaned);
        }
      }
    }

    const norm = normalizeKey(name);
    if (!entries[norm]) {
      entries[norm] = {
        name,
        baseType,
        category,
        ...(league ? { league } : {}),
        ...(implicits.length > 0 ? { implicits } : {}),
        ...(mods.length > 0 ? { mods } : {}),
        ...(grantedSkills.length > 0 ? { grantedSkills } : {}),
      };
    }
  }
  return entries;
}

function parseModRunes(lua) {
  const runes = {};
  // Match each top-level entry: \t["Name"] = { ... \n\t},
  const entryRe = /^\t\["([^"]+)"\]\s*=\s*\{([\s\S]*?)^\t\},/gm;
  for (const m of lua.matchAll(entryRe)) {
    const name = m[1].trim();
    const body = m[2];
    const effects = {};
    let kind = 'rune';
    let limit;
    let levelReq;

    // Match each slot sub-table: \t\t["slot"] = { ... \n\t\t},
    const slotRe = /^\t\t\["([^"]+)"\]\s*=\s*\{([\s\S]*?)^\t\t\},/gm;
    for (const sm of body.matchAll(slotRe)) {
      const slot = sm[1].trim().toLowerCase();
      const sBody = sm[2];
      if (/type\s*=\s*"SoulCore"/i.test(sBody)) kind = 'soul_core';
      const limMatch = sBody.match(/\blimit\s*=\s*(\d+)/);
      if (limMatch) limit = Number(limMatch[1]);
      const lvMatch = sBody.match(/\blevelReq\s*=\s*(\d+)/);
      if (lvMatch) levelReq = Number(lvMatch[1]);

      const lines = [];
      for (const lm of sBody.matchAll(/^\t\t\t\t"([^"]+)",/gm)) {
        const cleaned = stripPobModTags(lm[1]);
        if (cleaned && !lines.includes(cleaned)) lines.push(cleaned);
      }
      if (lines.length > 0) {
        effects[slot] = lines.join(' / ');
      }
    }

    if (Object.keys(effects).length === 0) continue;
    runes[normalizeKey(name)] = {
      name,
      kind,
      effects,
      ...(limit ? { limit } : {}),
      ...(levelReq ? { levelReq } : {}),
    };
  }
  return runes;
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Poe2Learner-Sync/1.1' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function run() {
  console.log(`Downloading ${UNIQUE_FILES.length} unique files + ModRunes.lua from PathOfBuilding-PoE2...`);
  const [modRunesLua, ...uniqueLuas] = await Promise.all([
    fetchText(MOD_RUNES_URL),
    ...UNIQUE_FILES.map((f) => fetchText(`${BASE_URL}/Uniques/${f}.lua`)),
  ]);

  const sortObj = (obj) =>
    Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));

  const uniques = {};
  for (let i = 0; i < UNIQUE_FILES.length; i += 1) {
    Object.assign(uniques, parseUniqueFile(uniqueLuas[i], UNIQUE_FILES[i]));
  }
  const runes = parseModRunes(modRunesLua);

  const sortedUniques = sortObj(uniques);
  const sortedRunes = sortObj(runes);

  fs.writeFileSync(UNIQUES_OUT, JSON.stringify(sortedUniques) + '\n', 'utf8');
  fs.writeFileSync(RUNES_OUT, JSON.stringify(sortedRunes) + '\n', 'utf8');

  const uniqKb = (fs.statSync(UNIQUES_OUT).size / 1024).toFixed(1);
  const runeKb = (fs.statSync(RUNES_OUT).size / 1024).toFixed(1);
  const grantCount = Object.values(sortedUniques).filter((u) => u.grantedSkills?.length).length;
  console.log(
    `Saved ${UNIQUES_OUT} (${uniqKb} KB): ${Object.keys(sortedUniques).length} uniques (${grantCount} grant skills).`
  );
  console.log(
    `Saved ${RUNES_OUT} (${runeKb} KB): ${Object.keys(sortedRunes).length} runes/Soul Cores.`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
