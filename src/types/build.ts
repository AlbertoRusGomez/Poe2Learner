import type { EquippedItem, ItemRarity } from './item';

export type AttributeChoice = 'str' | 'dex' | 'int';

export type JewelRadiusSize = 'Small' | 'Medium' | 'Large' | 'Very Large';

export interface SocketedJewel {
  name: string;
  rarity: ItemRarity;
  baseType?: string;
  stats: string[];
  flavourText?: string;
  radius?: JewelRadiusSize;
  /** True only when the jewel allows allocating passives without connecting them to the main tree. */
  enablesDisconnected?: boolean;
  /** Optional target node ID (e.g. a Keystone for "From Nothing"). */
  targetNodeId?: number;
}

export interface WeaponSetEquipment {
  weapon1?: EquippedItem | null;
  weapon2?: EquippedItem | null;
}

export type ActiveWeaponSet = 1 | 2 | 3;

export interface CharacterBuild {
  id: string;
  name: string;
  class: string;
  ascendancy?: string;
  level: number;
  passiveTree: {
    allocatedNodeIds: number[];
    weaponSet1NodeIds?: number[];
    weaponSet2NodeIds?: number[];
    attributeSelections?: Record<number, AttributeChoice>;
    jewels?: Record<number, SocketedJewel>;
    masterySelections?: Record<number, number>;
  };
  equipment: Record<EquipmentSlot, EquippedItem | null>;
  /** Optional alternate weapon loadouts (`SET II`, and `SET III` for ascendancies like Duelist). */
  weaponSets?: {
    set2?: WeaponSetEquipment;
    set3?: WeaponSetEquipment;
  };
  skills: SkillGroup[];
  computedStats: CharacterStats;
}

export type EquipmentSlot =
  | 'weapon1'
  | 'weapon2'
  | 'helm'
  | 'body'
  | 'gloves'
  | 'boots'
  | 'belt'
  | 'amulet'
  | 'ring1'
  | 'ring2';

export const EQUIPMENT_SLOTS: readonly EquipmentSlot[] = [
  'weapon1',
  'weapon2',
  'helm',
  'body',
  'gloves',
  'boots',
  'belt',
  'amulet',
  'ring1',
  'ring2',
] as const;

export interface SkillGroup {
  name: string;
  level: number;
  /** Optional gem quality percentage (0–20) when included in the build import. */
  quality?: number;
  icon?: string;
  supports: string[];
  supportIcons?: Record<string, string>;
  /** Real or imported per-skill DPS when available (e.g. from PoB2 Headless or build import). */
  dps?: number;
  dpsSource?: 'pob2' | 'imported' | 'estimated';
  /** Set when this skill is innately granted by an equipped item rather than a socketed gem. */
  grantedBySlot?: EquipmentSlot;
  grantedByItem?: string;
  /** True when the skill is a Spirit / persistent reservation gem. */
  isSpiritSkill?: boolean;
}

export interface ResistanceStat {
  current: number;
  overcap: number;
}

export interface CharacterStats {
  life: number;
  energyShield: number;
  mana: number;
  armour: number;
  evasion: number;
  resistances: {
    fire: ResistanceStat;
    cold: ResistanceStat;
    lightning: ResistanceStat;
    chaos: ResistanceStat;
  };
  dpsEstimate: number;
  /** Optional extended numeric statistics imported from PoB2 `<PlayerStat>` entries. */
  extendedStats?: Record<string, number>;
}

export interface SavedBuildSummary {
  id: string;
  name: string;
  class: string;
  ascendancy?: string;
  level: number;
  updatedAt: string;
}
