import type { EquipmentSlot } from '../../types/build';
import type { ItemRarity } from '../../types/item';

export interface SimModEntry {
  id: string;
  slotType: 'prefix' | 'suffix';
  group: string;
  label: string;
  tier: number;
  weight: number;
  minIlvl: number;
  format: () => string;
  tags: string[];
  fractured?: boolean;
  desecrated?: boolean;
}

export interface SimItemState {
  slot: EquipmentSlot;
  baseType: string;
  ilvl: number;
  rarity: ItemRarity;
  prefixes: SimModEntry[];
  suffixes: SimModEntry[];
  corrupted: boolean;
  sanctified: boolean;
  quality: number;
  sockets: number;
  activeOmen: SimOmenId | null;
  history: string[];
}

export type SimOmenId =
  | 'Omen of Sinistral Erasure'
  | 'Omen of Dextral Erasure'
  | 'Omen of Light'
  | 'Omen of Sanctification';

export type SimCurrencyId =
  | 'Orb of Transmutation'
  | 'Orb of Augmentation'
  | 'Regal Orb'
  | 'Exalted Orb'
  | 'Chaos Orb'
  | 'Orb of Annulment'
  | 'Divine Orb'
  | 'Fracturing Orb'
  | 'Vaal Orb'
  | "Artificer's Orb"
  | 'Greater Essence of the Body'
  | 'Greater Essence of Thawing'
  | 'Greater Essence of Insulation'
  | 'Greater Essence of Grounding'
  | 'Greater Essence of Ruin'
  | 'Greater Essence of Ice'
  | 'Greater Essence of Flames'
  | 'Greater Essence of Electricity'
  | 'Preserved Collarbone'
  | 'Preserved Jawbone'
  | 'Preserved Rib'
  | 'Omen of Sinistral Erasure'
  | 'Omen of Dextral Erasure'
  | 'Omen of Light'
  | 'Omen of Sanctification';

export const DEFAULT_CURRENCY_EXALTED_PRICES: Record<SimCurrencyId, number> = {
  'Orb of Transmutation': 0.05,
  'Orb of Augmentation': 0.05,
  'Regal Orb': 0.35,
  'Exalted Orb': 1,
  'Chaos Orb': 0.8,
  'Orb of Annulment': 8,
  'Divine Orb': 45,
  'Fracturing Orb': 90,
  'Vaal Orb': 1.5,
  "Artificer's Orb": 0.4,
  'Greater Essence of the Body': 2,
  'Greater Essence of Thawing': 2.5,
  'Greater Essence of Insulation': 2.5,
  'Greater Essence of Grounding': 2.5,
  'Greater Essence of Ruin': 8,
  'Greater Essence of Ice': 4,
  'Greater Essence of Flames': 4,
  'Greater Essence of Electricity': 4,
  'Preserved Collarbone': 12,
  'Preserved Jawbone': 10,
  'Preserved Rib': 10,
  'Omen of Sinistral Erasure': 35,
  'Omen of Dextral Erasure': 35,
  'Omen of Light': 25,
  'Omen of Sanctification': 60,
};

interface PoolDef {
  group: string;
  label: string;
  slotType: 'prefix' | 'suffix';
  weight: number;
  slots: EquipmentSlot[] | 'all';
  tags: string[];
  tiers: Array<{ tier: number; minIlvl: number; text: string; weight: number }>;
}

const SIM_MOD_POOL: PoolDef[] = [
  {
    group: 'life',
    label: 'Maximum Life',
    slotType: 'prefix',
    weight: 1000,
    slots: 'all',
    tags: ['life'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '+115–134 to maximum Life', weight: 180 },
      { tier: 2, minIlvl: 72, text: '+95–114 to maximum Life', weight: 280 },
      { tier: 3, minIlvl: 56, text: '+75–94 to maximum Life', weight: 320 },
      { tier: 4, minIlvl: 1, text: '+45–74 to maximum Life', weight: 360 },
    ],
  },
  {
    group: 'mana',
    label: 'Maximum Mana',
    slotType: 'prefix',
    weight: 900,
    slots: 'all',
    tags: ['mana'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '+130–160 to maximum Mana', weight: 180 },
      { tier: 2, minIlvl: 65, text: '+95–129 to maximum Mana', weight: 300 },
      { tier: 3, minIlvl: 1, text: '+50–94 to maximum Mana', weight: 420 },
    ],
  },
  {
    group: 'ms',
    label: 'Movement Speed',
    slotType: 'prefix',
    weight: 650,
    slots: ['boots'],
    tags: ['speed'],
    tiers: [
      { tier: 1, minIlvl: 82, text: '35% increased Movement Speed', weight: 90 },
      { tier: 2, minIlvl: 70, text: '30% increased Movement Speed', weight: 190 },
      { tier: 3, minIlvl: 45, text: '20–25% increased Movement Speed', weight: 260 },
      { tier: 4, minIlvl: 1, text: '10–15% increased Movement Speed', weight: 300 },
    ],
  },
  {
    group: 'es',
    label: 'Energy Shield',
    slotType: 'prefix',
    weight: 850,
    slots: ['helm', 'body', 'gloves', 'boots', 'amulet', 'ring1', 'ring2'],
    tags: ['energy_shield'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '+52–68 to maximum Energy Shield', weight: 160 },
      { tier: 2, minIlvl: 65, text: '+35–51 to maximum Energy Shield', weight: 290 },
      { tier: 3, minIlvl: 1, text: '+18–34 to maximum Energy Shield', weight: 400 },
    ],
  },
  {
    group: 'flat_cold',
    label: 'Added Cold Damage',
    slotType: 'prefix',
    weight: 700,
    slots: ['weapon1', 'gloves', 'ring1', 'ring2'],
    tags: ['cold', 'attack'],
    tiers: [
      { tier: 1, minIlvl: 81, text: 'Adds 21–32 Cold damage to Attacks', weight: 150 },
      { tier: 2, minIlvl: 65, text: 'Adds 14–22 Cold damage to Attacks', weight: 260 },
      { tier: 3, minIlvl: 1, text: 'Adds 6–13 Cold damage to Attacks', weight: 380 },
    ],
  },
  {
    group: 'flat_fire',
    label: 'Added Fire Damage',
    slotType: 'prefix',
    weight: 700,
    slots: ['weapon1', 'gloves', 'ring1', 'ring2'],
    tags: ['fire', 'attack'],
    tiers: [
      { tier: 1, minIlvl: 81, text: 'Adds 22–34 Fire damage to Attacks', weight: 150 },
      { tier: 2, minIlvl: 65, text: 'Adds 14–24 Fire damage to Attacks', weight: 260 },
      { tier: 3, minIlvl: 1, text: 'Adds 6–13 Fire damage to Attacks', weight: 380 },
    ],
  },
  {
    group: 'flat_light',
    label: 'Added Lightning Damage',
    slotType: 'prefix',
    weight: 700,
    slots: ['weapon1', 'gloves', 'ring1', 'ring2'],
    tags: ['lightning', 'attack'],
    tiers: [
      { tier: 1, minIlvl: 81, text: 'Adds 2–48 Lightning damage to Attacks', weight: 150 },
      { tier: 2, minIlvl: 65, text: 'Adds 1–34 Lightning damage to Attacks', weight: 260 },
      { tier: 3, minIlvl: 1, text: 'Adds 1–20 Lightning damage to Attacks', weight: 380 },
    ],
  },
  {
    group: 'spirit',
    label: '+Spirit',
    slotType: 'prefix',
    weight: 420,
    slots: ['amulet', 'body'],
    tags: ['spirit'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '+45–50 to Spirit', weight: 90 },
      { tier: 2, minIlvl: 65, text: '+30–44 to Spirit', weight: 180 },
      { tier: 3, minIlvl: 1, text: '+15–29 to Spirit', weight: 260 },
    ],
  },
  {
    group: 'evasion_pct',
    label: 'Evasion / Defences %',
    slotType: 'prefix',
    weight: 900,
    slots: ['helm', 'body', 'gloves', 'boots', 'belt', 'amulet'],
    tags: ['defences'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '90–110% increased Evasion/Energy Shield', weight: 170 },
      { tier: 2, minIlvl: 60, text: '60–89% increased Evasion/Energy Shield', weight: 290 },
      { tier: 3, minIlvl: 1, text: '30–59% increased Evasion/Energy Shield', weight: 400 },
    ],
  },
  {
    group: 'fire_res',
    label: 'Fire Resistance',
    slotType: 'suffix',
    weight: 950,
    slots: 'all',
    tags: ['fire', 'resistance'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '+41–45% to Fire Resistance', weight: 150 },
      { tier: 2, minIlvl: 68, text: '+36–40% to Fire Resistance', weight: 260 },
      { tier: 3, minIlvl: 45, text: '+26–35% to Fire Resistance', weight: 320 },
      { tier: 4, minIlvl: 1, text: '+12–25% to Fire Resistance', weight: 360 },
    ],
  },
  {
    group: 'cold_res',
    label: 'Cold Resistance',
    slotType: 'suffix',
    weight: 950,
    slots: 'all',
    tags: ['cold', 'resistance'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '+41–45% to Cold Resistance', weight: 150 },
      { tier: 2, minIlvl: 68, text: '+36–40% to Cold Resistance', weight: 260 },
      { tier: 3, minIlvl: 45, text: '+26–35% to Cold Resistance', weight: 320 },
      { tier: 4, minIlvl: 1, text: '+12–25% to Cold Resistance', weight: 360 },
    ],
  },
  {
    group: 'light_res',
    label: 'Lightning Resistance',
    slotType: 'suffix',
    weight: 950,
    slots: 'all',
    tags: ['lightning', 'resistance'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '+41–45% to Lightning Resistance', weight: 150 },
      { tier: 2, minIlvl: 68, text: '+36–40% to Lightning Resistance', weight: 260 },
      { tier: 3, minIlvl: 45, text: '+26–35% to Lightning Resistance', weight: 320 },
      { tier: 4, minIlvl: 1, text: '+12–25% to Lightning Resistance', weight: 360 },
    ],
  },
  {
    group: 'chaos_res',
    label: 'Chaos Resistance',
    slotType: 'suffix',
    weight: 500,
    slots: 'all',
    tags: ['chaos', 'resistance'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '+24–27% to Chaos Resistance', weight: 110 },
      { tier: 2, minIlvl: 68, text: '+19–23% to Chaos Resistance', weight: 200 },
      { tier: 3, minIlvl: 45, text: '+12–18% to Chaos Resistance', weight: 280 },
      { tier: 4, minIlvl: 1, text: '+6–11% to Chaos Resistance', weight: 320 },
    ],
  },
  {
    group: 'str',
    label: '+Strength',
    slotType: 'suffix',
    weight: 700,
    slots: 'all',
    tags: ['attribute'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '+30–35 to Strength', weight: 170 },
      { tier: 2, minIlvl: 60, text: '+20–29 to Strength', weight: 290 },
      { tier: 3, minIlvl: 1, text: '+8–19 to Strength', weight: 380 },
    ],
  },
  {
    group: 'dex',
    label: '+Dexterity',
    slotType: 'suffix',
    weight: 700,
    slots: 'all',
    tags: ['attribute'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '+30–35 to Dexterity', weight: 170 },
      { tier: 2, minIlvl: 60, text: '+20–29 to Dexterity', weight: 290 },
      { tier: 3, minIlvl: 1, text: '+8–19 to Dexterity', weight: 380 },
    ],
  },
  {
    group: 'int',
    label: '+Intelligence',
    slotType: 'suffix',
    weight: 700,
    slots: 'all',
    tags: ['attribute'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '+30–35 to Intelligence', weight: 170 },
      { tier: 2, minIlvl: 60, text: '+20–29 to Intelligence', weight: 290 },
      { tier: 3, minIlvl: 1, text: '+8–19 to Intelligence', weight: 380 },
    ],
  },
  {
    group: 'crit_chance',
    label: 'Critical Hit Chance',
    slotType: 'suffix',
    weight: 600,
    slots: ['weapon1', 'helm', 'amulet', 'ring1', 'ring2'],
    tags: ['critical'],
    tiers: [
      { tier: 1, minIlvl: 81, text: '30–38% increased Critical Hit Chance', weight: 150 },
      { tier: 2, minIlvl: 65, text: '20–29% increased Critical Hit Chance', weight: 260 },
      { tier: 3, minIlvl: 1, text: '10–19% increased Critical Hit Chance', weight: 360 },
    ],
  },
  {
    group: 'item_rarity',
    label: 'Rarity of Items',
    slotType: 'suffix',
    weight: 650,
    slots: ['helm', 'amulet', 'ring1', 'ring2', 'boots', 'gloves'],
    tags: ['rarity'],
    tiers: [
      { tier: 1, minIlvl: 80, text: '25–32% increased Rarity of Items found', weight: 140 },
      { tier: 2, minIlvl: 60, text: '16–24% increased Rarity of Items found', weight: 250 },
      { tier: 3, minIlvl: 1, text: '8–15% increased Rarity of Items found', weight: 350 },
    ],
  },
  {
    group: 'stun',
    label: 'Stun Threshold / Regen',
    slotType: 'suffix',
    weight: 850,
    slots: 'all',
    tags: ['defence'],
    tiers: [
      { tier: 1, minIlvl: 75, text: '+120–160 to Stun Threshold', weight: 200 },
      { tier: 2, minIlvl: 1, text: '+45–119 to Stun Threshold', weight: 400 },
    ],
  },
];

const ESSENCE_TARGET_GROUP: Partial<Record<SimCurrencyId, { group: string; label: string }>> = {
  'Greater Essence of the Body': { group: 'life', label: 'Maximum Life' },
  'Greater Essence of Thawing': { group: 'cold_res', label: 'Cold Resistance' },
  'Greater Essence of Insulation': { group: 'fire_res', label: 'Fire Resistance' },
  'Greater Essence of Grounding': { group: 'light_res', label: 'Lightning Resistance' },
  'Greater Essence of Ruin': { group: 'chaos_res', label: 'Chaos Resistance' },
  'Greater Essence of Ice': { group: 'flat_cold', label: 'Added Cold Damage' },
  'Greater Essence of Flames': { group: 'flat_fire', label: 'Added Fire Damage' },
  'Greater Essence of Electricity': { group: 'flat_light', label: 'Added Lightning Damage' },
};

export function getSimTargetGroupsForSlot(slot: EquipmentSlot): Array<{ group: string; label: string; slotType: 'prefix' | 'suffix' }> {
  return SIM_MOD_POOL.filter((p) => p.slots === 'all' || p.slots.includes(slot)).map((p) => ({
    group: p.group,
    label: p.label,
    slotType: p.slotType,
  }));
}

export function createInitialSimItem(
  slot: EquipmentSlot,
  baseType: string,
  ilvl = 82
): SimItemState {
  return {
    slot,
    baseType,
    ilvl,
    rarity: 'normal',
    prefixes: [],
    suffixes: [],
    corrupted: false,
    sanctified: false,
    quality: 0,
    sockets: 0,
    activeOmen: null,
    history: [`Base normal "${baseType}" (iLvl ${ilvl}) lista para craftear.`],
  };
}

function weightedPick<T extends { weight: number }>(items: T[]): T {
  const total = items.reduce((s, i) => s + Math.max(1, i.weight), 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= Math.max(1, item.weight);
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function rollModFromPool(
  slot: EquipmentSlot,
  ilvl: number,
  slotType: 'prefix' | 'suffix',
  existingGroups: Set<string>,
  forcedGroup?: string,
  opts?: { desecrated?: boolean; minTierBias?: number }
): SimModEntry | null {
  const candidates = SIM_MOD_POOL.filter((p) => {
    if (p.slotType !== slotType) return false;
    if (existingGroups.has(p.group)) return false;
    if (forcedGroup && p.group !== forcedGroup) return false;
    return p.slots === 'all' || p.slots.includes(slot);
  });
  if (candidates.length === 0) return null;

  const pickedGroup = forcedGroup ? candidates[0] : weightedPick(candidates);
  const availTiers = pickedGroup.tiers.filter((t) => t.minIlvl <= ilvl);
  const tiersToUse = availTiers.length > 0 ? availTiers : [pickedGroup.tiers[pickedGroup.tiers.length - 1]];
  const tierPicked =
    opts?.minTierBias && tiersToUse.length > 1
      ? tiersToUse[Math.min(tiersToUse.length - 1, Math.floor(Math.random() * Math.min(2, tiersToUse.length)))]
      : weightedPick(tiersToUse);

  return {
    id: `${pickedGroup.group}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    slotType,
    group: pickedGroup.group,
    label: pickedGroup.label,
    tier: tierPicked.tier,
    weight: pickedGroup.weight,
    minIlvl: tierPicked.minIlvl,
    format: () => tierPicked.text,
    tags: pickedGroup.tags,
    ...(opts?.desecrated ? { desecrated: true } : {}),
  };
}

function addRandomMod(
  item: SimItemState,
  preferredSide?: 'prefix' | 'suffix',
  desecrated = false
): SimModEntry | null {
  const maxPerSide = item.rarity === 'magic' ? 1 : 3;
  const openP = item.prefixes.length < maxPerSide;
  const openS = item.suffixes.length < maxPerSide;
  if (!openP && !openS) return null;

  const side: 'prefix' | 'suffix' =
    preferredSide === 'prefix' && openP
      ? 'prefix'
      : preferredSide === 'suffix' && openS
        ? 'suffix'
        : openP && openS
          ? Math.random() < 0.5
            ? 'prefix'
            : 'suffix'
          : openP
            ? 'prefix'
            : 'suffix';

  const existing = new Set([...item.prefixes, ...item.suffixes].map((m) => m.group));
  const rolled = rollModFromPool(item.slot, item.ilvl, side, existing, undefined, { desecrated });
  if (!rolled) return null;
  if (side === 'prefix') item.prefixes.push(rolled);
  else item.suffixes.push(rolled);
  return rolled;
}

export interface ApplySimResult {
  item: SimItemState;
  ok: boolean;
  message: string;
}

export function applySimCurrency(
  prev: SimItemState,
  currency: SimCurrencyId
): ApplySimResult {
  const item: SimItemState = {
    ...prev,
    prefixes: prev.prefixes.map((m) => ({ ...m })),
    suffixes: prev.suffixes.map((m) => ({ ...m })),
    history: [...prev.history],
  };

  if (item.corrupted || item.sanctified) {
    return {
      item: prev,
      ok: false,
      message: item.sanctified
        ? 'El ítem está Sanctified (bloqueado): no admite más currency.'
        : 'El ítem está Corrupted: no admite más currency.',
    };
  }

  // Omens prime the next orb
  if (
    currency === 'Omen of Sinistral Erasure' ||
    currency === 'Omen of Dextral Erasure' ||
    currency === 'Omen of Light' ||
    currency === 'Omen of Sanctification'
  ) {
    item.activeOmen = currency;
    const msg = `Omen activado: ${currency} (se consumirá en el próximo paso).`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === "Artificer's Orb") {
    const maxSockets = item.slot === 'body' || item.slot === 'weapon1' ? 2 : 1;
    if (item.sockets >= maxSockets) {
      return { item: prev, ok: false, message: `Ya tienes el máximo de ${maxSockets} hueco(s).` };
    }
    item.sockets += 1;
    const msg = `Artificer's Orb: añadido hueco (${item.sockets}/${maxSockets}).`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Orb of Transmutation') {
    if (item.rarity !== 'normal') {
      return { item: prev, ok: false, message: 'Solo funciona sobre base Normal.' };
    }
    item.rarity = 'magic';
    const mod = addRandomMod(item);
    const msg = `Transmutation → Mágico (${mod ? mod.format() : 'sin mod'}).`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Orb of Augmentation') {
    if (item.rarity !== 'magic') {
      return { item: prev, ok: false, message: 'Solo funciona sobre ítems Mágicos.' };
    }
    if (item.prefixes.length + item.suffixes.length >= 2) {
      return { item: prev, ok: false, message: 'Un ítem Mágico solo admite 1P/1S.' };
    }
    const mod = addRandomMod(item);
    const msg = `Augmentation: añadido ${mod ? mod.format() : 'ningún mod'}.`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Regal Orb') {
    if (item.rarity !== 'magic') {
      return { item: prev, ok: false, message: 'Solo funciona sobre ítems Mágicos.' };
    }
    item.rarity = 'rare';
    const mod = addRandomMod(item);
    const msg = `Regal → Raro (${mod ? mod.format() : 'sin mod'}).`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  const essenceSpec = ESSENCE_TARGET_GROUP[currency];
  if (essenceSpec) {
    if (item.rarity !== 'magic') {
      return {
        item: prev,
        ok: false,
        message: 'En PoE2, Greater Essence sube de Mágico → Raro.',
      };
    }
    const def = SIM_MOD_POOL.find((p) => p.group === essenceSpec.group);
    if (!def || (def.slots !== 'all' && !def.slots.includes(item.slot))) {
      return {
        item: prev,
        ok: false,
        message: `${currency} no aplica a este slot.`,
      };
    }
    const existing = new Set([...item.prefixes, ...item.suffixes].map((m) => m.group));
    item.rarity = 'rare';
    if (existing.has(def.group)) {
      return { item: prev, ok: false, message: `El ítem ya tiene ${def.label}.` };
    }
    const rolled = rollModFromPool(item.slot, item.ilvl, def.slotType, existing, def.group, {
      minTierBias: 1,
    });
    if (rolled) {
      if (def.slotType === 'prefix') item.prefixes.push(rolled);
      else item.suffixes.push(rolled);
    }
    const msg = `${currency} → Raro garantizando ${rolled ? rolled.format() : def.label}.`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Exalted Orb') {
    if (item.rarity !== 'rare') {
      return { item: prev, ok: false, message: 'Solo funciona sobre ítems Raros.' };
    }
    const mod = addRandomMod(item);
    if (!mod) {
      return { item: prev, ok: false, message: 'Ítem lleno (3P/3S).' };
    }
    const msg = `Exalted: añadido T${mod.tier} ${mod.format()}.`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Chaos Orb') {
    if (item.rarity !== 'rare') {
      return { item: prev, ok: false, message: 'Solo funciona sobre ítems Raros.' };
    }
    let pool: Array<{ side: 'prefix' | 'suffix'; idx: number }> = [];
    const omen = item.activeOmen;
    const allowPrefix = omen !== 'Omen of Dextral Erasure';
    const allowSuffix = omen !== 'Omen of Sinistral Erasure';

    if (allowPrefix) {
      item.prefixes.forEach((m, idx) => {
        if (!m.fractured) pool.push({ side: 'prefix', idx });
      });
    }
    if (allowSuffix) {
      item.suffixes.forEach((m, idx) => {
        if (!m.fractured) pool.push({ side: 'suffix', idx });
      });
    }
    if (pool.length === 0) {
      return { item: prev, ok: false, message: 'No hay afijos no fracturados para sustituir.' };
    }
    const victim = pool[Math.floor(Math.random() * pool.length)];
    const removed =
      victim.side === 'prefix'
        ? item.prefixes.splice(victim.idx, 1)[0]
        : item.suffixes.splice(victim.idx, 1)[0];
    const added = addRandomMod(item, victim.side);
    if (omen === 'Omen of Sinistral Erasure' || omen === 'Omen of Dextral Erasure') {
      item.activeOmen = null;
    }
    const msg = `Chaos${omen ? ` (${omen})` : ''}: fuera "${removed.format()}" → entra "${added ? added.format() : 'ninguno'}".`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Orb of Annulment') {
    const omen = item.activeOmen;
    if (omen === 'Omen of Light') {
      const pIdx = item.prefixes.findIndex((m) => m.desecrated && !m.fractured);
      const sIdx = item.suffixes.findIndex((m) => m.desecrated && !m.fractured);
      if (pIdx === -1 && sIdx === -1) {
        return { item: prev, ok: false, message: 'No hay ningún mod Desecrated para limpiar con Omen of Light.' };
      }
      const removed =
        pIdx !== -1 ? item.prefixes.splice(pIdx, 1)[0] : item.suffixes.splice(sIdx, 1)[0];
      item.activeOmen = null;
      const msg = `Annulment + Omen of Light: limpiado Desecrated "${removed.format()}".`;
      item.history.unshift(msg);
      return { item, ok: true, message: msg };
    }

    const pool: Array<{ side: 'prefix' | 'suffix'; idx: number }> = [];
    item.prefixes.forEach((m, idx) => {
      if (!m.fractured) pool.push({ side: 'prefix', idx });
    });
    item.suffixes.forEach((m, idx) => {
      if (!m.fractured) pool.push({ side: 'suffix', idx });
    });
    if (pool.length === 0) {
      return { item: prev, ok: false, message: 'No hay afijos eliminables.' };
    }
    const victim = pool[Math.floor(Math.random() * pool.length)];
    const removed =
      victim.side === 'prefix'
        ? item.prefixes.splice(victim.idx, 1)[0]
        : item.suffixes.splice(victim.idx, 1)[0];
    const msg = `Annulment: eliminado "${removed.format()}".`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Preserved Collarbone' || currency === 'Preserved Jawbone' || currency === 'Preserved Rib') {
    if (item.rarity !== 'rare') {
      return { item: prev, ok: false, message: 'La Desecration requiere un ítem Raro.' };
    }
    const mod = addRandomMod(item, undefined, true);
    if (!mod) {
      return { item: prev, ok: false, message: 'No hay huecos libres para Desecrated mod.' };
    }
    const msg = `${currency} (Well of Souls): añadido Desecrated "${mod.format()}".`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Fracturing Orb') {
    if (item.rarity !== 'rare') {
      return { item: prev, ok: false, message: 'Fracturing Orb requiere un ítem Raro.' };
    }
    const all = [...item.prefixes, ...item.suffixes];
    if (all.some((m) => m.fractured)) {
      return { item: prev, ok: false, message: 'El ítem ya tiene un mod Fractured.' };
    }
    if (all.length < 4) {
      return { item: prev, ok: false, message: 'En PoE2 necesitas al menos 4 afijos para fracturar.' };
    }
    const target = all[Math.floor(Math.random() * all.length)];
    target.fractured = true;
    const msg = `Fracturing Orb: bloqueado "${target.format()}" (T${target.tier})!`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Divine Orb') {
    if (item.activeOmen === 'Omen of Sanctification') {
      item.sanctified = true;
      item.activeOmen = null;
      const mult = (0.78 + Math.random() * 0.44).toFixed(2);
      const msg = `Divine + Omen of Sanctification: multiplicador ${mult}x (ítem Sanctified y bloqueado).`;
      item.history.unshift(msg);
      return { item, ok: true, message: msg };
    }
    const msg = 'Divine Orb: rerolleados valores numéricos dentro de cada tier.';
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  if (currency === 'Vaal Orb') {
    item.corrupted = true;
    const roll = Math.random();
    let outcome = 'Sin cambio (solo Corrupted).';
    if (roll < 0.25) outcome = '¡Añadido un hueco extra o implícito corrupto!';
    else if (roll < 0.5) outcome = 'Brick: afijos re-tirados aleatoriamente.';
    else if (roll < 0.75) outcome = 'Valores potenciados ligeramente.';
    const msg = `Vaal Orb: ${outcome}`;
    item.history.unshift(msg);
    return { item, ok: true, message: msg };
  }

  return { item: prev, ok: false, message: `Currency no soportada: ${currency}` };
}

export interface MonteCarloSummary {
  trials: number;
  successes: number;
  successRatePct: number;
  avgCostEx: number;
  p50CostEx: number;
  p90CostEx: number;
  avgSteps: number;
  avgCurrencyUsed: Array<{ name: SimCurrencyId; avgQty: number; avgEx: number }>;
}

/**
 * Runs 100 fast automated PoE2 crafting simulations from a fresh Normal base
 * trying to hit all `targetGroups` using Transmute -> Augment -> Essence/Regal -> Exalt -> Chaos.
 */
export function runMonteCarloCraftingSim(params: {
  slot: EquipmentSlot;
  baseType: string;
  ilvl: number;
  targetGroups: string[];
  maxStepsPerTrial?: number;
  trials?: number;
  essenceCurrency?: SimCurrencyId | null;
  prices?: Partial<Record<SimCurrencyId, number>>;
}): MonteCarloSummary {
  const trials = params.trials ?? 100;
  const maxSteps = params.maxStepsPerTrial ?? 14;
  const prices: Record<SimCurrencyId, number> = {
    ...DEFAULT_CURRENCY_EXALTED_PRICES,
    ...(params.prices ?? {}),
  };

  const costs: number[] = [];
  const totalUsed: Partial<Record<SimCurrencyId, number>> = {};
  let successes = 0;
  let totalSteps = 0;

  const hasTargets = (item: SimItemState) => {
    const groups = new Set([...item.prefixes, ...item.suffixes].map((m) => m.group));
    return params.targetGroups.every((g) => groups.has(g));
  };

  for (let t = 0; t < trials; t += 1) {
    let item = createInitialSimItem(params.slot, params.baseType, params.ilvl);
    let cost = 0;
    let steps = 0;

    const spend = (cur: SimCurrencyId) => {
      const r = applySimCurrency(item, cur);
      if (!r.ok) return false;
      item = r.item;
      cost += prices[cur] ?? 1;
      totalUsed[cur] = (totalUsed[cur] ?? 0) + 1;
      steps += 1;
      return true;
    };

    spend('Orb of Transmutation');
    spend('Orb of Augmentation');
    if (params.essenceCurrency && ESSENCE_TARGET_GROUP[params.essenceCurrency]) {
      const ok = spend(params.essenceCurrency);
      if (!ok) spend('Regal Orb');
    } else {
      spend('Regal Orb');
    }

    while (!hasTargets(item) && steps < maxSteps) {
      if (item.prefixes.length + item.suffixes.length < 6) {
        if (!spend('Exalted Orb')) break;
      } else {
        if (!spend('Chaos Orb')) break;
      }
    }

    if (hasTargets(item)) successes += 1;
    costs.push(cost);
    totalSteps += steps;
  }

  costs.sort((a, b) => a - b);
  const avgCostEx = costs.reduce((s, c) => s + c, 0) / Math.max(1, costs.length);
  const p50 = costs[Math.floor(costs.length * 0.5)] ?? 0;
  const p90 = costs[Math.floor(costs.length * 0.9)] ?? 0;

  const avgCurrencyUsed = Object.entries(totalUsed)
    .map(([name, qty]) => {
      const id = name as SimCurrencyId;
      const avgQty = (qty ?? 0) / trials;
      return { name: id, avgQty: Number(avgQty.toFixed(2)), avgEx: Number((avgQty * (prices[id] ?? 1)).toFixed(2)) };
    })
    .sort((a, b) => b.avgEx - a.avgEx);

  return {
    trials,
    successes,
    successRatePct: Math.round((successes / trials) * 100),
    avgCostEx: Number(avgCostEx.toFixed(1)),
    p50CostEx: Number(p50.toFixed(1)),
    p90CostEx: Number(p90.toFixed(1)),
    avgSteps: Number((totalSteps / trials).toFixed(1)),
    avgCurrencyUsed,
  };
}
