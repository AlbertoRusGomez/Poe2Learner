import fs from 'fs';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_PATH = path.resolve(__dirname, '..', 'data', 'sample-build.json');
const GGG_URL =
  'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main/data.json';

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'Poe2Widget-SampleSync/1.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          resolve(fetchJson(new URL(res.headers.location, url).toString()));
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve(JSON.parse(body)));
      })
      .on('error', reject);
  });
}

function getNeighbors(rawNodes, idSet, id) {
  const raw = rawNodes[String(id)];
  if (!raw) return [];
  const out = [];
  for (const list of [raw.connections, raw.out, raw.in]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const target = typeof entry === 'object' && entry !== null ? entry.id : entry;
      const num = Number(target);
      if (Number.isFinite(num) && idSet.has(num)) out.push(num);
    }
  }
  return out;
}

function bfsWalk(rawNodes, idSet, startId, maxCount, exclude, preferKeyword) {
  const visited = new Set(exclude);
  const picked = [];
  const queue = [startId];
  visited.add(startId);

  while (queue.length > 0 && picked.length < maxCount) {
    const curr = queue.shift();
    const raw = rawNodes[String(curr)];
    if (!raw || raw.ascendancyName) continue;
    picked.push(curr);

    const neighbors = getNeighbors(rawNodes, idSet, curr).filter(
      (n) => !visited.has(n) && !rawNodes[String(n)]?.ascendancyName,
    );
    neighbors.sort((a, b) => {
      const sa = (rawNodes[String(a)]?.stats || []).join(' ').toLowerCase();
      const sb = (rawNodes[String(b)]?.stats || []).join(' ').toLowerCase();
      const ha = sa.includes(preferKeyword) ? 0 : 1;
      const hb = sb.includes(preferKeyword) ? 0 : 1;
      return ha - hb;
    });

    for (const n of neighbors) {
      if (!visited.has(n)) {
        visited.add(n);
        queue.push(n);
      }
    }
  }

  return picked;
}

async function main() {
  console.log(`Fetching ${GGG_URL}...`);
  const data = await fetchJson(GGG_URL);
  const rawNodes = data.nodes || {};
  const idSet = new Set(
    Object.keys(rawNodes)
      .map(Number)
      .filter((n) => Number.isFinite(n)),
  );

  // Locate Sorceress/Witch start node (or top-most class start node).
  let startId = null;
  for (const [k, node] of Object.entries(rawNodes)) {
    const id = Number(k);
    if (!Number.isFinite(id) || node?.classStartIndex === undefined) continue;
    const classes = Array.isArray(node.classesStart) ? node.classesStart : [];
    if (classes.some((c) => /sorceress|witch/i.test(c))) {
      startId = id;
      break;
    }
    if (startId === null) startId = id;
  }

  if (startId === null) {
    throw new Error('No classStartIndex node found in GGG data.json.');
  }

  // Build connected Main (lightning/spell), Set 1 (cast speed/damage), and Set 2 (mana/energy shield).
  const mainIds = bfsWalk(rawNodes, idSet, startId, 42, new Set(), 'spell');
  const set1Anchor = mainIds[Math.floor(mainIds.length * 0.65)] ?? startId;
  const set2Anchor = mainIds[Math.floor(mainIds.length * 0.45)] ?? startId;
  const set1Ids = bfsWalk(rawNodes, idSet, set1Anchor, 12, new Set(mainIds), 'lightning');
  const set2Ids = bfsWalk(
    rawNodes,
    idSet,
    set2Anchor,
    12,
    new Set([...mainIds, ...set1Ids]),
    'energy shield',
  );

  const sample = JSON.parse(fs.readFileSync(SAMPLE_PATH, 'utf8'));
  sample.passiveTree = {
    allocatedNodeIds: mainIds,
    weaponSet1NodeIds: set1Ids,
    weaponSet2NodeIds: set2Ids,
    masterySelections: {},
  };

  fs.writeFileSync(SAMPLE_PATH, `${JSON.stringify(sample, null, 2)}\n`, 'utf8');
  console.log(
    `Updated sample-build.json with start=${startId}: Main=${mainIds.length}, Set1=${set1Ids.length}, Set2=${set2Ids.length}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
