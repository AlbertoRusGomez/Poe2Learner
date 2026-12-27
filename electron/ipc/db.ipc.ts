import { ipcMain } from 'electron';
import type {
  AffixDefinition,
  BaseItemDefinition,
  EquipmentSlot,
  IpcResult,
} from '../../src/types';
import { getDatabase } from '../db/database';

interface BaseItemRow {
  id: string;
  name: string;
  slot: EquipmentSlot;
  item_class: string;
  required_level: number;
  implicit_text: string | null;
  tags_json: string;
}

interface AffixRow {
  id: string;
  affix_group: string;
  type: 'prefix' | 'suffix';
  tier: number;
  min_ilvl: number;
  weight: number;
  tags_json: string;
  applicable_slots_json: string;
  stat_key: string;
  min_val: number;
  max_val: number;
}

export function registerDbIpcHandlers(): void {
  ipcMain.handle(
    'db:getBaseItems',
    (_event, slot?: EquipmentSlot): IpcResult<BaseItemDefinition[]> => {
      try {
        const db = getDatabase();
        const rows = (
          slot
            ? db.prepare('SELECT * FROM base_items WHERE slot = ? ORDER BY required_level DESC').all(slot)
            : db.prepare('SELECT * FROM base_items ORDER BY slot, required_level DESC').all()
        ) as BaseItemRow[];

        const mapped: BaseItemDefinition[] = rows.map((row) => ({
          id: row.id,
          name: row.name,
          slot: row.slot,
          itemClass: row.item_class,
          requiredLevel: row.required_level,
          implicitText: row.implicit_text ?? undefined,
          tags: JSON.parse(row.tags_json) as string[],
        }));

        return { ok: true, data: mapped };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to query base items',
        };
      }
    }
  );

  ipcMain.handle(
    'db:getAffixes',
    (_event, slot?: EquipmentSlot): IpcResult<AffixDefinition[]> => {
      try {
        const db = getDatabase();
        const rows = db.prepare('SELECT * FROM affixes ORDER BY tier ASC').all() as AffixRow[];

        const mapped: AffixDefinition[] = rows
          .map((row) => ({
            id: row.id,
            group: row.affix_group,
            type: row.type,
            tier: row.tier,
            minIlvl: row.min_ilvl,
            weight: row.weight,
            tags: JSON.parse(row.tags_json) as string[],
            applicableSlots: JSON.parse(row.applicable_slots_json) as EquipmentSlot[],
            statKey: row.stat_key,
            minVal: row.min_val,
            maxVal: row.max_val,
          }))
          .filter((affix) => !slot || affix.applicableSlots.includes(slot));

        return { ok: true, data: mapped };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to query affixes',
        };
      }
    }
  );

  ipcMain.handle(
    'db:getStatsCount',
    (): IpcResult<{ builds: number; baseItems: number; affixes: number }> => {
      try {
        const db = getDatabase();
        const builds = (
          db.prepare('SELECT COUNT(*) as count FROM builds').get() as { count: number }
        ).count;
        const baseItems = (
          db.prepare('SELECT COUNT(*) as count FROM base_items').get() as { count: number }
        ).count;
        const affixes = (
          db.prepare('SELECT COUNT(*) as count FROM affixes').get() as { count: number }
        ).count;

        return { ok: true, data: { builds, baseItems, affixes } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to get database counts',
        };
      }
    }
  );
}
