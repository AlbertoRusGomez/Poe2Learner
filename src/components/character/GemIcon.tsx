import { useEffect, useState } from 'react';
import { Gem } from 'lucide-react';
import { resolveGemIcon, type GemColor } from '@/core/gems/gemIcons';

interface GemIconProps {
  name: string;
  explicitUrl?: string;
  size?: 'sm' | 'md';
  className?: string;
}

const COLOR_FRAME: Record<GemColor, string> = {
  red: 'border-rose-500/40 bg-rose-950/30 text-rose-400',
  green: 'border-emerald-500/40 bg-emerald-950/30 text-emerald-400',
  blue: 'border-sky-500/40 bg-sky-950/30 text-sky-400',
  white: 'border-poe-border bg-zinc-900/80 text-zinc-400',
};

const SIZE_CLASSES: Record<'sm' | 'md', { box: string; icon: string }> = {
  sm: { box: 'h-4 w-4 rounded-[4px]', icon: 'h-2.5 w-2.5' },
  md: { box: 'h-9 w-9 rounded-md', icon: 'h-4 w-4' },
};

export function GemIcon({
  name,
  explicitUrl,
  size = 'md',
  className = '',
}: GemIconProps) {
  const entry = resolveGemIcon(name, explicitUrl);
  const src = entry?.url ?? null;
  const color: GemColor = entry?.color ?? 'white';
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClass = SIZE_CLASSES[size];

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden border ${COLOR_FRAME[color]} ${sizeClass.box} ${className}`}
      title={name}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Gem className={sizeClass.icon} aria-hidden="true" />
      )}
    </span>
  );
}
