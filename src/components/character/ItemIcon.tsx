import {
  CircleDot,
  Footprints,
  Gem,
  Hand,
  HardHat,
  Shield,
  Shirt,
  Sparkles,
  Sword,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { resolveItemIconUrl, resolveRuneMeta } from '@/core/items/itemIcons';
import type { EquipmentSlot, EquippedItem, SocketedRune } from '@/types';

const SLOT_FALLBACK_ICON: Record<EquipmentSlot, typeof Sword> = {
  weapon1: Sword,
  weapon2: Shield,
  helm: HardHat,
  body: Shirt,
  gloves: Hand,
  boots: Footprints,
  belt: CircleDot,
  amulet: Gem,
  ring1: Sparkles,
  ring2: Sparkles,
};

interface ItemIconProps {
  item: EquippedItem;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const ITEM_SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  sm: { box: 'h-10 w-10', icon: 'h-5 w-5' },
  md: { box: 'h-14 w-14', icon: 'h-6 w-6' },
  lg: { box: 'h-20 w-20', icon: 'h-8 w-8' },
};

export function ItemIcon({ item, size = 'md', className = '' }: ItemIconProps) {
  const src = resolveItemIconUrl(item);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const FallbackIcon = SLOT_FALLBACK_ICON[item.slot];
  const sizeCls = ITEM_SIZE_CLASSES[size];

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/45 p-1 ${sizeCls.box} ${className}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={item.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
        />
      ) : (
        <FallbackIcon className={`${sizeCls.icon} text-zinc-500`} aria-hidden="true" />
      )}
    </div>
  );
}

interface RuneIconProps {
  rune: SocketedRune;
  size?: 'sm' | 'md';
}

export function RuneIcon({ rune, size = 'sm' }: RuneIconProps) {
  const meta = resolveRuneMeta(rune);
  const src = meta.url;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const dim = size === 'sm' ? 'h-5 w-5' : 'h-7 w-7';

  return (
    <span
      title={rune.effect ? `${rune.name} — ${rune.effect}` : rune.name}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border ${meta.borderClass} ${meta.bgClass} ${meta.glowClass} ${dim}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={rune.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain p-[1px]"
        />
      ) : (
        <Gem className={`h-3 w-3 ${meta.fallbackIconClass}`} aria-hidden="true" />
      )}
    </span>
  );
}

export function getDefaultRuneSocketCount(slot: EquipmentSlot): number {
  switch (slot) {
    case 'weapon1':
    case 'weapon2':
    case 'body':
      return 2;
    case 'helm':
    case 'gloves':
    case 'boots':
      return 1;
    default:
      return 0;
  }
}
