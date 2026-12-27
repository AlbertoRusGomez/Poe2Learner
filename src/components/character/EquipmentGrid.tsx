import type { ActiveWeaponSet, EquipmentSlot, EquippedItem, ItemRarity } from '@/types';
import { getDefaultRuneSocketCount, ItemIcon, RuneIcon } from './ItemIcon';

interface EquipmentGridProps {
  equipment: Record<EquipmentSlot, EquippedItem | null>;
  selectedSlot: EquipmentSlot | null;
  onSelectSlot: (slot: EquipmentSlot) => void;
  activeWeaponSet: ActiveWeaponSet;
  onSelectWeaponSet: (set: ActiveWeaponSet) => void;
  hasSet3: boolean;
}

export const SLOT_LABELS: Record<EquipmentSlot, string> = {
  weapon1: 'Main Hand',
  weapon2: 'Off Hand',
  helm: 'Helmet',
  body: 'Body Armour',
  gloves: 'Gloves',
  boots: 'Boots',
  belt: 'Belt',
  amulet: 'Amulet',
  ring1: 'Ring 1',
  ring2: 'Ring 2',
};

const RARITY_BORDER: Record<ItemRarity, string> = {
  unique: 'border-poe-unique/70 hover:border-poe-unique',
  rare: 'border-poe-rare/40 hover:border-poe-rare/80',
  magic: 'border-poe-magic/50 hover:border-poe-magic',
  normal: 'border-zinc-600 hover:border-zinc-400',
};

const RARITY_TEXT: Record<ItemRarity, string> = {
  unique: 'text-[#e38642]',
  rare: 'text-poe-rare',
  magic: 'text-poe-magic',
  normal: 'text-poe-normal',
};

const WEAPON_SET_META: Record<
  ActiveWeaponSet,
  { label: string; dotClass: string; activeClass: string; tagClass: string }
> = {
  1: {
    label: 'SET I',
    dotClass: 'bg-[#d6604c]',
    activeClass: 'border-[#e0604a]/70 bg-[#e0604a]/15 text-zinc-100',
    tagClass: 'border-[#e0604a]/40 bg-[#e0604a]/15 text-[#f29b8a]',
  },
  2: {
    label: 'SET II',
    dotClass: 'bg-[#34b87e]',
    activeClass: 'border-emerald-400/70 bg-emerald-500/15 text-zinc-100',
    tagClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
  },
  3: {
    label: 'SET III',
    dotClass: 'bg-purple-400',
    activeClass: 'border-purple-400/70 bg-purple-500/15 text-zinc-100',
    tagClass: 'border-purple-400/40 bg-purple-500/15 text-purple-300',
  },
};

interface SlotBoxProps {
  slot: EquipmentSlot;
  item: EquippedItem | null;
  isSelected: boolean;
  onSelect: (slot: EquipmentSlot) => void;
  weaponSetBadge?: ActiveWeaponSet;
  className?: string;
}

function RuneSocketsRow({ slot, item }: { slot: EquipmentSlot; item: EquippedItem }) {
  const runes = item.runes ?? [];
  const totalSockets = Math.max(
    runes.length,
    item.maxRuneSockets ?? getDefaultRuneSocketCount(slot),
  );
  if (totalSockets === 0) return null;

  const emptyCount = Math.max(0, totalSockets - runes.length);

  return (
    <div className="flex shrink-0 items-center gap-1" title="Runas engarzadas">
      {runes.map((rune, idx) => (
        <RuneIcon key={`${rune.name}-${idx}`} rune={rune} size="sm" />
      ))}
      {Array.from({ length: emptyCount }).map((_, idx) => (
        <span
          key={`empty-${idx}`}
          title="Engarce de runa vacío"
          className="h-3.5 w-3.5 rounded-full border border-dashed border-zinc-600/80 bg-black/40"
        />
      ))}
    </div>
  );
}

function SlotBox({
  slot,
  item,
  isSelected,
  onSelect,
  weaponSetBadge,
  className = '',
}: SlotBoxProps) {
  const borderClass = item
    ? RARITY_BORDER[item.rarity]
    : 'border-dashed border-poe-border hover:border-zinc-600';

  return (
    <button
      type="button"
      onClick={() => onSelect(slot)}
      className={`flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-lg border bg-poe-bg p-3 text-left transition ${borderClass} ${
        isSelected ? 'bg-poe-panelHover ring-2 ring-poe-goldBright/70' : ''
      } ${className}`}
    >
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            {SLOT_LABELS[slot]}
          </span>
          {weaponSetBadge && (
            <span
              className={`shrink-0 rounded border px-1 py-px text-[9px] font-semibold leading-none ${WEAPON_SET_META[weaponSetBadge].tagClass}`}
            >
              {WEAPON_SET_META[weaponSetBadge].label}
            </span>
          )}
        </div>
        {item && (
          <span className="shrink-0 rounded bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
            i{item.ilvl}
          </span>
        )}
      </div>

      {item ? (
        <div className="mt-2.5 flex w-full min-w-0 items-center gap-2.5">
          <ItemIcon item={item} size="md" />
          <div className="min-w-0 flex-1">
            <div className={`truncate text-xs font-semibold ${RARITY_TEXT[item.rarity]}`}>
              {item.name}
            </div>
            <div className="truncate text-[11px] text-zinc-400">{item.baseType}</div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="shrink-0 text-[10px] text-zinc-500">
                {item.prefixes.filter((m) => !/^\s*<|ModRange/i.test(m.text)).length}P /{' '}
                {item.suffixes.filter((m) => !/^\s*<|ModRange/i.test(m.text)).length}S
              </span>
              <RuneSocketsRow slot={slot} item={item} />
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 text-xs text-zinc-600">Vacío</div>
      )}
    </button>
  );
}

export function EquipmentGrid({
  equipment,
  selectedSlot,
  onSelectSlot,
  activeWeaponSet,
  onSelectWeaponSet,
  hasSet3,
}: EquipmentGridProps) {
  const availableSets: ActiveWeaponSet[] = hasSet3 ? [1, 2, 3] : [1, 2];

  return (
    <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
            Equipo Equipado (10 Slots)
          </h2>
          <span className="text-xs text-zinc-400">
            Haz clic en un slot para inspeccionar
          </span>
        </div>

        <div className="flex items-center gap-1.5" role="tablist" aria-label="Weapon Sets">
          {availableSets.map((setNum) => {
            const meta = WEAPON_SET_META[setNum];
            const isActive = activeWeaponSet === setNum;
            return (
              <button
                key={setNum}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectWeaponSet(setNum)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold tracking-wide transition ${
                  isActive
                    ? meta.activeClass
                    : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {/* Row 1: Helm centered */}
        <div className="hidden sm:block" />
        <SlotBox
          slot="helm"
          item={equipment.helm}
          isSelected={selectedSlot === 'helm'}
          onSelect={onSelectSlot}
        />
        <div className="hidden sm:block" />

        {/* Row 2: Weapon1 - Body - Weapon2 */}
        <SlotBox
          slot="weapon1"
          item={equipment.weapon1}
          isSelected={selectedSlot === 'weapon1'}
          onSelect={onSelectSlot}
          weaponSetBadge={activeWeaponSet}
        />
        <SlotBox
          slot="body"
          item={equipment.body}
          isSelected={selectedSlot === 'body'}
          onSelect={onSelectSlot}
        />
        <SlotBox
          slot="weapon2"
          item={equipment.weapon2}
          isSelected={selectedSlot === 'weapon2'}
          onSelect={onSelectSlot}
          weaponSetBadge={activeWeaponSet}
        />

        {/* Row 3: Ring1 - Amulet - Ring2 */}
        <SlotBox
          slot="ring1"
          item={equipment.ring1}
          isSelected={selectedSlot === 'ring1'}
          onSelect={onSelectSlot}
        />
        <SlotBox
          slot="amulet"
          item={equipment.amulet}
          isSelected={selectedSlot === 'amulet'}
          onSelect={onSelectSlot}
        />
        <SlotBox
          slot="ring2"
          item={equipment.ring2}
          isSelected={selectedSlot === 'ring2'}
          onSelect={onSelectSlot}
        />

        {/* Row 4: Gloves - Belt - Boots */}
        <SlotBox
          slot="gloves"
          item={equipment.gloves}
          isSelected={selectedSlot === 'gloves'}
          onSelect={onSelectSlot}
        />
        <SlotBox
          slot="belt"
          item={equipment.belt}
          isSelected={selectedSlot === 'belt'}
          onSelect={onSelectSlot}
        />
        <SlotBox
          slot="boots"
          item={equipment.boots}
          isSelected={selectedSlot === 'boots'}
          onSelect={onSelectSlot}
        />
      </div>
    </div>
  );
}
