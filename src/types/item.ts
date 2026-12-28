import type { EquipmentSlot } from './build';

export type ItemRarity = 'normal' | 'magic' | 'rare' | 'unique';

export interface ItemMod {
  id: string;
  text: string;
  statKey: string;
  tier: number;
  value: number;
  tags: string[];
}

export interface SocketedRune {
  name: string;
  icon?: string;
  effect?: string;
}

export interface EquippedItem {
  id: string;
  name: string;
  baseType: string;
  rarity: ItemRarity;
  ilvl: number;
  slot: EquipmentSlot;
  icon?: string;
  maxRuneSockets?: number;
  runes?: SocketedRune[];
  /** Base or implicit Spirit provided by the item (e.g. sceptre base or header). */
  spirit?: number;
  /** Innate skills granted while this item is equipped. */
  grantedSkills?: string[];
  implicits: ItemMod[];
  prefixes: ItemMod[];
  suffixes: ItemMod[];
}

export interface BaseItemDefinition {
  id: string;
  name: string;
  slot: EquipmentSlot;
  itemClass: string;
  requiredLevel: number;
  implicitText?: string;
  tags: string[];
}
