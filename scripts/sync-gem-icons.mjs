import fs from 'fs';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.resolve(__dirname, '..', 'data', 'gem-icons.json');

const SOURCES = [
  { url: 'https://poe2db.tw/us/Skill_Gems', kind: 'skill' },
  { url: 'https://poe2db.tw/us/Spirit_Gems', kind: 'spirit' },
  { url: 'https://poe2db.tw/us/Support_Gems', kind: 'support' },
];

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'Poe2Widget-IconSync/1.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          resolve(fetchText(new URL(res.headers.location, url).toString()));
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve(body));
      })
      .on('error', reject);
  });
}

function decodeHtml(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function stripTierSuffix(name) {
  return name.replace(/\s+(?:I|II|III|IV|V|VI)$/i, '').trim();
}

function normalizeColor(gemClass) {
  if (!gemClass) return 'white';
  const match = gemClass.match(/gem_(red|green|blue|white)/i);
  return match ? match[1].toLowerCase() : 'white';
}

function parseGemEntries(html, kind) {
  const entries = [];

  // Pattern 1: Card grid markup (<img src="...skillicons..."> ... <figcaption><a class="gem_*" href="/us/...">Name</a></figcaption>)
  const cardRegex =
    /<img[^>]+src="(https:\/\/cdn\.poe2db\.tw\/image\/[^"]+)"[^>]*>[\s\S]{0,200}?<figcaption[^>]*>\s*<a[^>]*class="([^"]*)"[^>]*>([^<]+)<\/a>/gi;
  for (const match of html.matchAll(cardRegex)) {
    const [, url, cls, rawName] = match;
    if (!/skillicons/i.test(url)) continue;
    const name = decodeHtml(rawName);
    if (!name) continue;
    entries.push({ name, url, color: normalizeColor(cls), kind });
  }

  // Pattern 2: Table rows (<td><a class="gem_*" href="/us/Slug"><img src="...skillicons..."></a><td><a ...>Name</a>)
  const rowRegex =
    /<td>\s*<a[^>]*class="([^"]*)"[^>]*href="([^"]+)"[^>]*>\s*<img[^>]+src="(https:\/\/cdn\.poe2db\.tw\/image\/[^"]+)"[^>]*>\s*<\/a>\s*(?:<\/td>\s*)?<td>\s*<a[^>]*href="\2"[^>]*>([^<]+)<\/a>/gi;
  for (const match of html.matchAll(rowRegex)) {
    const [, cls, , url, rawName] = match;
    if (!/skillicons/i.test(url)) continue;
    const name = decodeHtml(rawName);
    if (!name) continue;
    entries.push({ name, url, color: normalizeColor(cls), kind });
  }

  return entries;
}

async function main() {
  const gems = {};

  for (const source of SOURCES) {
    console.log(`Fetching ${source.url}...`);
    const html = await fetchText(source.url);
    const parsed = parseGemEntries(html, source.kind);
    console.log(`  Parsed ${parsed.length} entries (${source.kind})`);

    for (const entry of parsed) {
      const exactKey = entry.name.toLowerCase();
      const prefers4k = (existing, candidate) =>
        /\/4k\//i.test(candidate.url) && !/\/4k\//i.test(existing.url);

      if (!gems[exactKey] || prefers4k(gems[exactKey], entry)) {
        gems[exactKey] = {
          url: entry.url,
          color: entry.color,
          kind: entry.kind,
        };
      }

      // Also index base name without Roman numeral tier suffix (e.g. "Clarity I" -> "Clarity")
      const baseKey = stripTierSuffix(entry.name).toLowerCase();
      if (baseKey && baseKey !== exactKey) {
        if (!gems[baseKey] || prefers4k(gems[baseKey], entry)) {
          gems[baseKey] = {
            url: entry.url,
            color: entry.color,
            kind: entry.kind,
          };
        }
      }
    }
  }

  const sorted = {};
  for (const key of Object.keys(gems).sort()) {
    sorted[key] = gems[key];
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${Object.keys(sorted).length} gem icons to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
