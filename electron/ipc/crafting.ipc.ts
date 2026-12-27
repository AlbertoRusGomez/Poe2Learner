import { ipcMain } from 'electron';
import { generateCraftingPlan } from '../../src/core/crafting/craftingPlanner';
import type {
  AffixDefinition,
  BaseItemDefinition,
  CharacterBuild,
  CraftingPlan,
  EquipmentSlot,
  IpcResult,
} from '../../src/types';
import { getDatabase } from '../db/database';

function loadBasesFromDb(): BaseItemDefinition[] {
  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM base_items').all() as Array<{
    id: string;
    name: string;
    slot: EquipmentSlot;
    item_class: string;
    required_level: number;
    implicit_text: string | null;
    tags_json: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    slot: r.slot,
    itemClass: r.item_class,
    requiredLevel: r.required_level,
    implicitText: r.implicit_text ?? undefined,
    tags: JSON.parse(r.tags_json) as string[],
  }));
}

function loadAffixesFromDb(): AffixDefinition[] {
  const db = getDatabase();
  const rows = db.prepare('SELECT * FROM affixes').all() as Array<{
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
  }>;
  return rows.map((r) => ({
    id: r.id,
    group: r.affix_group,
    type: r.type,
    tier: r.tier,
    minIlvl: r.min_ilvl,
    weight: r.weight,
    tags: JSON.parse(r.tags_json) as string[],
    applicableSlots: JSON.parse(r.applicable_slots_json) as EquipmentSlot[],
    statKey: r.stat_key,
    minVal: r.min_val,
    maxVal: r.max_val,
  }));
}

export function registerCraftingIpcHandlers(): void {
  ipcMain.handle('crafting:ping', (): IpcResult<{ status: string; phase: number }> => {
    return {
      ok: true,
      data: {
        status: 'Crafting engine ready (Phase 3)',
        phase: 3,
      },
    };
  });

  ipcMain.handle(
    'crafting:previewPlaceholder',
    (_event, _slot: EquipmentSlot): IpcResult<CraftingPlan | null> => {
      return { ok: true, data: null };
    }
  );

  ipcMain.handle(
    'crafting:generatePlan',
    (
      _event,
      params: {
        targetSlot: EquipmentSlot;
        baseItemId: string;
        desiredAffixIds: string[];
        chosenIlvl?: number;
        budgetTier?: 'basic' | 'balanced' | 'minmax';
        build?: CharacterBuild | null;
      }
    ): IpcResult<CraftingPlan> => {
      try {
        const bases = loadBasesFromDb();
        const affixes = loadAffixesFromDb();
        const baseItem =
          bases.find((b) => b.id === params.baseItemId) ??
          bases.find((b) => b.slot === params.targetSlot) ??
          bases[0];
        if (!baseItem) {
          return { ok: false, error: 'No base items found in SQLite catalog.' };
        }
        const plan = generateCraftingPlan({
          targetSlot: params.targetSlot,
          baseItem,
          allAffixes: affixes,
          desiredAffixIds: params.desiredAffixIds,
          chosenIlvl: params.chosenIlvl,
          budgetTier: params.budgetTier,
          build: params.build ?? null,
        });
        return { ok: true, data: plan };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to generate crafting plan',
        };
      }
    }
  );
}

