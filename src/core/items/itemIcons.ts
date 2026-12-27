import type { EquippedItem, SocketedRune } from '@/types';

const POE2DB_CDN = 'https://cdn.poe2db.tw/image';

const ITEM_ICON_MAP: Record<string, string> = {
  // Uniques
  agnar: `${POE2DB_CDN}/Art/2DItems/Weapons/TwoHandWeapons/TwoHandSwords/Unique/Agnar.webp`,
  greentusk: `${POE2DB_CDN}/Art/2DItems/Weapons/OneHandWeapons/OneHandSwords/Uniques/Greentusk.webp`,
  'essentia sanguis': `${POE2DB_CDN}/Art/2DItems/Armours/Gloves/Uniques/EssentiaSanguis.webp`,
  headhunter: `${POE2DB_CDN}/Art/2DItems/Belts/Uniques/Headhunter.webp`,
  'the pandemonius': `${POE2DB_CDN}/Art/2DItems/Amulets/Uniques/ThePandemonius.webp`,
  "coward's legacy": `${POE2DB_CDN}/Art/2DItems/Belts/Uniques/CowardsLegacy.webp`,
  // Helmets
  'ancestral tiara': `${POE2DB_CDN}/Art/2DItems/Armours/Helmets/Basetypes/HelmetInt08.webp`,
  'kamasan tiara': `${POE2DB_CDN}/Art/2DItems/Armours/Helmets/Basetypes/HelmetInt05.webp`,
  // Body Armours
  'reckoner jacket': `${POE2DB_CDN}/Art/2DItems/Armours/BodyArmours/Basetypes/BodyDexInt11.webp`,
  'sleek jacket': `${POE2DB_CDN}/Art/2DItems/Armours/BodyArmours/Basetypes/BodyDexInt02.webp`,
  // Boots
  'daggerfoot shoes': `${POE2DB_CDN}/Art/2DItems/Armours/Boots/Basetypes/BootsDexInt04.webp`,
  'quickslip shoes': `${POE2DB_CDN}/Art/2DItems/Armours/Boots/Basetypes/BootsDexInt03.webp`,
  // Jewellery & Belts
  'gold amulet': `${POE2DB_CDN}/Art/2DItems/Amulets/Basetypes/GoldAmulet.webp`,
  'amethyst ring': `${POE2DB_CDN}/Art/2DItems/Rings/Basetypes/AmethystRing.webp`,
  'prismatic ring': `${POE2DB_CDN}/Art/2DItems/Rings/Basetypes/PrismaticRing.webp`,
  'heavy belt': `${POE2DB_CDN}/Art/2DItems/Belts/Basetypes/BeltHeavy.webp`,
};

export interface RuneVisualMeta {
  url: string | null;
  borderClass: string;
  bgClass: string;
  glowClass: string;
  textClass: string;
  rowClass: string;
  fallbackIconClass: string;
}

const DEFAULT_RUNE_THEME: Omit<RuneVisualMeta, 'url'> = {
  borderClass: 'border-zinc-400/60',
  bgClass: 'bg-zinc-900',
  glowClass: 'shadow-[0_0_6px_rgba(161,161,170,0.28)]',
  textClass: 'text-zinc-200',
  rowClass: 'border-zinc-500/30 bg-zinc-900/70',
  fallbackIconClass: 'text-zinc-300',
};

const RUNE_DATA_MAP: Record<string, RuneVisualMeta> = {
  'iron rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/EnhanceRune.webp`,
    borderClass: 'border-slate-300/70',
    bgClass: 'bg-[#171b22]',
    glowClass: 'shadow-[0_0_7px_rgba(203,213,225,0.34)]',
    textClass: 'text-slate-200',
    rowClass: 'border-slate-400/35 bg-slate-900/50',
    fallbackIconClass: 'text-slate-300',
  },
  'storm rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/LightningRune.webp`,
    borderClass: 'border-amber-300/75',
    bgClass: 'bg-[#211c0c]',
    glowClass: 'shadow-[0_0_7px_rgba(250,204,21,0.38)]',
    textClass: 'text-amber-200',
    rowClass: 'border-amber-400/35 bg-amber-950/30',
    fallbackIconClass: 'text-amber-300',
  },
  'glacial rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/ColdRune.webp`,
    borderClass: 'border-sky-400/75',
    bgClass: 'bg-[#0c1926]',
    glowClass: 'shadow-[0_0_7px_rgba(56,189,248,0.40)]',
    textClass: 'text-sky-200',
    rowClass: 'border-sky-400/35 bg-sky-950/35',
    fallbackIconClass: 'text-sky-300',
  },
  'desert rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/FireRune.webp`,
    borderClass: 'border-orange-400/75',
    bgClass: 'bg-[#24130b]',
    glowClass: 'shadow-[0_0_7px_rgba(249,115,22,0.42)]',
    textClass: 'text-orange-200',
    rowClass: 'border-orange-400/35 bg-orange-950/30',
    fallbackIconClass: 'text-orange-300',
  },
  'stone rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/StunRune.webp`,
    borderClass: 'border-amber-500/75',
    bgClass: 'bg-[#22170b]',
    glowClass: 'shadow-[0_0_7px_rgba(217,119,6,0.40)]',
    textClass: 'text-amber-300',
    rowClass: 'border-amber-500/35 bg-amber-950/30',
    fallbackIconClass: 'text-amber-400',
  },
  'body rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/LifeRune.webp`,
    borderClass: 'border-rose-400/75',
    bgClass: 'bg-[#251015]',
    glowClass: 'shadow-[0_0_7px_rgba(244,63,94,0.40)]',
    textClass: 'text-rose-200',
    rowClass: 'border-rose-400/35 bg-rose-950/30',
    fallbackIconClass: 'text-rose-300',
  },
  'mind rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/ManaRune.webp`,
    borderClass: 'border-blue-400/75',
    bgClass: 'bg-[#0e1629]',
    glowClass: 'shadow-[0_0_7px_rgba(59,130,246,0.42)]',
    textClass: 'text-blue-200',
    rowClass: 'border-blue-400/35 bg-blue-950/35',
    fallbackIconClass: 'text-blue-300',
  },
  'rebirth rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/LifeRecoveryRune.webp`,
    borderClass: 'border-red-400/75',
    bgClass: 'bg-[#241114]',
    glowClass: 'shadow-[0_0_7px_rgba(239,68,68,0.40)]',
    textClass: 'text-red-200',
    rowClass: 'border-red-400/35 bg-red-950/30',
    fallbackIconClass: 'text-red-300',
  },
  'inspiration rune': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/ManaRecoveryRune.webp`,
    borderClass: 'border-indigo-400/75',
    bgClass: 'bg-[#14142b]',
    glowClass: 'shadow-[0_0_7px_rgba(129,140,248,0.42)]',
    textClass: 'text-indigo-200',
    rowClass: 'border-indigo-400/35 bg-indigo-950/35',
    fallbackIconClass: 'text-indigo-300',
  },
  "saqawal's rune of the sky": {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/Runes/NewRune2.webp`,
    borderClass: 'border-teal-400/75',
    bgClass: 'bg-[#0b1f1e]',
    glowClass: 'shadow-[0_0_7px_rgba(45,212,191,0.42)]',
    textClass: 'text-teal-200',
    rowClass: 'border-teal-400/35 bg-teal-950/30',
    fallbackIconClass: 'text-teal-300',
  },
  'soul core of citaqualotl': {
    url: `${POE2DB_CDN}/Art/2DItems/Currency/SoulCores/GreaterSoulCoreElementalResist.webp`,
    borderClass: 'border-amber-400/80',
    bgClass: 'bg-[#22170a]',
    glowClass: 'shadow-[0_0_7px_rgba(251,191,36,0.42)]',
    textClass: 'text-amber-200',
    rowClass: 'border-amber-400/35 bg-amber-950/30',
    fallbackIconClass: 'text-amber-300',
  },
};

function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function resolveItemIconUrl(item: EquippedItem): string | null {
  if (item.icon && item.icon.trim()) return item.icon.trim();
  const byName = ITEM_ICON_MAP[normalizeKey(item.name)];
  if (byName) return byName;
  const byBase = ITEM_ICON_MAP[normalizeKey(item.baseType)];
  if (byBase) return byBase;
  return null;
}

export function resolveRuneMeta(rune: SocketedRune): RuneVisualMeta {
  const key = normalizeKey(rune.name);
  const stripped = key.replace(/^(?:lesser|greater|perfect)\s+/, '');
  const matched = RUNE_DATA_MAP[key] ?? RUNE_DATA_MAP[stripped];

  if (matched) {
    return {
      ...matched,
      url: rune.icon && rune.icon.trim() ? rune.icon.trim() : matched.url,
    };
  }

  // Fallback theme for any unmapped Soul Core or named special Rune
  if (key.includes('soul core')) {
    return {
      url: rune.icon && rune.icon.trim() ? rune.icon.trim() : null,
      borderClass: 'border-amber-400/70',
      bgClass: 'bg-[#21160b]',
      glowClass: 'shadow-[0_0_6px_rgba(251,191,36,0.34)]',
      textClass: 'text-amber-200',
      rowClass: 'border-amber-400/30 bg-amber-950/25',
      fallbackIconClass: 'text-amber-300',
    };
  }

  if (key.includes('rune')) {
    return {
      url: rune.icon && rune.icon.trim() ? rune.icon.trim() : null,
      borderClass: 'border-sky-400/65',
      bgClass: 'bg-[#0e1a24]',
      glowClass: 'shadow-[0_0_6px_rgba(56,189,248,0.30)]',
      textClass: 'text-sky-200',
      rowClass: 'border-sky-400/30 bg-sky-950/25',
      fallbackIconClass: 'text-sky-300',
    };
  }

  return {
    ...DEFAULT_RUNE_THEME,
    url: rune.icon && rune.icon.trim() ? rune.icon.trim() : null,
  };
}

export function resolveRuneIconUrl(rune: SocketedRune): string | null {
  return resolveRuneMeta(rune).url;
}
