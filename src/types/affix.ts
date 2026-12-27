import type { EquipmentSlot } from './build';

export type AffixType = 'prefix' | 'suffix';

export interface AffixDefinition {
  id: string;
  group: string;
  type: AffixType;
  tier: number;
  minIlvl: number;
  weight: number;
  tags: string[];
  applicableSlots: EquipmentSlot[];
  statKey: string;
  minVal: number;
  maxVal: number;
}
