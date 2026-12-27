const POE2DB_CLASS_CDN = 'https://cdn.poe2db.tw/image/poe2';

const ASCENDANCY_SLUGS: Record<string, string> = {
  stormweaver: 'stormweaver',
  chronomancer: 'chronomancer',
  infernalist: 'infernalist',
  'blood mage': 'blood-mage',
  bloodmage: 'blood-mage',
  lich: 'lich',
  deadeye: 'deadeye',
  pathfinder: 'pathfinder',
  titan: 'titan',
  warbringer: 'warbringer',
  'smith of kitava': 'smith-of-kitava',
  invoker: 'invoker',
  'acolyte of chayula': 'acolyte-of-chayula',
  witchhunter: 'witchhunter',
  'gemling legionnaire': 'gemling-legionnaire',
  tactician: 'tactician',
  amazon: 'amazon',
  ritualist: 'ritualist',
  oracle: 'oracle',
  shaman: 'shaman',
  disciple: 'disciple-of-varashta',
};

const BASE_CLASS_SLUGS: Record<string, string> = {
  sorceress: 'sorceress',
  witch: 'witch',
  ranger: 'ranger',
  warrior: 'warrior',
  monk: 'monk',
  mercenary: 'mercenary',
  huntress: 'huntress',
  druid: 'druid',
};

function slugifyName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Returns ordered candidate PoE2DB portrait URLs (ascendancy first, then base class fallback)
 * so the passive tree center medallion displays real artwork matching the build.
 */
export function getAscendancyPortraitUrls(
  baseClass: string,
  ascendancy?: string,
): string[] {
  const urls: string[] = [];

  if (ascendancy && ascendancy.trim()) {
    const key = ascendancy.trim().toLowerCase();
    const slug = ASCENDANCY_SLUGS[key] ?? slugifyName(ascendancy);
    if (slug) {
      urls.push(`${POE2DB_CLASS_CDN}/${slug}.webp`);
    }
  }

  if (baseClass && baseClass.trim()) {
    const key = baseClass.trim().toLowerCase();
    const slug = BASE_CLASS_SLUGS[key] ?? slugifyName(baseClass);
    if (slug) {
      const candidate = `${POE2DB_CLASS_CDN}/${slug}.webp`;
      if (!urls.includes(candidate)) {
        urls.push(candidate);
      }
    }
  }

  return urls;
}
