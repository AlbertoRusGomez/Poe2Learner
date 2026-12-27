export interface ResolvedCurrencyIcon {
  label: string;
  iconUrl: string | null;
  kind: 'currency' | 'omen' | 'rune' | 'catalyst' | 'trade';
}

const CURRENCY_PATTERNS: Array<{
  pattern: RegExp;
  label: string;
  iconUrl: string | null;
  kind: ResolvedCurrencyIcon['kind'];
}> = [
  {
    pattern: /blacksmith'?s\s+whetstone/i,
    label: "Blacksmith's Whetstone",
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyWeaponQuality.webp',
    kind: 'currency',
  },
  {
    pattern: /armourer'?s\s+scrap/i,
    label: "Armourer's Scrap",
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyArmourQuality.webp',
    kind: 'currency',
  },
  {
    pattern: /artificer'?s\s+orb/i,
    label: "Artificer's Orb",
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddEquipmentSocket.webp',
    kind: 'currency',
  },
  {
    pattern: /orb\s+of\s+transmutation|transmute/i,
    label: 'Orb of Transmutation',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeToMagic.webp',
    kind: 'currency',
  },
  {
    pattern: /orb\s+of\s+augmentation|augment/i,
    label: 'Orb of Augmentation',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToMagic.webp',
    kind: 'currency',
  },
  {
    pattern: /greater\s+essence/i,
    label: 'Greater Essence',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Essence/GreaterCriticalEssence.webp',
    kind: 'currency',
  },
  {
    pattern: /essence/i,
    label: 'Essence',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Essence/DefencesEssence.webp',
    kind: 'currency',
  },
  {
    pattern: /regal\s+orb|regal/i,
    label: 'Regal Orb',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyUpgradeMagicToRare.webp',
    kind: 'currency',
  },
  {
    pattern: /exalted\s+orb|exalted/i,
    label: 'Exalted Orb',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyAddModToRare.webp',
    kind: 'currency',
  },
  {
    pattern: /chaos\s+orb|chaos/i,
    label: 'Chaos Orb',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyRerollRare.webp',
    kind: 'currency',
  },
  {
    pattern: /orb\s+of\s+annulment|annulment|annul|anulaci[oó]n/i,
    label: 'Orb of Annulment',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/AnnullOrb.webp',
    kind: 'currency',
  },
  {
    pattern: /divine\s+orb|divine/i,
    label: 'Divine Orb',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyModValues.webp',
    kind: 'currency',
  },
  {
    pattern: /catalyst/i,
    label: 'Catalysts',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Breach/BreachCatalystAttribute.webp',
    kind: 'catalyst',
  },
  {
    pattern: /runa|rune/i,
    label: 'Runas de PoE2',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Runes/EnhanceRune.webp',
    kind: 'rune',
  },
  {
    pattern: /omen/i,
    label: 'Omen',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Omens/VoodooOmens3Yellow.webp',
    kind: 'omen',
  },
  {
    pattern: /trade2|drop/i,
    label: 'PoE2 Trade2 / Drop',
    iconUrl: null,
    kind: 'trade',
  },
];

/**
 * Extracts one or more PoE2 currency/omen/rune icons from a step's `currencyUsed` or `omenUsed` string.
 */
export function resolveCraftingCurrencyIcons(text: string): ResolvedCurrencyIcon[] {
  if (!text.trim()) return [];

  // Split combinations like "Blacksmith's Whetstone + Artificer's Orb" or "Regal Orb (o Greater Essence)"
  const parts = text
    .split(/\+|\bo\b|\(|\)/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const resolved: ResolvedCurrencyIcon[] = [];
  const seenUrls = new Set<string>();

  for (const part of parts) {
    const match = CURRENCY_PATTERNS.find((entry) => entry.pattern.test(part));
    if (!match) continue;
    const key = match.iconUrl ?? match.label;
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    resolved.push({
      label: part,
      iconUrl: match.iconUrl,
      kind: match.kind,
    });
  }

  if (resolved.length === 0) {
    const fallback = CURRENCY_PATTERNS.find((entry) => entry.pattern.test(text));
    if (fallback) {
      return [
        {
          label: text.trim(),
          iconUrl: fallback.iconUrl,
          kind: fallback.kind,
        },
      ];
    }
    return [
      {
        label: text.trim(),
        iconUrl: null,
        kind: 'currency',
      },
    ];
  }

  return resolved;
}

export function resolveOmenIconUrl(omenText: string): string {
  if (/catalys/i.test(omenText)) {
    return 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Omens/OmenOnExaltConsumeQuality.webp';
  }
  return 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Omens/VoodooOmens3Yellow.webp';
}
