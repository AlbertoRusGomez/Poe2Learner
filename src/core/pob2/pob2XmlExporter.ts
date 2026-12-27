import type { ActiveWeaponSet, CharacterBuild, EquipmentSlot } from '../../types/build';
import type { EquippedItem } from '../../types/item';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const SLOT_TO_POB2: Record<EquipmentSlot, string> = {
  weapon1: 'Weapon 1',
  weapon2: 'Weapon 2',
  helm: 'Helmet',
  body: 'Body Armour',
  gloves: 'Gloves',
  boots: 'Boots',
  amulet: 'Amulet',
  ring1: 'Ring 1',
  ring2: 'Ring 2',
  belt: 'Belt',
};

function formatItemBlock(item: EquippedItem): string {
  const lines: string[] = [
    `Rarity: ${item.rarity.toUpperCase()}`,
    item.name,
    item.baseType,
    `Item Level: ${item.ilvl}`,
    `Implicits: ${item.implicits.length}`,
  ];
  for (const imp of item.implicits) {
    lines.push(imp.text);
  }
  for (const mod of [...item.prefixes, ...item.suffixes]) {
    lines.push(mod.text);
  }
  return lines.join('\n');
}

const NON_DAMAGE_SKILL_RE =
  /\b(herald of|blink|cast on|wind dancer|ghost dance|charge infusion|combat frenzy|grim feast|scavenged plating|lingering illusion|withering presence|berserk|overwhelming presence|time of need|clarity|precision|vitality|determination|grace|discipline|aura|banner|portal|war banner|temporal chains|despair|flammability|frostbite|conductivity|mark|sigil|curse|rallying cry|seismic cry|infernal cry|parry)\b/i;

function pickPrimaryDamageSkillIndex(skills: CharacterBuild['skills']): number {
  let bestIdx = 0;
  let bestScore = -1;
  skills.forEach((skill, idx) => {
    if (NON_DAMAGE_SKILL_RE.test(skill.name)) return;
    const score = skill.supports.length * 100 + skill.level * 5 + (skill.quality ?? 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

/**
 * Exports a `CharacterBuild` into PoB2-compatible XML with `mainSocketGroup`
 * automatically pointing to the primary damaging skill (never a Mark/Aura).
 */
export function exportBuildToPoB2Xml(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet = 1
): string {
  const equip: Record<EquipmentSlot, EquippedItem | null> =
    weaponSet === 1
      ? build.equipment
      : {
          ...build.equipment,
          weapon1:
            (weaponSet === 2 ? build.weaponSets?.set2?.weapon1 : build.weaponSets?.set3?.weapon1) ??
            null,
          weapon2:
            (weaponSet === 2 ? build.weaponSets?.set2?.weapon2 : build.weaponSets?.set3?.weapon2) ??
            null,
        };

  const itemEntries: string[] = [];
  const slotEntries: string[] = [];
  let itemId = 1;

  for (const slot of Object.keys(SLOT_TO_POB2) as EquipmentSlot[]) {
    const item = equip[slot];
    if (!item) continue;
    itemEntries.push(
      `    <Item id="${itemId}">\n${escapeXml(formatItemBlock(item))}\n    </Item>`
    );
    slotEntries.push(`      <Slot name="${SLOT_TO_POB2[slot]}" itemId="${itemId}"/>`);
    itemId += 1;
  }

  // Deduplicate skills by name so copied XML stays clean
  const dedupedMap = new Map<string, CharacterBuild['skills'][number]>();
  for (const skill of build.skills) {
    const key = skill.name.trim().toLowerCase();
    const existing = dedupedMap.get(key);
    if (
      !existing ||
      skill.supports.length * 100 + skill.level * 5 + (skill.quality ?? 0) >
        existing.supports.length * 100 + existing.level * 5 + (existing.quality ?? 0)
    ) {
      dedupedMap.set(key, skill);
    }
  }
  const uniqueSkills = Array.from(dedupedMap.values());
  const mainSkillIdx = pickPrimaryDamageSkillIndex(uniqueSkills);
  const mainSocketGroup = mainSkillIdx + 1;

  const skillEntries = uniqueSkills.map((skill, idx) => {
    const isMain = idx === mainSkillIdx;
    const gems = [
      `      <Gem nameSpec="${escapeXml(skill.name)}" level="${skill.level}" quality="${skill.quality ?? 0}" enabled="true" count="1"/>`,
      ...skill.supports.map(
        (sup) =>
          `      <Gem nameSpec="${escapeXml(sup)}" level="20" quality="0" enabled="true" count="1"/>`
      ),
    ];
    return `    <Skill slot="" enabled="true" label="" mainActiveSkill="1" mainActiveSkillCalcs="1"${
      isMain ? ' includeInFullDPS="true"' : ''
    }>\n${gems.join('\n')}\n    </Skill><!-- idx:${idx} -->`;
  });

  const nodesStr = build.passiveTree.allocatedNodeIds.join(',');
  const className = escapeXml(build.class || 'Shadow');
  const ascName = escapeXml(build.ascendancy || '');

  return `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
  <Build level="${build.level}" className="${className}" ascendClassName="${ascName}" mainSocketGroup="${mainSocketGroup}">
  </Build>
  <Tree activeSpec="1">
    <Spec title="Default" nodes="${nodesStr}"/>
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
${skillEntries.join('\n')}
    </SkillSet>
  </Skills>
  <Items activeItemSet="1">
${itemEntries.join('\n')}
    <ItemSet id="1">
${slotEntries.join('\n')}
    </ItemSet>
  </Items>
  <Config/>
</PathOfBuilding>`;
}
