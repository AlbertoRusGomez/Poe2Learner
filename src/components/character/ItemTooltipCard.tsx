import { resolveRuneMeta } from '@/core/items/itemIcons';
import type { EquippedItem, ItemMod, ItemRarity } from '@/types';
import { getDefaultRuneSocketCount, ItemIcon, RuneIcon } from './ItemIcon';

interface ItemTooltipCardProps {
  item: EquippedItem | null;
  slotLabel: string;
}

const RARITY_STYLES: Record<
  ItemRarity,
  { border: string; headerBg: string; titleColor: string; badge: string }
> = {
  unique: {
    border: 'border-poe-unique/70',
    headerBg: 'bg-poe-unique/20',
    titleColor: 'text-[#e38642]',
    badge: 'Unique',
  },
  rare: {
    border: 'border-poe-rare/50',
    headerBg: 'bg-poe-rare/10',
    titleColor: 'text-poe-rare',
    badge: 'Rare',
  },
  magic: {
    border: 'border-poe-magic/60',
    headerBg: 'bg-poe-magic/15',
    titleColor: 'text-poe-magic',
    badge: 'Magic',
  },
  normal: {
    border: 'border-poe-normal/40',
    headerBg: 'bg-zinc-800/60',
    titleColor: 'text-poe-normal',
    badge: 'Normal',
  },
};

function filterValidMods(mods: ItemMod[]): ItemMod[] {
  return mods.filter((m) => !/^\s*<|ModRange/i.test(m.text));
}

function ModGroup({
  title,
  mods,
  accentClass,
}: {
  title: string;
  mods: ItemMod[];
  accentClass: string;
}) {
  const cleanMods = filterValidMods(mods);
  if (cleanMods.length === 0) {
    return null;
  }

  return (
    <div className="space-y-1.5 border-t border-poe-border pt-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        {title}
      </div>
      {cleanMods.map((mod) => (
        <div
          key={mod.id}
          className="flex items-start justify-between gap-2 rounded bg-poe-bg/80 px-2.5 py-1.5 text-xs"
        >
          <span className={accentClass}>{mod.text}</span>
          <span className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
            T{mod.tier}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ItemTooltipCard({ item, slotLabel }: ItemTooltipCardProps) {
  if (!item) {
    return (
      <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-poe-border bg-poe-panel p-6 text-center">
        <div className="text-sm font-medium text-zinc-300">Slot vacío: {slotLabel}</div>
        <p className="mt-1 text-xs text-zinc-500">
          Selecciona otro slot del equipo para inspeccionar sus afijos y tiers.
        </p>
      </div>
    );
  }

  const style = RARITY_STYLES[item.rarity];
  const runes = item.runes ?? [];
  const totalSockets = Math.max(
    runes.length,
    item.maxRuneSockets ?? getDefaultRuneSocketCount(item.slot),
  );
  const emptySockets = Math.max(0, totalSockets - runes.length);

  return (
    <div className={`overflow-hidden rounded-xl border ${style.border} bg-poe-panel`}>
      <div className={`border-b border-poe-border px-4 py-3 ${style.headerBg}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] uppercase tracking-wider text-zinc-400">
            {slotLabel}
          </span>
          <span className="rounded bg-black/40 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
            {style.badge} · iLvl {item.ilvl}
          </span>
        </div>

        <div className="mt-2.5 flex items-center gap-3.5">
          <ItemIcon item={item} size="lg" />
          <div className="min-w-0 flex-1">
            <div className={`text-base font-bold ${style.titleColor}`}>{item.name}</div>
            <div className="text-xs text-zinc-300">{item.baseType}</div>
          </div>
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>Affix Slots</span>
          <span className="font-mono text-zinc-200">
            {filterValidMods(item.prefixes).length}/3 Prefixes ·{' '}
            {filterValidMods(item.suffixes).length}/3 Suffixes
          </span>
        </div>

        {totalSockets > 0 && (
          <div className="space-y-1.5 border-t border-poe-border pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Runas Engarzadas
              </span>
              <span className="font-mono text-[10px] text-zinc-400">
                {runes.length}/{totalSockets}
              </span>
            </div>

            {runes.length > 0 ? (
              <div className="space-y-1.5">
                {runes.map((rune, idx) => {
                  const meta = resolveRuneMeta(rune);
                  return (
                    <div
                      key={`${rune.name}-${idx}`}
                      className={`flex items-center gap-2.5 rounded border px-2.5 py-1.5 text-xs ${meta.rowClass}`}
                    >
                      <RuneIcon rune={rune} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className={`font-medium ${meta.textClass}`}>{rune.name}</div>
                        {rune.effect && (
                          <div className="text-[11px] text-zinc-300/80">{rune.effect}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {emptySockets > 0 && (
                  <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-zinc-500">
                    {Array.from({ length: emptySockets }).map((_, idx) => (
                      <span
                        key={`empty-${idx}`}
                        className="h-4 w-4 rounded-full border border-dashed border-zinc-600/80 bg-black/40"
                      />
                    ))}
                    <span>
                      {emptySockets} {emptySockets === 1 ? 'engarce libre' : 'engarces libres'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded bg-poe-bg/80 px-2.5 py-2 text-[11px] text-zinc-500">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: totalSockets }).map((_, idx) => (
                    <span
                      key={`empty-${idx}`}
                      className="h-4 w-4 rounded-full border border-dashed border-zinc-600/80 bg-black/40"
                    />
                  ))}
                </div>
                <span>Sin runas engarzadas</span>
              </div>
            )}
          </div>
        )}

        <ModGroup title="Implicits" mods={item.implicits} accentClass="text-zinc-200" />
        <ModGroup title="Prefixes" mods={item.prefixes} accentClass="text-sky-300" />
        <ModGroup title="Suffixes" mods={item.suffixes} accentClass="text-indigo-200" />

        {item.implicits.length === 0 &&
          item.prefixes.length === 0 &&
          item.suffixes.length === 0 && (
            <div className="border-t border-poe-border pt-3 text-xs text-zinc-500">
              Este objeto no tiene modificadores registrados.
            </div>
          )}
      </div>
    </div>
  );
}
