import fs from 'fs';
import type { AffixDefinition, BaseItemDefinition, CharacterBuild } from '../../src/types';
import { getDatabase, resolveDataFile } from './database';

export function seedDatabase(): void {
  const db = getDatabase();

  const baseItemsCount = (
    db.prepare('SELECT COUNT(*) as count FROM base_items').get() as { count: number }
  ).count;

  if (baseItemsCount === 0) {
    const baseItemsPath = resolveDataFile('base-items.json');
    const baseItems = JSON.parse(
      fs.readFileSync(baseItemsPath, 'utf-8')
    ) as BaseItemDefinition[];

    const insertBase = db.prepare(`
      INSERT OR IGNORE INTO base_items (id, name, slot, item_class, required_level, implicit_text, tags_json)
      VALUES (@id, @name, @slot, @itemClass, @requiredLevel, @implicitText, @tagsJson)
    `);

    const insertManyBases = db.transaction((items: BaseItemDefinition[]) => {
      for (const item of items) {
        insertBase.run({
          id: item.id,
          name: item.name,
          slot: item.slot,
          itemClass: item.itemClass,
          requiredLevel: item.requiredLevel,
          implicitText: item.implicitText ?? null,
          tagsJson: JSON.stringify(item.tags ?? []),
        });
      }
    });

    insertManyBases(baseItems);
  }

  const affixesCount = (
    db.prepare('SELECT COUNT(*) as count FROM affixes').get() as { count: number }
  ).count;

  if (affixesCount === 0) {
    const affixesPath = resolveDataFile('affixes-poe2.json');
    const affixes = JSON.parse(
      fs.readFileSync(affixesPath, 'utf-8')
    ) as AffixDefinition[];

    const insertAffix = db.prepare(`
      INSERT OR IGNORE INTO affixes (
        id, affix_group, type, tier, min_ilvl, weight,
        tags_json, applicable_slots_json, stat_key, min_val, max_val
      )
      VALUES (
        @id, @group, @type, @tier, @minIlvl, @weight,
        @tagsJson, @applicableSlotsJson, @statKey, @minVal, @maxVal
      )
    `);

    const insertManyAffixes = db.transaction((rows: AffixDefinition[]) => {
      for (const affix of rows) {
        insertAffix.run({
          id: affix.id,
          group: affix.group,
          type: affix.type,
          tier: affix.tier,
          minIlvl: affix.minIlvl,
          weight: affix.weight,
          tagsJson: JSON.stringify(affix.tags ?? []),
          applicableSlotsJson: JSON.stringify(affix.applicableSlots ?? []),
          statKey: affix.statKey,
          minVal: affix.minVal,
          maxVal: affix.maxVal,
        });
      }
    });

    insertManyAffixes(affixes);
  }

  const buildsCount = (
    db.prepare('SELECT COUNT(*) as count FROM builds').get() as { count: number }
  ).count;

  if (buildsCount === 0) {
    const samplePath = resolveDataFile('sample-build.json');
    const sampleBuild = JSON.parse(
      fs.readFileSync(samplePath, 'utf-8')
    ) as CharacterBuild;

    db.prepare(`
      INSERT OR IGNORE INTO builds (id, name, class, ascendancy, level, data_json)
      VALUES (@id, @name, @class, @ascendancy, @level, @dataJson)
    `).run({
      id: sampleBuild.id,
      name: sampleBuild.name,
      class: sampleBuild.class,
      ascendancy: sampleBuild.ascendancy ?? null,
      level: sampleBuild.level,
      dataJson: JSON.stringify(sampleBuild),
    });
  }
}
