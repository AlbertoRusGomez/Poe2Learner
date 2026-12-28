import fs from 'fs';
import path from 'path';

const GEMS_LUA_URL =
  'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Data/Gems.lua';
const OUTPUT_PATH = path.resolve(process.cwd(), 'data', 'poe2-gem-metadata.json');

function normalizeKey(str) {
  return str.trim().replace(/\s+/g, ' ').toLowerCase();
}

async function run() {
  console.log('Downloading Gems.lua from PathOfBuilding-PoE2...');
  const res = await fetch(GEMS_LUA_URL, {
    headers: { 'User-Agent': 'Poe2Learner-Sync/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Gems.lua: HTTP ${res.status}`);
  }
  const lua = await res.text();

  const skills = {};
  const supports = {};

  // Match each top-level entry: ["Metadata/Items/Gem(s)/..."] = { ... }
  const entryRe = /\["(Metadata\/Items\/Gems?\/[^"]+)"\]\s*=\s*\{([\s\S]*?)\n\t\},/g;
  let count = 0;

  for (const m of lua.matchAll(entryRe)) {
    const keyId = m[1];
    const body = m[2];

    const nameMatch = body.match(/\bname\s*=\s*"([^"]+)"/);
    const gameIdMatch = body.match(/\bgameId\s*=\s*"([^"]+)"/);
    const isSupport =
      /SupportGem/i.test(keyId) ||
      /\btags\s*=\s*\{[\s\S]*?\bsupport\s*=\s*true/.test(body);

    const name = nameMatch?.[1]?.trim();
    const gameId = (gameIdMatch?.[1] ?? keyId).trim();
    if (!name || !gameId) continue;

    // Only keep actual PoE2 Metadata/Items/Gem(s)/ paths
    if (!/^Metadata\/Items\/Gems?\//.test(gameId)) continue;

    const target = isSupport ? supports : skills;
    const norm = normalizeKey(name);
    if (!target[norm]) {
      target[norm] = gameId;
      count += 1;
    }

    // Also store baseTypeName if different (without overwriting exact name match)
    const baseMatch = body.match(/\bbaseTypeName\s*=\s*"([^"]+)"/);
    if (baseMatch?.[1]) {
      const baseNorm = normalizeKey(baseMatch[1]);
      if (baseNorm && !target[baseNorm]) {
        target[baseNorm] = gameId;
      }
    }
  }

  // Sort keys cleanly for stable git diffs
  const sortObj = (obj) =>
    Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));

  const output = {
    skills: sortObj(skills),
    supports: sortObj(supports),
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');
  console.log(
    `Saved ${OUTPUT_PATH}: ${Object.keys(output.skills).length} skills, ${Object.keys(output.supports).length} supports (${count} unique entries).`
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
