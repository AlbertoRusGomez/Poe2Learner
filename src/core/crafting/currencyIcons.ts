export type CurrencyIconKind =
  | 'currency'
  | 'omen'
  | 'rune'
  | 'catalyst'
  | 'bone'
  | 'emotion'
  | 'fracture'
  | 'vaal'
  | 'recombinator'
  | 'trade';

export interface ResolvedCurrencyIcon {
  label: string;
  iconUrl: string | null;
  kind: CurrencyIconKind;
}

const CURRENCY_PATTERNS: Array<{
  pattern: RegExp;
  label: string;
  iconUrl: string | null;
  kind: CurrencyIconKind;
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
    pattern: /perfect\s+essence/i,
    label: 'Perfect Essence',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Essence/GreaterCriticalEssence.webp',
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
    pattern: /fracturing\s+orb|fractured/i,
    label: 'Fracturing Orb',
    iconUrl: null,
    kind: 'fracture',
  },
  {
    pattern: /recombinator/i,
    label: 'Recombinator',
    iconUrl: null,
    kind: 'recombinator',
  },
  {
    pattern: /(gnawed|preserved|ancient)\s+(jawbone|rib|collarbone|clavicle|cranium|vertebrae|spine)/i,
    label: 'Abyssal Bone',
    iconUrl: null,
    kind: 'bone',
  },
  {
    pattern: /vaal\s+orb/i,
    label: 'Vaal Orb',
    iconUrl: null,
    kind: 'vaal',
  },
  {
    pattern: /(ancient\s+)?(diluted|concentrated|potent)?\s*(liquid|distilled)\s+(ire|guilt|greed|paranoia|envy|disgust|despair|fear|isolation|suffering|melancholy|ferocity|contempt|emotion)/i,
    label: 'Liquid Emotion',
    iconUrl: null,
    kind: 'emotion',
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
    pattern: /(flesh|neural|carapace|adaptive|reaver|uul-netol'?s|tul'?s|xoph'?s|esh'?s|chayula'?s)?\s*catalyst/i,
    label: 'Catalyst',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Breach/BreachCatalystAttribute.webp',
    kind: 'catalyst',
  },
  {
    pattern: /runa|rune|soul\s+core/i,
    label: 'Rune / Soul Core',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Runes/EnhanceRune.webp',
    kind: 'rune',
  },
  {
    pattern: /omen\s+of\s+catalys/i,
    label: 'Omen of Catalysing Exaltation',
    iconUrl: 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/Omens/OmenOnExaltConsumeQuality.webp',
    kind: 'omen',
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
 * Extracts one or more PoE2 currency/omen/rune/bone/emotion icons from a step's
 * `currencyUsed` or `omenUsed` string, preserving the exact item name in `label`.
 */
export function resolveCraftingCurrencyIcons(text: string): ResolvedCurrencyIcon[] {
  if (!text.trim()) return [];

  // Split combinations like "Blacksmith's Whetstone + Artificer's Orb"
  const parts = text
    .split(/\+|\bo\b|\(|\)/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const resolved: ResolvedCurrencyIcon[] = [];
  const seenKeys = new Set<string>();

  for (const part of parts) {
    const match = CURRENCY_PATTERNS.find((entry) => entry.pattern.test(part));
    if (!match) continue;
    const key = `${match.kind}::${part.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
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
