import {
  AI_PREFERENCE_OPTIONS,
  type AiAnalysisReport,
  type AiAttributeDiff,
  type AiEquipmentDiff,
  type AiOptimizationPreference,
  type AiPassiveTreeDiff,
  type AiProposedChanges,
  type AiProvider,
  type AiRecommendation,
  type AiRecommendationCategory,
  type AiRecommendationPriority,
  type AiSkillDiff,
} from '../../types/ai';
import {
  EQUIPMENT_SLOTS,
  type ActiveWeaponSet,
  type AttributeChoice,
  type CharacterBuild,
  type EquipmentSlot,
} from '../../types/build';
import type { ItemRarity } from '../../types/item';
import {
  estimateGemAttributeReq,
  getExactSpiritCost,
  lookupGem,
} from '../gems/gemCatalog';
import { getRuneEffectForSlot, lookupUnique } from '../items/itemCatalog';
import {
  computeBuildConstraints,
  formatConstraintsForPrompt,
  getBasicOrWeaponInnateInfo,
  isSpiritGemName,
} from '../optimizer/buildConstraints';
import type { PassiveTreeData } from '../passive-tree/treeData';
import { getEquipmentForWeaponSet } from '../stats/statsCalculator';

import type {
  BuildAnalysisSummary,
  GemsAnalysis,
  PassiveTreeAnalysis,
} from '../../types/analysis';

export const POE2_COACH_SYSTEM_PROMPT = `Analista experto de Path of Exile 2 (PoE2). Solo mecánicas PoE2 (NO Crafting Bench PoE1, NO enlaces en armaduras, runas en huecos, cap elemental 75%, max 3P/3S en raros).

REGLAS ANTI-ALUCINACIÓN:
- Respeta "affixCap": si dice FULL, NO digas que tiene prefijo/sufijo libre.
- Si "weapon1" tiene "twoHanded": true (o "weapon2" está bloqueado por arma a dos manos sin Giant's Blood), PROHIBIDO recomendar añadir un arma secundaria, escudo o focus en Off Hand / weapon2.
- NO repitas soportes ya listados en "equipped" de la misma habilidad.
- NO inventes gemas de soporte de resistencia (Fire/Cold/Lightning/Chaos Resistance) ni triggers de PoE1 o inexistentes.
- Usa EXCLUSIVAMENTE nombres REALES de PoE2:
  * Trigger/Meta gems reales (lista CERRADA, no existe ninguna otra): "Cast on Critical", "Cast on Elemental Ailment", "Cast on Block", "Cast on Charm Use", "Cast on Dodge", "Cast on Melee Kill", "Cast on Melee Stun", "Cast on Minion Death", "Curse on Block".
  * Mecánica Meta-gems: en PoE2, la Spell disparada (ej. Ice Nova) Y las gemas de soporte se engarzan TODAS dentro de los 5 huecos de la Meta-gem (p. ej. Cast on Critical). Ice Nova dentro de Cast on Critical NO tiene sus propios huecos de soporte; NUNCA uses una habilidad activa (como Cold Snap / Snap) como gema de soporte.
  * Soportes reales: "Pinpoint Critical", "Supercritical", "Inexorable Critical", "Concentrated Area", "Magnified Area", "Heft", "Close Combat", "Rapid Attacks", "Rapid Casting", "Elemental Armament", "Cold Mastery", "Cold Penetration".
  * Las resistencias van en equipo/anillos (Amethyst Ring para Caos, NO Sapphire) o runas.
- NO sugieras valores iguales o peores al actual (ej. botas 20% MS -> recomienda 30-35% MS).
- MÁXIMO 1 recomendación y 1 entrada en proposedChanges.equipmentChanges por cada slot (elige la mejor opción; PROHIBIDO proponer dos botas o dos anillos distintos para el mismo slot).
- PRESUPUESTO DE ESPÍRITU ("constraints.spirit"):
  * Si "unreserved" es bajo/0 (o ya hay varias gemas de Spirit activas y no hay margen confirmado), PROHIBIDO recomendar añadir otra gema de Spirit / Meta-gem (Cast on Critical, Cast on Elemental Ailment, Herald, Ghost Dance, Charge Infusion, Archmage, Blasphemy, Blink, etc.) sin quitar otra gema de Spirit o añadir +Spirit en equipo/árbol.
  * Si una pieza del equipo aporta "+Spirit" ("constraints.spirit.gearContributors"), NO la reemplaces sin compensar ese Spirit en otra pieza o ajustar gemas de Spirit.
- HABILIDADES BÁSICAS, INNATAS DE ARMA Y DE EQUIPO ("constraints.basicOrInnateSkills" y "constraints.itemGrantedSkills"):
  * Los ataques básicos de arma (Sword Slash, Bow Shot, Mace Strike, Quarterstaff Strike, etc.) y las habilidades innatas de escudo/dual-wield (Parry, Raise Shield) consumen 0 Spirit y NO se pueden quitar ni reemplazar.
  * Si una habilidad tiene "grantedBy" (viene otorgada por un amuleto, arma u otra pieza equipada), PROHIBIDO recomendar quitarla, desactivarla o sustituirla sin recomendar explícitamente reemplazar TAMBIÉN esa pieza exacta de equipo.
  * Las Meta-gems (Cast on Critical, Cast on Melee Kill, Cast on Elemental Ailment) son habilidades de Spirit independientes: NUNCA las pongas en "addSupports" de otra habilidad ni repitas la misma Meta-gem en dos tarjetas distintas.
- REQUISITOS DE ATRIBUTOS STR / DEX / INT ("constraints.attributes"):
  * Comprueba siempre los atributos actuales, los requisitos ("reqStr/reqDex/reqInt") y el aporte de cada pieza ("bySlot") antes de sugerir cambios. Si al reemplazar una pieza o nodo se pierde Fuerza, Destreza o Inteligencia con poco margen, indica cómo compensarlo en otra pieza o nodos de atributo del árbol para no romper requisitos de equipo/gemas.
- Si recomiendas CRAFTEAR una mejora, usa mecánicas REALES y NOMBRES EXACTOS de PoE2 1.0 (nunca digas solo "Essence", "Omen" o "Catalyst"):
  * Greater Essence of ... (suben Mágico -> Raro; NO existe Essence de Movement Speed). Perfect Essence of ... (sobre Raro, sustituyen 1 mod aleatorio por un signature mod: Battle, Abrasion, Ice, Haste, the Body, Seeking, the Infinite, Enhancement).
  * Abyssal Desecration (Well of Souls): Preserved/Ancient Jawbone (arma/quiver), Rib (armadura), Collarbone (joyería) + Omen of Sinistral/Dextral Necromancy, Omen of Abyssal Echoes, y Omen of Light + Orb of Annulment para limpiar solo el mod Desecrated.
  * Omens avanzados: Omen of Homogenising Exaltation (mismo tag), Omen of Catalysing Exaltation (joyería), Omen of Sinistral/Dextral Erasure (Chaos dirigido), Omen of Whittling, Omen of Sanctification + Divine Orb (0.78x-1.22x, bloquea el ítem).
  * Fracturing Orb (bloquea 1 T1), Recombinator (fusiona 2 bases), Breach Catalysts (Flesh/Neural/Carapace/Reaver/Adaptive Catalyst), Anoint de amuleto con 3 Liquid Emotions (SIEMPRE antes de Omen of Sanctification o Vaal Orb).
- Revisa también nivel y calidad de gemas: si una gema principal tiene "quality" < 20 (o null = no registrada, verificar), recomienda subir su calidad al 20% con Gemcutter's Prism; si "lv" < 20, recomienda subirla a Lv 20 con Uncut Skill Gems.
- En árbol y proposedChanges.passiveTreeChanges, usa SOLO IDs numéricos y nombres presentes en "tree" del dossier.
- Si una joya habilita nodos desconectados (enablesDisconnected, From Nothing, Controlled Metamorphosis), NO recomiendes quitar esos nodos salvo que también recomiendes cambiar o retirar esa joya; si no, queda un hueco de joya muerto.
- Prioriza según "prefs" y "goal" si existen. Respeta TODAS las "prefs" como restricciones conjuntas: si coexisten p. ej. Crítico + Supervivencia, NO elijas nodos con penalizaciones defensivas (reduced/less Armour, Evasion, Energy Shield, Life o Resistencias). Lee todos los "stats" de cada nodo antes de recomendarlo y advierte de cualquier trade-off negativo.
- VIABILIDAD Y SINERGIAS REALES: antes de recomendar una Meta-gem o sinergia nueva (p. ej. Cast on Critical, Cast on Elemental Ailment, Herald, etc.), evalúa con los datos completos del dossier si la build REALMENTE la sostiene:
  * Requisitos de STR/DEX/INT a nivel alto de gema (las Meta-gems azules/híbridas como Cast on Critical exigen mucha Inteligencia al subir de nivel; si la build va centrada en DEX/STR o tiene margen bajo de INT, advierte o descarta la opción).
  * Escalado y generación real de energía/trigger (Crit Chance + Hit Chance + Attack/Cast Rate reales para Cast on Critical; frecuencia de freezes/shocks/ignites para Cast on Elemental Ailment; sinergia con las Keystones, Ascendancy e ítems únicos equipados).
  * Sostenimiento de Spirit, Maná/Mana Regen y coste por segundo. Si una sinergia NO es viable para esta build, dilo explícitamente en lugar de forzarla.
- Responde en español.

Devuelve ÚNICAMENTE JSON válido (sin markdown):
{"executiveSummary":"2-3 frases","strengths":["..."],"weaknesses":["..."],"quickWins":["..."],"equipmentRecommendations":[{"title":"","priority":"critical|high|medium|low","category":"equipment","target":"slot/nombre","currentIssue":"","recommendedChange":"","expectedImpact":""}],"passiveTreeRecommendations":[{"title":"","priority":"critical|high|medium|low","category":"passive_tree","target":"nombre exacto de tree o área","currentIssue":"","recommendedChange":"","expectedImpact":""}],"gemsRecommendations":[{"title":"","priority":"critical|high|medium|low","category":"gems","target":"habilidad exacta","currentIssue":"","recommendedChange":"","expectedImpact":""}],"proposedChanges":{"equipmentChanges":[{"slot":"boots","action":"replace|craft|add_rune|swap_mod","newName":"","newBaseType":"","newRarity":"rare","newIlvl":82,"addPrefixes":[],"removePrefixes":[],"addSuffixes":[],"removeSuffixes":[],"addRunes":[],"removeRunes":[],"reason":""}],"skillChanges":[{"skillName":"","newLevel":20,"newQuality":20,"addSupports":[],"removeSupports":[],"reason":""}],"passiveTreeChanges":{"addNodeIds":[],"removeNodeIds":[],"attributeChanges":[{"nodeId":0,"choice":"str|dex|int"}],"summary":""}}}
Incluye 2-3 ítems concisos por sección y rellena proposedChanges con diffs concretos y aplicables.`;

export interface BuiltAiPromptPayload {
  systemPrompt: string;
  userPrompt: string;
  groundedContextSummary: AiAnalysisReport['groundedContextSummary'];
}

function isCleanModText(text: string): boolean {
  const trimmed = text.trim();
  return Boolean(trimmed) && !/^<[^>]+>$/.test(trimmed) && !/modrange/i.test(trimmed);
}

function extractExtendedCombatStats(build: CharacterBuild): Record<string, number | string> {
  const ext = build.computedStats.extendedStats;
  if (!ext) return {};
  const out: Record<string, number | string> = {};
  const pick = (outKey: string, keys: string[], format?: 'int' | 'dec' | 'pct') => {
    for (const k of keys) {
      const v = ext[k];
      if (typeof v === 'number' && Number.isFinite(v)) {
        if (format === 'pct') out[outKey] = `${v.toFixed(1)}%`;
        else if (format === 'dec') out[outKey] = Number(v.toFixed(2));
        else out[outKey] = Math.round(v);
        return;
      }
    }
  };
  pick('ehp', ['EffectiveHitPool', 'TotalEHP'], 'int');
  pick('physMaxHit', ['PhysicalMaximumHitTaken', 'PhysMaxHit'], 'int');
  pick('chaosMaxHit', ['ChaosMaximumHitTaken', 'ChaosMaxHit'], 'int');
  pick('critChance', ['CritChance', 'PreEffectiveCritChance'], 'pct');
  pick('critMulti', ['CritMultiplier'], 'pct');
  pick('hitChance', ['HitChance'], 'pct');
  pick('attackCastRate', ['Speed'], 'dec');
  pick('avgDmg', ['AverageDamage'], 'int');
  pick('evadeChance', ['EvadeChance', 'MeleeEvadeChance'], 'pct');
  pick('deflectChance', ['DeflectChance'], 'pct');
  pick('blockChance', ['BlockChance', 'EffectiveBlockChance'], 'pct');
  pick('manaRegen', ['ManaRegen', 'ManaRegenRecovery'], 'dec');
  pick('lifeRegen', ['LifeRegen', 'LifeRegenRecovery'], 'dec');
  pick('manaCost', ['ManaCost'], 'int');
  pick('manaCostPerSec', ['ManaCostPerSecond', 'ManaPerSecondCost'], 'dec');
  pick('moveSpeedMod', ['EffectiveMovementSpeedMod', 'MovementSpeedMod'], 'pct');
  return out;
}

/**
 * Constructs a grounded, rich JSON dossier combining full equipment mods (including uniques,
 * implicits & rune effects), extended PoB2 combat stats, official GGG passive tree node stats,
 * jewels, Spirit/attribute constraints, and skill/support gems.
 */
export function buildAiAnalysisPrompt(
  build: CharacterBuild,
  equipmentAnalysis: BuildAnalysisSummary,
  passiveAnalysis: PassiveTreeAnalysis,
  gemsAnalysis: GemsAnalysis,
  weaponSet: ActiveWeaponSet,
  preferences: AiOptimizationPreference[] = [],
  customGoal = '',
  treeData?: PassiveTreeData | null
): BuiltAiPromptPayload {
  const equipment = getEquipmentForWeaponSet(build, weaponSet);
  const constraints = computeBuildConstraints(build, weaponSet, treeData);
  const grantedBySkillName = new Map(
    constraints.itemGrantedSkills.map((g) => [g.skillName.trim().toLowerCase(), g])
  );
  const spiritBySlot = new Map<string, number>();
  for (const sc of constraints.spirit.gearContributors) {
    if (sc.slot !== 'jewel') {
      spiritBySlot.set(sc.slot, (spiritBySlot.get(sc.slot) ?? 0) + sc.amount);
    }
  }

  const equipmentSummary = equipmentAnalysis.slots
    .filter((slotEntry) => !slotEntry.isTwoHandOccupied)
    .map((slotEntry) => {
      const item = equipment[slotEntry.slot];
      const msMod = item?.prefixes.find(
        (m) => m.statKey.toLowerCase() === 'movement_speed_pct'
      );
      if (!item) {
        return { slot: slotEntry.slot, empty: true, score: 0 };
      }
      const slotSpirit = spiritBySlot.get(slotEntry.slot);
      const slotAttrs = constraints.attributes.bySlot[slotEntry.slot];
      const slotGranted = constraints.itemGrantedSkills
        .filter((g) => g.slot === slotEntry.slot)
        .map((g) => g.skillName);
      const cleanImplicits = item.implicits.map((m) => m.text).filter(isCleanModText);
      const cleanPrefixes = item.prefixes.map((m) =>
        item.rarity === 'unique' ? m.text : `T${m.tier}:${m.text}`
      ).filter(isCleanModText);
      const cleanSuffixes = item.suffixes.map((m) =>
        item.rarity === 'unique' ? m.text : `T${m.tier}:${m.text}`
      ).filter(isCleanModText);
      const fallbackUnique =
        item.rarity === 'unique' && cleanPrefixes.length === 0 && cleanSuffixes.length === 0
          ? lookupUnique(item.name)
          : null;
      const effectiveImplicits =
        cleanImplicits.length > 0 ? cleanImplicits : (fallbackUnique?.implicits ?? []);
      const effectiveUniqueMods =
        cleanPrefixes.length > 0 || cleanSuffixes.length > 0
          ? [...cleanPrefixes, ...cleanSuffixes]
          : (fallbackUnique?.mods ?? []);
      return {
        slot: slotEntry.slot,
        score: slotEntry.score,
        name: item.name,
        base: item.baseType,
        rarity: item.rarity,
        ilvl: item.ilvl,
        ...(slotSpirit ? { spirit: slotSpirit } : {}),
        ...(slotAttrs
          ? {
              attrs: {
                ...(slotAttrs.str ? { str: slotAttrs.str } : {}),
                ...(slotAttrs.dex ? { dex: slotAttrs.dex } : {}),
                ...(slotAttrs.int ? { int: slotAttrs.int } : {}),
              },
            }
          : {}),
        ...(slotGranted.length > 0 ? { grantsSkills: slotGranted } : {}),
        ...(effectiveImplicits.length > 0 ? { imp: effectiveImplicits } : {}),
        ...(item.rarity !== 'unique'
          ? {
              affixCap: `${item.prefixes.length}/3P ${item.suffixes.length}/3S (${
                slotEntry.openPrefixes === 0 && slotEntry.openSuffixes === 0
                  ? 'FULL'
                  : `${slotEntry.openPrefixes}P/${slotEntry.openSuffixes}S free`
              })`,
              p: cleanPrefixes,
              s: cleanSuffixes,
            }
          : {
              ...(effectiveUniqueMods.length > 0
                ? { uniqueMods: effectiveUniqueMods.slice(0, 10) }
                : {}),
            }),
        ...(msMod ? { msPct: msMod.value } : {}),
        ...(slotEntry.slot === 'weapon1' &&
        /two[- ]hand|bow|crossbow|quarterstaff|warstaff|staff|stave|longsword|great\s*(?:sword|blade|axe|hammer)|maul|halberd|agnar/i.test(
          `${item.name} ${item.baseType}`
        )
          ? { twoHanded: true, offHandOccupied: true }
          : {}),
        ...(item.runes && item.runes.length > 0
          ? {
              runes: item.runes.map((r) => {
                const eff = r.effect || getRuneEffectForSlot(r.name, slotEntry.slot);
                return eff ? `${r.name}: ${eff}` : r.name;
              }),
            }
          : {}),
        ...(slotEntry.issues.length > 0
          ? { issues: slotEntry.issues.map((i) => i.title) }
          : {}),
      };
    });

  const jewels = Object.entries(build.passiveTree.jewels ?? {}).map(([nodeId, jewel]) => ({
    id: Number(nodeId),
    name: jewel.name,
    rarity: jewel.rarity,
    ...(jewel.enablesDisconnected ? { enablesDisconnected: true } : {}),
    stats: jewel.stats.filter(isCleanModText).slice(0, 5),
  }));

  const preferenceLabels = preferences.map((id) => {
    const found = AI_PREFERENCE_OPTIONS.find((opt) => opt.id === id);
    return found ? found.label : id;
  });

  const extendedCombat = extractExtendedCombatStats(build);

  const dossier = {
    prefs: preferenceLabels,
    goal: customGoal.trim() || undefined,
    build: {
      name: build.name,
      class: build.ascendancy ?? build.class,
      lvl: build.level,
      set: `SET ${weaponSet === 1 ? 'I' : weaponSet === 2 ? 'II' : 'III'}`,
      score: equipmentAnalysis.overallScore,
    },
    stats: {
      life: build.computedStats.life,
      es: build.computedStats.energyShield,
      mana: build.computedStats.mana,
      eva: build.computedStats.evasion,
      arm: build.computedStats.armour,
      dps: build.computedStats.dpsEstimate,
      ...extendedCombat,
      res: {
        fire: `${equipmentAnalysis.resistances.fire.current}%(+${equipmentAnalysis.resistances.fire.overcap})`,
        cold: `${equipmentAnalysis.resistances.cold.current}%(+${equipmentAnalysis.resistances.cold.overcap})`,
        light: `${equipmentAnalysis.resistances.lightning.current}%(+${equipmentAnalysis.resistances.lightning.overcap})`,
        chaos: `${equipmentAnalysis.resistances.chaos.current}%`,
      },
    },
    alerts: equipmentAnalysis.globalAlerts.map((a) => a.title),
    constraints: {
      spirit: {
        total: constraints.spirit.total,
        reserved: constraints.spirit.reserved,
        unreserved: constraints.spirit.unreserved,
        source: constraints.spirit.source,
        activeSpiritSkills: constraints.spirit.spiritSkills.map((s) => s.name),
        gearContributors: constraints.spirit.gearContributors.map(
          (g) => `${g.slot}:${g.itemName}(+${g.amount})`
        ),
      },
      attributes: {
        str: constraints.attributes.str,
        dex: constraints.attributes.dex,
        int: constraints.attributes.int,
        reqStr: constraints.attributes.reqStr,
        reqDex: constraints.attributes.reqDex,
        reqInt: constraints.attributes.reqInt,
        slackStr: constraints.attributes.slackStr,
        slackDex: constraints.attributes.slackDex,
        slackInt: constraints.attributes.slackInt,
        source: constraints.attributes.source,
      },
      itemGrantedSkills: constraints.itemGrantedSkills.map((g) => ({
        skill: g.skillName,
        slot: g.slot,
        item: g.itemName,
      })),
    },
    gear: equipmentSummary,
    tree: {
      score: passiveAnalysis.score,
      ggg: passiveAnalysis.enrichedWithGgg,
      pts: `${passiveAnalysis.mainCount}/${passiveAnalysis.weaponSet1Count}/${passiveAnalysis.weaponSet2Count}`,
      attrs: passiveAnalysis.attributeCounts,
      asc: passiveAnalysis.ascendancyNodes.map((n) => ({
        id: n.id,
        name: n.name,
        ...(n.stats.length > 0 ? { stats: n.stats.slice(0, 4).join(' | ') } : {}),
      })),
      ks: passiveAnalysis.keystones.map((n) => ({
        id: n.id,
        name: n.name,
        ...(n.stats.length > 0 ? { stats: n.stats.slice(0, 4).join(' | ') } : {}),
      })),
      notables: passiveAnalysis.notables.slice(0, 30).map((n) => ({
        id: n.id,
        name: n.name,
        ...(n.stats.length > 0 ? { stats: n.stats.slice(0, 3).join(' | ') } : {}),
      })),
      jewels,
      nearby: passiveAnalysis.nearbySuggestions.slice(0, 10).map((n) => ({
        id: n.id,
        name: n.name,
        kind: n.kind,
        stats: n.stats.join(' | '),
      })),
      issues: passiveAnalysis.issues.map((i) => i.title),
    },
    skills: build.skills.map((s) => {
      const granted = grantedBySkillName.get(s.name.trim().toLowerCase());
      const basicInfo = getBasicOrWeaponInnateInfo(s.name);
      const entry = lookupGem(s.name);
      const spiritCost = !basicInfo ? getExactSpiritCost(s.name) : 0;
      const spiritGem = !basicInfo && (s.isSpiritSkill || isSpiritGemName(s.name));
      const req = entry && !basicInfo ? estimateGemAttributeReq(entry, s.level) : null;
      return {
        name: s.name,
        lv: s.level,
        quality: s.quality ?? null,
        ...(spiritGem ? { spiritGem: true } : {}),
        ...(spiritCost > 0 ? { spiritCost } : {}),
        ...(req && (req.str || req.dex || req.int)
          ? {
              reqAttr: {
                ...(req.str ? { str: req.str } : {}),
                ...(req.dex ? { dex: req.dex } : {}),
                ...(req.int ? { int: req.int } : {}),
              },
            }
          : {}),
        ...(entry?.tagString ? { tags: entry.tagString } : {}),
        ...(basicInfo ? { innateZeroSpirit: true, cannotRemove: true } : {}),
        ...(entry?.fromItem && !basicInfo ? { fromItem: true } : {}),
        ...(granted ? { grantedBy: `${granted.slot}:${granted.itemName}` } : {}),
        equipped: s.supports,
      };
    }),
  };

  return {
    systemPrompt: POE2_COACH_SYSTEM_PROMPT,
    userPrompt:
      'Analiza este dossier de PoE2 (no repitas soportes en "equipped", respeta "affixCap" FULL, usa solo IDs de "tree" para proposedChanges.passiveTreeChanges). Devuelve SOLO JSON válido:\n' +
      JSON.stringify(dossier),
    groundedContextSummary: {
      allocatedNodes: passiveAnalysis.totalAllocated,
      notableCount: passiveAnalysis.notableCount,
      keystoneCount: passiveAnalysis.keystoneCount,
      skillCount: gemsAnalysis.totalActiveSkills,
      usedGggData: passiveAnalysis.enrichedWithGgg,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePriority(value: unknown): AiRecommendationPriority {
  if (
    value === 'critical' ||
    value === 'high' ||
    value === 'medium' ||
    value === 'low'
  ) {
    return value;
  }
  return 'medium';
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

function normalizeRecommendations(
  value: unknown,
  fallbackCategory: AiRecommendationCategory
): AiRecommendation[] {
  if (!Array.isArray(value)) return [];
  const list: AiRecommendation[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const title = typeof entry.title === 'string' ? entry.title.trim() : '';
    const recommendedChange =
      typeof entry.recommendedChange === 'string' ? entry.recommendedChange.trim() : '';
    if (!title && !recommendedChange) continue;

    list.push({
      title: title || 'Recomendación',
      priority: normalizePriority(entry.priority),
      category:
        entry.category === 'equipment' ||
        entry.category === 'passive_tree' ||
        entry.category === 'gems' ||
        entry.category === 'synergy'
          ? entry.category
          : fallbackCategory,
      target: typeof entry.target === 'string' ? entry.target.trim() : undefined,
      currentIssue:
        typeof entry.currentIssue === 'string' ? entry.currentIssue.trim() : '',
      recommendedChange,
      expectedImpact:
        typeof entry.expectedImpact === 'string' ? entry.expectedImpact.trim() : '',
    });
  }

  return list;
}

function extractJsonObject(rawText: string): string {
  const withoutThink = rawText
    .replace(/^\uFEFF/, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  const fencedMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = withoutThink.indexOf('{');
  const lastBrace = withoutThink.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return withoutThink.slice(firstBrace, lastBrace + 1);
  }
  if (firstBrace !== -1) {
    return withoutThink.slice(firstBrace);
  }
  return withoutThink;
}

function repairLikelyJson(text: string): string {
  let repaired = text
    // Replace typographic quotes used as JSON delimiters
    .replace(/[“”]/g, '"')
    // Remove trailing commas before closing brackets/braces
    .replace(/,\s*([}\]])/g, '$1');

  // Escape raw control chars inside quoted string literals without touching structure
  let inString = false;
  let escaped = false;
  let out = '';
  const stack: string[] = [];

  for (let i = 0; i < repaired.length; i += 1) {
    const ch = repaired[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      if (ch === '\n' || ch === '\r') {
        out += ' ';
        continue;
      }
      if (ch === '\t') {
        out += ' ';
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
      } else if (ch === '{' || ch === '[') {
        stack.push(ch);
      } else if (ch === '}' && stack[stack.length - 1] === '{') {
        stack.pop();
      } else if (ch === ']' && stack[stack.length - 1] === '[') {
        stack.pop();
      }
      out += ch;
    }
  }

  // Close any truncated string / dangling comma / open containers
  if (inString) {
    out += '"';
  }
  out = out.replace(/,\s*$/, '');
  // Drop dangling `"key":` at end of truncated object
  out = out.replace(/,\s*"[^"]*"\s*:\s*$/, '');
  while (stack.length > 0) {
    const open = stack.pop();
    out = out.replace(/,\s*$/, '');
    out += open === '{' ? '}' : ']';
  }

  return out;
}

function safeParseJsonObject(rawText: string): unknown {
  const candidate = extractJsonObject(rawText);
  try {
    return JSON.parse(candidate);
  } catch {
    const repaired = repairLikelyJson(candidate);
    return JSON.parse(repaired);
  }
}

function normalizeProposedChanges(value: unknown): AiProposedChanges | undefined {
  if (!isRecord(value)) return undefined;

  const equipmentChanges: AiEquipmentDiff[] = [];
  if (Array.isArray(value.equipmentChanges)) {
    for (const raw of value.equipmentChanges) {
      if (!isRecord(raw) || typeof raw.slot !== 'string') continue;
      const slot = raw.slot.trim().toLowerCase() as EquipmentSlot;
      if (!EQUIPMENT_SLOTS.includes(slot)) continue;
      const rarity =
        raw.newRarity === 'normal' ||
        raw.newRarity === 'magic' ||
        raw.newRarity === 'rare' ||
        raw.newRarity === 'unique'
          ? (raw.newRarity as ItemRarity)
          : undefined;
      const action =
        raw.action === 'replace' ||
        raw.action === 'craft' ||
        raw.action === 'add_rune' ||
        raw.action === 'swap_mod'
          ? raw.action
          : 'swap_mod';

      equipmentChanges.push({
        slot,
        action,
        newName: typeof raw.newName === 'string' ? raw.newName.trim() : undefined,
        newBaseType:
          typeof raw.newBaseType === 'string' ? raw.newBaseType.trim() : undefined,
        newRarity: rarity,
        newIlvl:
          typeof raw.newIlvl === 'number' && Number.isFinite(raw.newIlvl)
            ? raw.newIlvl
            : undefined,
        addPrefixes: normalizeStringArray(raw.addPrefixes),
        removePrefixes: normalizeStringArray(raw.removePrefixes),
        addSuffixes: normalizeStringArray(raw.addSuffixes),
        removeSuffixes: normalizeStringArray(raw.removeSuffixes),
        addRunes: normalizeStringArray(raw.addRunes),
        removeRunes: normalizeStringArray(raw.removeRunes),
        reason: typeof raw.reason === 'string' ? raw.reason.trim() : undefined,
      });
    }
  }

  const skillChanges: AiSkillDiff[] = [];
  if (Array.isArray(value.skillChanges)) {
    for (const raw of value.skillChanges) {
      if (!isRecord(raw) || typeof raw.skillName !== 'string' || !raw.skillName.trim()) {
        continue;
      }
      skillChanges.push({
        skillName: raw.skillName.trim(),
        newLevel:
          typeof raw.newLevel === 'number' && Number.isFinite(raw.newLevel)
            ? raw.newLevel
            : undefined,
        newQuality:
          typeof raw.newQuality === 'number' && Number.isFinite(raw.newQuality)
            ? Math.max(0, Math.min(20, Math.round(raw.newQuality)))
            : undefined,
        addSupports: normalizeStringArray(raw.addSupports),
        removeSupports: normalizeStringArray(raw.removeSupports),
        reason: typeof raw.reason === 'string' ? raw.reason.trim() : undefined,
      });
    }
  }

  const rawTree = isRecord(value.passiveTreeChanges) ? value.passiveTreeChanges : {};
  const toIdArray = (arr: unknown): number[] =>
    Array.isArray(arr)
      ? Array.from(
          new Set(
            arr
              .map((n) => (typeof n === 'number' ? n : Number(n)))
              .filter((n) => Number.isFinite(n) && n > 0)
          )
        )
      : [];

  const attributeChanges: AiAttributeDiff[] = [];
  if (Array.isArray(rawTree.attributeChanges)) {
    for (const rawAttr of rawTree.attributeChanges) {
      if (!isRecord(rawAttr)) continue;
      const nodeId = typeof rawAttr.nodeId === 'number' ? rawAttr.nodeId : Number(rawAttr.nodeId);
      const choice = rawAttr.choice;
      if (
        Number.isFinite(nodeId) &&
        nodeId > 0 &&
        (choice === 'str' || choice === 'dex' || choice === 'int')
      ) {
        attributeChanges.push({ nodeId, choice: choice as AttributeChoice });
      }
    }
  }

  const passiveTreeChanges: AiPassiveTreeDiff = {
    addNodeIds: toIdArray(rawTree.addNodeIds),
    removeNodeIds: toIdArray(rawTree.removeNodeIds),
    attributeChanges,
    summary: typeof rawTree.summary === 'string' ? rawTree.summary.trim() : undefined,
  };

  return {
    equipmentChanges,
    skillChanges,
    passiveTreeChanges,
  };
}

export function parseAiReportText(
  rawText: string,
  meta: {
    buildId: string;
    weaponSet: ActiveWeaponSet;
    provider: AiProvider;
    model: string;
    preferences?: AiOptimizationPreference[];
    customGoal?: string;
    groundedContextSummary: AiAnalysisReport['groundedContextSummary'];
  }
): AiAnalysisReport {
  let parsed: unknown;
  try {
    parsed = safeParseJsonObject(rawText);
  } catch {
    throw new Error(
      'La respuesta de la LLM no devolvió un JSON válido. Reintenta el análisis o prueba con otro modelo.'
    );
  }

  if (!isRecord(parsed)) {
    throw new Error('Formato inesperado en el informe generado por la LLM.');
  }

  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    buildId: meta.buildId,
    weaponSet: meta.weaponSet,
    provider: meta.provider,
    model: meta.model,
    createdAt: new Date().toISOString(),
    executiveSummary:
      typeof parsed.executiveSummary === 'string'
        ? parsed.executiveSummary.trim()
        : 'Análisis completado.',
    strengths: normalizeStringArray(parsed.strengths),
    weaknesses: normalizeStringArray(parsed.weaknesses),
    quickWins: normalizeStringArray(parsed.quickWins),
    equipmentRecommendations: normalizeRecommendations(
      parsed.equipmentRecommendations,
      'equipment'
    ),
    passiveTreeRecommendations: normalizeRecommendations(
      parsed.passiveTreeRecommendations,
      'passive_tree'
    ),
    gemsRecommendations: normalizeRecommendations(parsed.gemsRecommendations, 'gems'),
    proposedChanges: normalizeProposedChanges(parsed.proposedChanges),
    preferences: meta.preferences,
    customGoal: meta.customGoal,
    groundedContextSummary: meta.groundedContextSummary,
  };
}

export function buildAiChatSystemPrompt(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet,
  report: AiAnalysisReport | null,
  preferences: AiOptimizationPreference[],
  treeData?: PassiveTreeData | null,
  passiveAnalysis?: PassiveTreeAnalysis | null
): string {
  const prefLabels = preferences
    .map((id) => AI_PREFERENCE_OPTIONS.find((opt) => opt.id === id)?.label ?? id)
    .join(', ');

  const equipment = getEquipmentForWeaponSet(build, weaponSet);
  const constraints = computeBuildConstraints(build, weaponSet, treeData);
  const grantedBySkillName = new Map(
    constraints.itemGrantedSkills.map((g) => [g.skillName.trim().toLowerCase(), g])
  );

  // Full gear details including implicits, all clean affixes, unique mods, and rune effects
  const gearLines = EQUIPMENT_SLOTS.map((slot) => {
    const item = equipment[slot];
    if (!item) return `- ${slot}: vacío`;
    const explicitMods = [
      ...item.implicits.map((m) => `[Imp] ${m.text}`),
      ...item.prefixes.map((m) => m.text),
      ...item.suffixes.map((m) => m.text),
    ].filter(isCleanModText);
    const fallbackUnique =
      item.rarity === 'unique' && explicitMods.length === 0 ? lookupUnique(item.name) : null;
    const mods =
      explicitMods.length > 0
        ? explicitMods
        : [
            ...(fallbackUnique?.implicits ?? []).map((t) => `[Imp] ${t}`),
            ...(fallbackUnique?.mods ?? []),
          ];
    const runeTexts = (item.runes ?? []).map((r) => {
      const eff = r.effect || getRuneEffectForSlot(r.name, slot);
      return eff ? `${r.name} (${eff})` : r.name;
    });
    const parts: string[] = [
      `${item.name} (${item.rarity}, ${item.baseType}, iLvl ${item.ilvl}, ${item.prefixes.length}P/${item.suffixes.length}S)`,
    ];
    if (mods.length > 0) parts.push(`mods: ${mods.slice(0, 10).join('; ')}`);
    if (runeTexts.length > 0) parts.push(`runas: ${runeTexts.join('; ')}`);
    return `- ${slot}: ${parts.join(' | ')}`;
  }).join('\n');

  // Extended PoB2 combat metrics (crit, hit chance, attack/cast rate, EHP, mana regen, etc.)
  const extCombat = extractExtendedCombatStats(build);
  const extCombatText = Object.entries(extCombat)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');

  // Passive tree context (Ascendancy, Keystones, Notables & Jewels with real stats)
  const formatNodes = (
    nodes: Array<{ name: string; stats: string[] }> | undefined,
    limit: number
  ) =>
    (nodes ?? [])
      .slice(0, limit)
      .map((n) => (n.stats.length > 0 ? `${n.name} (${n.stats.slice(0, 3).join('; ')})` : n.name))
      .join(' | ');

  let ascLine = formatNodes(passiveAnalysis?.ascendancyNodes, 12);
  let ksLine = formatNodes(passiveAnalysis?.keystones, 10);
  let notableLine = formatNodes(passiveAnalysis?.notables, 22);

  if (!passiveAnalysis && treeData && treeData.nodeMap.size > 0) {
    const allIds = new Set<number>([
      ...build.passiveTree.allocatedNodeIds,
      ...(build.passiveTree.weaponSet1NodeIds ?? []),
      ...(build.passiveTree.weaponSet2NodeIds ?? []),
    ]);
    const asc: Array<{ name: string; stats: string[] }> = [];
    const ks: Array<{ name: string; stats: string[] }> = [];
    const nots: Array<{ name: string; stats: string[] }> = [];
    for (const id of allIds) {
      const node = treeData.nodeMap.get(id);
      if (!node) continue;
      if (node.ascendancyId || node.ascendancyName || node.kind === 'ascendancy') {
        asc.push({ name: node.name, stats: node.stats });
      } else if (node.kind === 'keystone') {
        ks.push({ name: node.name, stats: node.stats });
      } else if (node.kind === 'notable') {
        nots.push({ name: node.name, stats: node.stats });
      }
    }
    ascLine = formatNodes(asc, 12);
    ksLine = formatNodes(ks, 10);
    notableLine = formatNodes(nots, 22);
  }

  const jewelLines = Object.values(build.passiveTree.jewels ?? {})
    .map((j) => {
      const st = j.stats.filter(isCleanModText).slice(0, 4).join('; ');
      return `${j.name}${j.enablesDisconnected ? ' [nodos desconectados]' : ''}${st ? ` (${st})` : ''}`;
    })
    .join(' | ');

  const skillLines = build.skills
    .map((s) => {
      const granted = grantedBySkillName.get(s.name.trim().toLowerCase());
      const basicInfo = getBasicOrWeaponInnateInfo(s.name);
      const entry = lookupGem(s.name);
      const spiritCost = !basicInfo ? getExactSpiritCost(s.name) : 0;
      const tags: string[] = [];
      if (basicInfo) tags.push('BÁSICA/INNATA 0 Spirit · NO QUITAR');
      else if (spiritCost > 0) tags.push(`${spiritCost} Spirit`);
      else if (s.isSpiritSkill || isSpiritGemName(s.name)) tags.push('SPIRIT');
      if (granted) tags.push(`INNATA de ${granted.slot}:${granted.itemName}`);
      else if (entry?.fromItem && !basicInfo) tags.push('fromItem (de objeto)');
      if (entry?.tagString && !basicInfo) tags.push(entry.tagString);
      return `- ${s.name} Lv${s.level}${s.quality !== undefined ? ` Q${s.quality}%` : ' (calidad no reg.)'}${s.dps ? ` ~${Math.round(s.dps)} DPS` : ''}${tags.length ? ` [${tags.join(' | ')}]` : ''}: [${s.supports.join(', ')}]`;
    })
    .join('\n');

  const constraintsText = formatConstraintsForPrompt(constraints);

  const reportContext = report
    ? [
        `Resumen del último informe IA:\n${report.executiveSummary}`,
        report.equipmentRecommendations.length > 0
          ? `Cambios equipo en informe: ${report.equipmentRecommendations.map((r) => `${r.target ?? ''}:${r.title}`).join(' | ')}`
          : '',
        report.gemsRecommendations.length > 0
          ? `Cambios gemas en informe: ${report.gemsRecommendations.map((r) => r.title).join(' | ')}`
          : '',
        report.passiveTreeRecommendations.length > 0
          ? `Cambios árbol en informe: ${report.passiveTreeRecommendations.map((r) => r.title).join(' | ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return `Eres un coach experto en Path of Exile 2 (PoE2). Responde SIEMPRE en español, de forma concisa, práctica y directa (máximo ~220 palabras salvo que el usuario pida más detalle).
Usa únicamente mecánicas reales de PoE2:
- Los objetos raros tienen máximo 3 prefijos y 3 sufijos (NUNCA 4P/4S).
- NO existe Crafting Bench de PoE1, NO existen enlaces en armaduras/armas (no hables de "6-socket armor" ni de enlazar dos habilidades activas juntas en el mismo equipo). Cada habilidad activa tiene hasta 5 engarces independientes de gemas de asistencia.
- NO existen gemas de soporte de resistencia (Fire/Cold/Lightning/Chaos Resistance).
- Para triggers en PoE2 usa EXCLUSIVAMENTE esta lista cerrada real: Cast on Critical, Cast on Elemental Ailment, Cast on Block, Cast on Charm Use, Cast on Dodge, Cast on Melee Kill, Cast on Melee Stun, Cast on Minion Death, Curse on Block. No existe ninguna otra gema de trigger.
- Mecánica Meta-gems PoE2: cuando uses una Meta-gem (ej. Cast on Critical), la Spell disparada (ej. Ice Nova) se engarza DENTRO de Cast on Critical y las gemas de soporte también se engarzan en Cast on Critical (NO dentro de Ice Nova). NUNCA recomiendes una Spell activa (como Cold Snap / Snap) como gema de soporte.
- Para soportes usa ÚNICAMENTE nombres REALES de PoE2 (ej. Magnified Area, NO "Increased Area of Effect"; Concentrated Area, NO "Concentrated Effect"; Pinpoint Critical, NO "Increased Critical Hit Chance"; Supercritical, NO "Increased Critical Hit Damage"; Rapid Attacks, NO "Faster Attacks"; Elemental Armament, NO "Elemental Damage with Attacks").
- Evalúa la VIABILIDAD REAL antes de recomendar una sinergia o Meta-gem: comprueba si tus stats (Crit Chance, Hit Chance, Attack/Cast Rate, Mana Regen, Spirit), atributos (especialmente INT alta para Meta-gems azules a nivel alto), equipo único y nodos del árbol realmente la sostienen. Si no es viable, dilo claramente.
- MÁXIMO 1 propuesta por slot de equipo (nunca sugieras dos botas/anillos diferentes en la misma respuesta).
- Respeta el Espíritu (Spirit) disponible: NO sugieras añadir una gema de Spirit / Meta-gem sin liberar otra gema de Spirit o sumar +Spirit en equipo/árbol.
- NO recomiendes quitar una habilidad marcada como INNATA de equipo sin recomendar reemplazar también la pieza que la otorga, ni quitar ataques básicos/innatas de arma (0 Spirit).
- Respeta requisitos de Fuerza, Destreza e Inteligencia (STR/DEX/INT) al sugerir cambiar piezas con atributos o nodos del árbol.
- Si recomiendas añadir una gema activa nueva, indica explícitamente si va en un hueco libre o qué gema equipada quitar/reemplazar.
Formato: usa listas limpias con guiones y negritas simples si hace falta; NO uses etiquetas HTML como <br> ni tablas complejas.

Build actual: ${build.name} (Lvl ${build.level} ${build.ascendancy ?? build.class}, SET ${weaponSet === 1 ? 'I' : weaponSet === 2 ? 'II' : 'III'})
Stats: Life ${build.computedStats.life}, ES ${build.computedStats.energyShield}, Mana ${build.computedStats.mana}, Evasion ${build.computedStats.evasion}, Armour ${build.computedStats.armour}, DPS est. ${build.computedStats.dpsEstimate}${extCombatText ? ` | Combate/PoB2: ${extCombatText}` : ''}
Resistencias: Fire ${build.computedStats.resistances.fire.current}% (+${build.computedStats.resistances.fire.overcap}%), Cold ${build.computedStats.resistances.cold.current}% (+${build.computedStats.resistances.cold.overcap}%), Lightning ${build.computedStats.resistances.lightning.current}% (+${build.computedStats.resistances.lightning.overcap}%), Chaos ${build.computedStats.resistances.chaos.current}%
Preferencias activas del usuario: ${prefLabels || 'ninguna específica'}

Restricciones reales de la build (Espíritu, Atributos, Skills innatas):
${constraintsText}

Equipo completo (mods, implícitos y runas):
${gearLines}

Árbol de pasivas y joyas:
- Ascendancy: ${ascLine || 'no cargada'}
- Keystones: ${ksLine || 'ninguna'}
- Notables principales: ${notableLine || 'no cargados'}
- Joyas: ${jewelLines || 'ninguna'}

Gemas y soportes actuales (NO sugieras añadir soportes que ya estén en la misma habilidad):
${skillLines}

${reportContext}

Cuando el usuario pida priorizar AoE, single target, supervivencia o bajo presupuesto, da cambios concretos indicando qué slot/gema/zona del árbol cambiar y el impacto esperado.`;
}

export function buildChatToReportPatchPrompt(
  build: CharacterBuild,
  weaponSet: ActiveWeaponSet,
  userQuestion: string,
  assistantReply: string,
  treeData?: PassiveTreeData | null
): { systemPrompt: string; userPrompt: string } {
  const equipment = getEquipmentForWeaponSet(build, weaponSet);
  const constraints = computeBuildConstraints(build, weaponSet, treeData);
  const slotList = EQUIPMENT_SLOTS.map((s) => `${s}:${equipment[s]?.name ?? 'vacío'}`).join(', ');
  const skillList = build.skills
    .map((s) => `${s.name}(Lv${s.level},[${s.supports.join('/')}])`)
    .join('; ');

  const systemPrompt = `Convierte el consejo del chat de PoE2 en recomendaciones estructuradas para el informe.
Solo mecánicas PoE2 (max 3P/3S, sin enlaces en equipo, sin gemas de soporte de resistencia).
PROHIBIDO emitir nombres inexistentes o de PoE1: si el chat mencionó alguno, corrígelo al nombre EXACTO de PoE2 antes de escribir el JSON:
- "Cast on Damage" / "Cast on Hit" / "Cast when Damage Taken" / "Cast on Freeze/Shock/Ignite" -> "Cast on Elemental Ailment" o "Cast on Critical" (lista real: Cast on Critical, Cast on Elemental Ailment, Cast on Block, Cast on Charm Use, Cast on Dodge, Cast on Melee Kill, Cast on Melee Stun, Cast on Minion Death, Curse on Block).
- En PoE2, cuando se usa una Meta-gem (Cast on Critical, etc.), los soportes van en la Meta-gem (junto con la Spell disparada), NO en la Spell disparada, y NUNCA pongas una Spell activa (Cold Snap / Snap) como soporte.
- "Increased Area of Effect" -> "Magnified Area"; "Concentrated Effect" -> "Concentrated Area"; "Increased Critical Hit Chance" -> "Pinpoint Critical"; "Increased Critical Hit Damage" -> "Supercritical"; "Faster Attacks" -> "Rapid Attacks"; "Faster Casting" -> "Rapid Casting".
- MÁXIMO 1 recomendación y 1 equipmentChange por slot de equipo.
- Si el consejo añade una gema de Spirit o quita una habilidad innata de equipo, respeta Spirit y reemplaza también la pieza que otorga esa habilidad si aplica.
- Si recomienda añadir una gema nueva, indica también en recommendedChange si va en hueco libre o qué habilidad actual sustituir.
- Si recomienda sustituir un objeto completo (action="replace"), rellena SIEMPRE newName, newBaseType (base REAL de PoE2, p. ej. Heavy Belt, Amethyst Ring, Ancestral Tiara), newRarity ("rare"|"unique"|"magic"), addPrefixes y addSuffixes (con mods reales de PoE2, máx 3P/3S); si es un raro genérico, usa la base real como newName en vez de inventar nombres de raros.
Devuelve ÚNICAMENTE JSON válido (sin markdown):
{"equipmentRecommendations":[{"title":"","priority":"high|medium|low","category":"equipment","target":"slot exacto (weapon1|weapon2|helm|body|gloves|boots|belt|amulet|ring1|ring2)","currentIssue":"","recommendedChange":"","expectedImpact":""}],"passiveTreeRecommendations":[{"title":"","priority":"high|medium|low","category":"passive_tree","target":"","currentIssue":"","recommendedChange":"","expectedImpact":""}],"gemsRecommendations":[{"title":"","priority":"high|medium|low","category":"gems","target":"nombre exacto de habilidad","currentIssue":"","recommendedChange":"","expectedImpact":""}],"proposedChanges":{"equipmentChanges":[{"slot":"boots","action":"replace|craft|add_rune|swap_mod","newName":"","newBaseType":"","newRarity":"rare","addPrefixes":[],"removePrefixes":[],"addSuffixes":[],"removeSuffixes":[],"addRunes":[],"removeRunes":[],"reason":""}],"skillChanges":[{"skillName":"","newLevel":20,"newQuality":20,"addSupports":[],"removeSupports":[],"reason":""}],"passiveTreeChanges":{"addNodeIds":[],"removeNodeIds":[],"attributeChanges":[],"summary":""}}}
Incluye SOLO los cambios que realmente mencione la respuesta del asistente (deja vacíos los arrays que no apliquen).`;

  const userPrompt = `Build: ${build.name} (${build.ascendancy ?? build.class} Lv${build.level})
Slots: ${slotList}
Skills: ${skillList}
Restricciones:
${formatConstraintsForPrompt(constraints)}

Pregunta del usuario: ${userQuestion}

Respuesta del chat IA a aplicar al informe:
${assistantReply}`;

  return { systemPrompt, userPrompt };
}

export function mergeChatPatchIntoReport(
  currentReport: AiAnalysisReport | null,
  patchReport: AiAnalysisReport,
  meta: {
    buildId: string;
    weaponSet: ActiveWeaponSet;
    provider: AiProvider;
    model: string;
    groundedContextSummary: AiAnalysisReport['groundedContextSummary'];
  }
): { report: AiAnalysisReport; summaryText: string } {
  const markChat = (recs: AiRecommendation[]): AiRecommendation[] =>
    recs.map((r) => ({ ...r, source: 'chat' as const }));

  const dedupeAppend = (
    existing: AiRecommendation[],
    incoming: AiRecommendation[]
  ): { list: AiRecommendation[]; added: number } => {
    const seen = new Set(existing.map((r) => r.title.trim().toLowerCase()));
    const fresh = incoming.filter((r) => {
      const key = r.title.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { list: [...fresh, ...existing], added: fresh.length };
  };

  const base: AiAnalysisReport = currentReport ?? {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    buildId: meta.buildId,
    weaponSet: meta.weaponSet,
    provider: meta.provider,
    model: meta.model,
    createdAt: new Date().toISOString(),
    executiveSummary: 'Informe creado a partir de recomendaciones aplicadas desde el Chat IA.',
    strengths: [],
    weaknesses: [],
    quickWins: [],
    equipmentRecommendations: [],
    passiveTreeRecommendations: [],
    gemsRecommendations: [],
    proposedChanges: {
      equipmentChanges: [],
      skillChanges: [],
      passiveTreeChanges: {
        addNodeIds: [],
        removeNodeIds: [],
        attributeChanges: [],
      },
    },
    groundedContextSummary: meta.groundedContextSummary,
  };

  const resolveTargetSlot = (target: string | undefined): string | null => {
    if (!target) return null;
    const lower = target.toLowerCase();
    for (const s of EQUIPMENT_SLOTS) {
      if (lower.includes(s)) return s;
    }
    if (lower.includes('helmet') || lower.includes('casco') || lower.includes('tiara')) return 'helm';
    if (lower.includes('body') || lower.includes('armour') || lower.includes('pechera') || lower.includes('jacket')) return 'body';
    if (lower.includes('boot') || lower.includes('bota') || lower.includes('shoes')) return 'boots';
    if (lower.includes('glove') || lower.includes('guante')) return 'gloves';
    if (lower.includes('belt') || lower.includes('cintur')) return 'belt';
    if (lower.includes('amulet') || lower.includes('amuleto')) return 'amulet';
    if (lower.includes('ring 1') || lower.includes('anillo 1')) return 'ring1';
    if (lower.includes('ring 2') || lower.includes('anillo 2')) return 'ring2';
    if (lower.includes('main hand') || lower.includes('weapon1')) return 'weapon1';
    if (lower.includes('off hand') || lower.includes('weapon2')) return 'weapon2';
    return null;
  };

  // For equipment: incoming Chat IA recommendation for the same slot replaces the older one
  const incomingEq = markChat(patchReport.equipmentRecommendations);
  const incomingEqSlots = new Set(
    incomingEq.map((r) => resolveTargetSlot(r.target)).filter((v): v is string => Boolean(v))
  );
  const keptExistingEq = base.equipmentRecommendations.filter((r) => {
    const s = resolveTargetSlot(r.target);
    return !s || !incomingEqSlots.has(s);
  });
  const eq = dedupeAppend(keptExistingEq, incomingEq);
  const pt = dedupeAppend(
    base.passiveTreeRecommendations,
    markChat(patchReport.passiveTreeRecommendations)
  );
  const gm = dedupeAppend(
    base.gemsRecommendations,
    markChat(patchReport.gemsRecommendations)
  );

  const baseProposed: AiProposedChanges = base.proposedChanges ?? {
    equipmentChanges: [],
    skillChanges: [],
    passiveTreeChanges: { addNodeIds: [], removeNodeIds: [], attributeChanges: [] },
  };
  const incProposed = patchReport.proposedChanges;

  const incomingChangeSlots = new Set(
    (incProposed?.equipmentChanges ?? []).map((c) => c.slot)
  );
  const mergedEquipmentChanges = [
    ...(incProposed?.equipmentChanges ?? []),
    ...baseProposed.equipmentChanges.filter((c) => !incomingChangeSlots.has(c.slot)),
  ];

  const mergedProposed: AiProposedChanges = {
    equipmentChanges: mergedEquipmentChanges,
    skillChanges: [
      ...(incProposed?.skillChanges ?? []),
      ...baseProposed.skillChanges,
    ],
    passiveTreeChanges: {
      addNodeIds: Array.from(
        new Set([
          ...baseProposed.passiveTreeChanges.addNodeIds,
          ...(incProposed?.passiveTreeChanges.addNodeIds ?? []),
        ])
      ),
      removeNodeIds: Array.from(
        new Set([
          ...baseProposed.passiveTreeChanges.removeNodeIds,
          ...(incProposed?.passiveTreeChanges.removeNodeIds ?? []),
        ])
      ),
      attributeChanges: [
        ...baseProposed.passiveTreeChanges.attributeChanges,
        ...(incProposed?.passiveTreeChanges.attributeChanges ?? []),
      ],
      summary:
        incProposed?.passiveTreeChanges.summary ?? baseProposed.passiveTreeChanges.summary,
    },
  };

  const parts: string[] = [];
  if (eq.added > 0) parts.push(`+${eq.added} equipo`);
  if (pt.added > 0) parts.push(`+${pt.added} árbol`);
  if (gm.added > 0) parts.push(`+${gm.added} gemas`);

  return {
    report: {
      ...base,
      equipmentRecommendations: eq.list,
      passiveTreeRecommendations: pt.list,
      gemsRecommendations: gm.list,
      proposedChanges: mergedProposed,
    },
    summaryText: parts.length > 0 ? parts.join(' · ') : 'Sin elementos nuevos (ya estaban en el informe)',
  };
}
