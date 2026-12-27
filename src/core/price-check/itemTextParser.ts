import type { ParsedPoE2Item, ParsedPoE2Mod } from '../../types/priceOverlay';

const CLASS_TO_TRADE_CATEGORY: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /\b(helmet|casco)/i, category: 'armour.helmet' },
  { pattern: /\b(body armour|armadura corporal|pechera)/i, category: 'armour.chest' },
  { pattern: /\b(glove|guante)/i, category: 'armour.gloves' },
  { pattern: /\b(boot|bota)/i, category: 'armour.boots' },
  { pattern: /\b(shield|buckler|escudo|rodela)/i, category: 'armour.shield' },
  { pattern: /\b(focus|foco)\b/i, category: 'armour.focus' },
  { pattern: /\b(ring|anillo)/i, category: 'accessory.ring' },
  { pattern: /\b(amulet|amuleto)/i, category: 'accessory.amulet' },
  { pattern: /\b(belt|cintur[oó]n)/i, category: 'accessory.belt' },
  { pattern: /\b(bow|arco)\b/i, category: 'weapon.bow' },
  { pattern: /\b(crossbow|ballesta)/i, category: 'weapon.crossbow' },
  { pattern: /\b(wand|varita)/i, category: 'weapon.wand' },
  { pattern: /\b(staff|quarterstaff|bast[oó]n|vara)/i, category: 'weapon.staff' },
  { pattern: /\b(sceptre|cetro)/i, category: 'weapon.sceptre' },
  { pattern: /\b(sword|espada)/i, category: 'weapon' },
  { pattern: /\b(mace|axe|spear|flail|maza|hacha|lanza|mayal)/i, category: 'weapon' },
  { pattern: /\b(jewel|joya)/i, category: 'jewel' },
  { pattern: /\b(flask|frasco)/i, category: 'flask' },
  { pattern: /\b(charm|talism[aá]n|amuleto de frasco)/i, category: 'flask' },
];

const SPANISH_BASE_TO_ENGLISH: Record<string, string> = {
  'anillo de topacio': 'Topaz Ring',
  'anillo de amatista': 'Amethyst Ring',
  'anillo de rubí': 'Ruby Ring',
  'anillo de zafiro': 'Sapphire Ring',
  'anillo de oro': 'Gold Ring',
  'anillo prismático': 'Prismatic Ring',
  'anillo de hierro': 'Iron Ring',
  'anillo de brecha': 'Breach Ring',
  'anillo esmeralda': 'Emerald Ring',
  'anillo de perla': 'Pearl Ring',
  'amuleto de oro': 'Gold Amulet',
  'amuleto solar': 'Solar Amulet',
  'amuleto lunar': 'Lunar Amulet',
  'amuleto de lapislázuli': 'Lapis Amulet',
  'amuleto de jade': 'Jade Amulet',
  'amuleto de ámbar': 'Amber Amulet',
  'cinturón pesado': 'Heavy Belt',
  'cinturón de placas': 'Plate Belt',
  'cinturón crudo': 'Rawhide Belt',
  'cinturón de utilidad': 'Utility Belt',
};

const VERIFIED_STAT_MATCHERS: Array<{ id: string; pattern: RegExp }> = [
  // English
  { id: 'explicit.stat_2250533757', pattern: /(\d+)\s*%\s*increased\s+movement\s+speed/i },
  { id: 'explicit.stat_2923486259', pattern: /\+?(\d+)\s*%\s*to\s+chaos\s+resistance/i },
  { id: 'explicit.stat_3372524247', pattern: /\+?(\d+)\s*%\s*to\s+fire\s+resistance/i },
  { id: 'explicit.stat_4220027924', pattern: /\+?(\d+)\s*%\s*to\s+cold\s+resistance/i },
  { id: 'explicit.stat_1671376347', pattern: /\+?(\d+)\s*%\s*to\s+lightning\s+resistance/i },
  { id: 'explicit.stat_2901986750', pattern: /\+?(\d+)\s*%\s*to\s+all\s+elemental\s+resistances/i },
  { id: 'explicit.stat_3299347043', pattern: /\+?(\d+)\s+to\s+maximum\s+life/i },
  { id: 'explicit.stat_1050105434', pattern: /\+?(\d+)\s+to\s+maximum\s+mana/i },
  { id: 'explicit.stat_3489782002', pattern: /\+?(\d+)\s+to\s+maximum\s+energy\s+shield/i },
  { id: 'explicit.stat_4080418644', pattern: /\+?(\d+)\s+to\s+strength/i },
  { id: 'explicit.stat_3261801346', pattern: /\+?(\d+)\s+to\s+dexterity/i },
  { id: 'explicit.stat_328541901', pattern: /\+?(\d+)\s+to\s+intelligence/i },
  // Spanish
  { id: 'explicit.stat_2250533757', pattern: /velocidad de movimiento aumentada un\s+(\d+)\s*%/i },
  { id: 'explicit.stat_2923486259', pattern: /\+?(\d+)\s*%\s*a la resistencia al caos/i },
  { id: 'explicit.stat_3372524247', pattern: /\+?(\d+)\s*%\s*a la resistencia al fuego/i },
  { id: 'explicit.stat_4220027924', pattern: /\+?(\d+)\s*%\s*a la resistencia al hielo/i },
  { id: 'explicit.stat_1671376347', pattern: /\+?(\d+)\s*%\s*a la resistencia al rayo/i },
  { id: 'explicit.stat_2901986750', pattern: /\+?(\d+)\s*%\s*a todas las resistencias elementales/i },
  { id: 'explicit.stat_3299347043', pattern: /\+?(\d+)\s+a la vida m[aá]xima/i },
  { id: 'explicit.stat_1050105434', pattern: /\+?(\d+)\s+al man[aá] m[aá]ximo/i },
  { id: 'explicit.stat_3489782002', pattern: /\+?(\d+)\s+al escudo de energ[ií]a m[aá]ximo/i },
  { id: 'explicit.stat_4080418644', pattern: /\+?(\d+)\s+a la fuerza/i },
  { id: 'explicit.stat_3261801346', pattern: /\+?(\d+)\s+a la destreza/i },
  { id: 'explicit.stat_328541901', pattern: /\+?(\d+)\s+a la inteligencia/i },
];

const IGNORE_MOD_PREFIXES = [
  'item class:',
  'rarity:',
  'item level:',
  'level:',
  'quality:',
  'armour:',
  'evasion rating:',
  'energy shield:',
  'physical damage:',
  'elemental damage:',
  'critical hit chance:',
  'attacks per second:',
  'block chance:',
  'sockets:',
  'requires:',
  'stack size:',
  'note:',
  'corrupted',
  'unidentified',
  'mirrored',
  'sanctified',
  'desecrated',
  // Spanish
  'clase de objeto:',
  'clase de ítem:',
  'clase de item:',
  'rareza:',
  'nivel del objeto:',
  'nivel de objeto:',
  'nivel del ítem:',
  'nivel de ítem:',
  'nivel de item:',
  'nivel:',
  'requiere:',
  'requisitos:',
  'calidad:',
  'armadura:',
  'índice de evasión:',
  'indice de evasion:',
  'escudo de energía:',
  'escudo de energia:',
  'daño físico:',
  'daño elemental:',
  'probabilidad de golpe crítico:',
  'ataques por segundo:',
  'probabilidad de bloqueo:',
  'engarces:',
  'tamaño de pila:',
  'nota:',
  'corrupto',
  'corrupta',
  'sin identificar',
  'espejado',
  'santificado',
  'profanado',
];

function inferCategory(itemClass: string): string | undefined {
  for (const entry of CLASS_TO_TRADE_CATEGORY) {
    if (entry.pattern.test(itemClass)) return entry.category;
  }
  return undefined;
}

function parseModLine(line: string, isImplicit: boolean): ParsedPoE2Mod {
  const cleaned = line
    .replace(/\s*\((?:implicit|rune|enchant|crafted|fractured|desecrated|impl[ií]cito|runa|encantamiento|fabricado|fracturado|profanado)\)\s*$/i, '')
    .trim();

  for (const matcher of VERIFIED_STAT_MATCHERS) {
    const match = cleaned.match(matcher.pattern);
    if (match && match[1]) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > 0) {
        return {
          text: cleaned,
          isImplicit,
          statId: isImplicit ? undefined : matcher.id,
          value,
        };
      }
    }
  }

  return { text: cleaned, isImplicit };
}

function makeFingerprint(
  rarity: string,
  name: string,
  baseType: string,
  ilvl: number,
  mods: ParsedPoE2Mod[]
): string {
  const modKey = mods
    .filter((m) => m.statId)
    .map((m) => `${m.statId}:${Math.floor((m.value ?? 0) * 0.85)}`)
    .sort()
    .join('|');
  return `${rarity}::${name.toLowerCase()}::${baseType.toLowerCase()}::i${ilvl}::${modKey}`;
}

/**
 * Checks whether a clipboard string looks like a copied Path of Exile 2 item (`Ctrl+C`)
 * in English or Spanish.
 */
export function isPoE2ItemText(rawText: string): boolean {
  if (!rawText || typeof rawText !== 'string') return false;
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  const isEn =
    /(?:^|\n)\s*Rarity:\s*/i.test(trimmed) &&
    (/(?:^|\n)\s*Item Class:\s*/i.test(trimmed) || trimmed.includes('--------'));
  const isEs =
    /(?:^|\n)\s*Rareza:\s*/i.test(trimmed) &&
    (/(?:^|\n)\s*Clase de (?:objeto|[ií]tem):\s*/i.test(trimmed) || trimmed.includes('--------'));
  return isEn || isEs;
}

/**
 * Detects PoE2 items copied from unsupported non-EN/ES clients (e.g. German, French, Portuguese)
 * so the overlay can show a helpful message instead of staying silent.
 */
export function isLocalizedPoE2ItemText(rawText: string): boolean {
  if (!rawText || typeof rawText !== 'string' || isPoE2ItemText(rawText)) return false;
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed.includes('--------')) return false;
  return /(?:^|\n)\s*(Seltenheit|Gegenstandsklasse|Rareté|Classe d'objet|Raridade|Classe do item|Rarità|Classe oggetto):/i.test(
    trimmed
  );
}

/**
 * Parses a raw Path of Exile 2 item copied via `Ctrl+C` (English or Spanish) into structured fields
 * suitable for Trade2 pricing and NPC vs Market evaluation.
 */
export function parsePoE2ItemText(rawText: string): ParsedPoE2Item | null {
  if (!isPoE2ItemText(rawText)) return null;

  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const locale: 'en' | 'es' = /(?:^|\n)\s*Rareza:\s*/i.test(normalized) ? 'es' : 'en';

  const sections = normalized
    .split(/^\s*-{4,}\s*$/m)
    .map((sec) =>
      sec
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    )
    .filter((sec) => sec.length > 0);

  if (sections.length === 0) return null;

  const header = sections[0];
  let itemClass = 'Unknown';
  let rarityRaw = 'Normal';
  const nameLines: string[] = [];

  for (const line of header) {
    if (/^(?:item class|clase de (?:objeto|[ií]tem)):\s*/i.test(line)) {
      itemClass = line.replace(/^(?:item class|clase de (?:objeto|[ií]tem)):\s*/i, '').trim();
    } else if (/^(?:rarity|rareza):\s*/i.test(line)) {
      rarityRaw = line.replace(/^(?:rarity|rareza):\s*/i, '').trim();
    } else {
      nameLines.push(line);
    }
  }

  const rarityLower = rarityRaw.toLowerCase();
  const rarity: ParsedPoE2Item['rarity'] =
    rarityLower === 'unique' || rarityLower === 'único' || rarityLower === 'única' || rarityLower === 'unico' || rarityLower === 'unica'
      ? 'unique'
      : rarityLower === 'rare' || rarityLower === 'raro' || rarityLower === 'rara'
        ? 'rare'
        : rarityLower === 'magic' || rarityLower === 'mágico' || rarityLower === 'mágica' || rarityLower === 'magico' || rarityLower === 'magica'
          ? 'magic'
          : rarityLower === 'normal'
            ? 'normal'
            : rarityLower === 'currency' || rarityLower === 'divisa' || rarityLower === 'moneda'
              ? 'currency'
              : rarityLower === 'gem' || rarityLower === 'gema'
                ? 'gem'
                : 'unknown';

  const name = nameLines[0] ?? 'Unnamed Item';
  const baseType = nameLines.length >= 2 ? nameLines[nameLines.length - 1] : name;
  const baseTypeEn =
    locale === 'es'
      ? SPANISH_BASE_TO_ENGLISH[baseType.toLowerCase()]
      : baseType;

  let ilvl = 1;
  let quality = 0;
  let runeSockets = 0;
  let corrupted = false;
  let unidentified = false;
  const mods: ParsedPoE2Mod[] = [];

  for (let sIdx = 1; sIdx < sections.length; sIdx += 1) {
    const lines = sections[sIdx];
    for (const line of lines) {
      const lower = line.toLowerCase();

      if (
        lower.startsWith('item level:') ||
        /^nivel (?:del?|de) (?:objeto|[ií]tem):/i.test(lower)
      ) {
        const m = line.match(/(\d+)/);
        if (m) ilvl = Number(m[1]) || 1;
        continue;
      }
      if (lower.startsWith('quality:') || lower.startsWith('calidad:')) {
        const m = line.match(/(\d+)/);
        if (m) quality = Number(m[1]) || 0;
        continue;
      }
      if (lower.startsWith('sockets:') || lower.startsWith('engarces:')) {
        const sMatches = line.match(/S/g);
        runeSockets = sMatches ? sMatches.length : 0;
        continue;
      }
      if (lower === 'corrupted' || lower === 'corrupto' || lower === 'corrupta') {
        corrupted = true;
        continue;
      }
      if (lower === 'unidentified' || lower === 'sin identificar') {
        unidentified = true;
        continue;
      }

      if (IGNORE_MOD_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
        continue;
      }

      // Skip pure flavour text lines on uniques
      const looksLikeStat =
        /\d|\b(grants|adds|cannot|immune|gains|recover|leech|your|you|enemies|skills|damage|resistance|life|mana|shield|evasion|armour|speed|critical|attribute|strength|dexterity|intelligence|aura|spirit|otorga|añade|inmune|recupera|absorbe|daño|resistencia|vida|maná|escudo|evasión|armadura|velocidad|crítico|fuerza|destreza|inteligencia|espíritu)\b/i.test(
          line
        );
      if (!looksLikeStat) continue;

      const isImplicit = /\((?:implicit|enchant|impl[ií]cito|encantamiento)\)\s*$/i.test(line);
      mods.push(parseModLine(line, isImplicit));
    }
  }

  return {
    rawText,
    itemClass,
    rarity,
    name,
    baseType,
    baseTypeEn,
    locale,
    ilvl,
    quality,
    runeSockets,
    corrupted,
    unidentified,
    mods,
    tradeCategory: inferCategory(itemClass),
    fingerprint: makeFingerprint(rarity, name, baseType, ilvl, mods),
  };
}
