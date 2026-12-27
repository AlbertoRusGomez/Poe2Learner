import { Coins, Loader2, ShieldAlert, Store, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatCurrencyLabel,
  getCurrencyIconUrl,
} from '@/core/price-check/priceEvaluator';
import type { OverlayStatePayload, PriceVerdict } from '@/types';

const VERDICT_META: Record<
  PriceVerdict,
  { label: string; badge: string; border: string; icon: typeof Store }
> = {
  npc: {
    label: 'VENDER EN NPC',
    badge: 'bg-zinc-700/90 text-zinc-200 border-zinc-500/70',
    border: 'border-zinc-500/70',
    icon: Trash2,
  },
  market: {
    label: 'VENDER EN MERCADO',
    badge: 'bg-emerald-600/90 text-emerald-50 border-emerald-300/70',
    border: 'border-emerald-400/80',
    icon: Store,
  },
  high_value: {
    label: 'ALTO VALOR · REVISAR',
    badge: 'bg-amber-600/90 text-amber-50 border-amber-300/80',
    border: 'border-amber-400/90',
    icon: Coins,
  },
  unknown: {
    label: 'SIN DATOS',
    badge: 'bg-red-700/85 text-red-100 border-red-400/60',
    border: 'border-red-400/70',
    icon: ShieldAlert,
  },
};

const RARITY_COLOR: Record<string, string> = {
  unique: 'text-[#e38642]',
  rare: 'text-poe-rare',
  magic: 'text-poe-magic',
  normal: 'text-zinc-200',
  currency: 'text-poe-goldBright',
  gem: 'text-teal-300',
  unknown: 'text-zinc-200',
};

function CurrencyIconBadge({
  currency,
  dotColor,
}: {
  currency: string;
  dotColor: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = getCurrencyIconUrl(currency);

  useEffect(() => {
    setFailed(false);
  }, [currency]);

  if (!url || failed) {
    return <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`} />;
  }

  return (
    <img
      src={url}
      alt={formatCurrencyLabel(currency)}
      onError={() => setFailed(true)}
      className="h-5 w-5 shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
    />
  );
}

export function OverlayBadgeCard({
  state,
  compact = false,
}: {
  state: OverlayStatePayload;
  compact?: boolean;
}) {
  const result = state.lastResult;
  const opacity = state.settings.opacity ?? 0.95;

  if (compact) {
    if (state.isChecking) {
      return (
        <div
          className="inline-flex items-center gap-1.5 rounded-md border border-poe-gold/65 bg-[#0b0d12] px-3 py-1.5 text-xs font-medium text-poe-goldBright shadow-[0_6px_24px_rgba(0,0,0,0.9)]"
          style={{ opacity }}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span className="max-w-[260px] truncate">
            {state.statusMessage ?? 'Consultando...'}
          </span>
        </div>
      );
    }

    if (!result) return null;

    const borderByVerdict: Record<PriceVerdict, string> = {
      npc: 'border-zinc-500/80 text-zinc-200',
      market: 'border-emerald-400/85 text-emerald-300',
      high_value: 'border-amber-400/95 text-amber-300',
      unknown: 'border-red-400/80 text-red-300',
    };

    const dotByVerdict: Record<PriceVerdict, string> = {
      npc: 'bg-zinc-400',
      market: 'bg-emerald-400',
      high_value: 'bg-amber-400',
      unknown: 'bg-red-400',
    };

    const hasRange = Boolean(
      result.minPrice &&
        result.maxPrice &&
        (result.minPrice.amount !== result.maxPrice.amount ||
          result.minPrice.currency.toLowerCase() !==
            result.maxPrice.currency.toLowerCase())
    );

    const sameCurrencyRange =
      hasRange &&
      result.minPrice!.currency.toLowerCase() ===
        result.maxPrice!.currency.toLowerCase();

    return (
      <div
        className={`inline-flex max-w-[330px] flex-col rounded-md border bg-[#0b0d12] px-3 py-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.9)] ${borderByVerdict[result.verdict]}`}
        style={{ opacity }}
      >
        {/* Line 1: Item name colored by rarity */}
        <div className="border-b border-white/10 pb-1 text-xs leading-tight">
          <span
            className={`block truncate font-semibold ${
              RARITY_COLOR[result.item.rarity] ?? 'text-zinc-100'
            }`}
          >
            {result.item.name}
          </span>
        </div>

        {/* Line 2: Price range or loading/error */}
        <div className="mt-1 flex items-center gap-1.5 leading-tight">
          {state.isChecking ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-poe-goldBright" />
              <span className="font-mono text-xs text-poe-goldBright">
                Consultando...
              </span>
            </>
          ) : result.minPrice ? (
            hasRange && !sameCurrencyRange ? (
              <>
                <CurrencyIconBadge
                  currency={result.minPrice.currency}
                  dotColor={dotByVerdict[result.verdict]}
                />
                <span className="whitespace-nowrap font-mono text-xs font-bold text-poe-goldBright">
                  {result.minPrice.amount} {formatCurrencyLabel(result.minPrice.currency)}
                </span>
                <span className="text-[11px] font-semibold text-zinc-400">–</span>
                <CurrencyIconBadge
                  currency={result.maxPrice!.currency}
                  dotColor={dotByVerdict[result.verdict]}
                />
                <span className="whitespace-nowrap font-mono text-xs font-bold text-poe-goldBright">
                  {result.maxPrice!.amount} {formatCurrencyLabel(result.maxPrice!.currency)}
                </span>
              </>
            ) : (
              <>
                <CurrencyIconBadge
                  currency={result.minPrice.currency}
                  dotColor={dotByVerdict[result.verdict]}
                />
                <span className="whitespace-nowrap font-mono text-xs font-bold text-poe-goldBright">
                  {hasRange
                    ? `${result.minPrice.amount}–${result.maxPrice!.amount} ${formatCurrencyLabel(
                        result.minPrice.currency
                      )}`
                    : `${result.minPrice.amount} ${formatCurrencyLabel(
                        result.minPrice.currency
                      )}`}
                </span>
              </>
            )
          ) : (
            <>
              <span className={`h-2 w-2 shrink-0 rounded-full ${dotByVerdict[result.verdict]}`} />
              <span className="whitespace-nowrap font-mono text-xs font-bold text-poe-goldBright">
                {(() => {
                  const err = result.error?.toLowerCase() ?? '';
                  if (err.includes('429') || err.includes('límite')) {
                    const sec = result.error?.match(/(\d+)\s*s/)?.[1];
                    return sec ? `Límite · ${sec}s` : 'Límite (429)';
                  }
                  if (err.includes('403')) return 'Bloqueado (403)';
                  if (err.includes('400')) return 'Filtro inválido';
                  if (err.includes('tiempo de espera') || err.includes('timeout')) return 'Timeout Trade2';
                  return result.error ? 'Error Trade2' : 'Sin precio';
                })()}
              </span>
            </>
          )}
        </div>

        {/* Line 3: Compact session drop summary */}
        {state.sessionSummary && state.sessionSummary.itemCount > 0 && (
          <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/10 pt-1 text-[10px] leading-tight text-zinc-400">
            <span className="truncate font-mono">
              Sesión: <strong className="text-zinc-200">{state.sessionSummary.itemCount}</strong> ·{' '}
              <strong className="text-emerald-300">
                ~{Math.round(state.sessionSummary.totalExalted).toLocaleString()} Ex
              </strong>
            </span>
            {state.sessionSummary.topDrop && (
              <span className="max-w-[140px] truncate text-poe-goldBright">
                Top: {state.sessionSummary.topDrop.amount}{' '}
                {formatCurrencyLabel(state.sessionSummary.topDrop.currency)}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (state.isChecking) {
    return (
      <div
        className="w-full rounded-xl border border-poe-gold/70 bg-[#0b0d12] px-3.5 py-2.5 text-zinc-100 shadow-2xl"
        style={{ opacity }}
      >
        <div className="flex items-center gap-2 text-xs font-medium text-poe-goldBright">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="truncate">{state.statusMessage ?? 'Consultando PoE2 Trade2...'}</span>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div
        className="w-full rounded-xl border border-poe-gold/60 bg-[#0b0d12] px-3.5 py-2.5 text-zinc-200 shadow-2xl"
        style={{ opacity }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Overlay activo
          </span>
          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
            {state.settings.league}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-zinc-300">
          {state.statusMessage ??
            'Copia un objeto en PoE2 (Ctrl+C) para ver su precio debajo.'}
        </p>
      </div>
    );
  }

  const meta = VERDICT_META[result.verdict];
  const Icon = meta.icon;

  return (
    <div
      className={`w-full overflow-hidden rounded-xl border-2 bg-[#0b0d12] text-zinc-100 shadow-[0_8px_32px_rgba(0,0,0,0.85)] ${meta.border}`}
      style={{ opacity }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-black/40 px-3 py-1.5">
        <span
          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${meta.badge}`}
        >
          <Icon className="h-3 w-3" />
          {meta.label}
        </span>
        <span className="truncate text-[10px] font-medium text-zinc-400">
          {result.league}
        </span>
      </div>

      <div className="px-3 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={`truncate text-xs font-bold ${
              RARITY_COLOR[result.item.rarity] ?? 'text-zinc-100'
            }`}
          >
            {result.item.name}
          </span>
          <span className="shrink-0 font-mono text-[10px] text-zinc-400">
            i{result.item.ilvl}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase text-zinc-500">Rango mín. – máx.</div>
            <div className="flex flex-wrap items-center gap-1 font-mono text-sm font-bold text-poe-goldBright">
              {result.minPrice ? (
                <>
                  <CurrencyIconBadge
                    currency={result.minPrice.currency}
                    dotColor="bg-poe-gold"
                  />
                  <span>
                    {result.minPrice.amount} {formatCurrencyLabel(result.minPrice.currency)}
                  </span>
                  {result.maxPrice &&
                    (result.maxPrice.amount !== result.minPrice.amount ||
                      result.maxPrice.currency.toLowerCase() !==
                        result.minPrice.currency.toLowerCase()) && (
                      <>
                        <span className="text-zinc-500">–</span>
                        {result.maxPrice.currency.toLowerCase() !==
                          result.minPrice.currency.toLowerCase() && (
                          <CurrencyIconBadge
                            currency={result.maxPrice.currency}
                            dotColor="bg-poe-gold"
                          />
                        )}
                        <span>
                          {result.maxPrice.amount}{' '}
                          {formatCurrencyLabel(result.maxPrice.currency)}
                        </span>
                      </>
                    )}
                </>
              ) : (
                '—'
              )}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[10px] uppercase text-zinc-500">Listados</div>
            <div className="font-mono text-sm font-semibold text-zinc-100">
              {result.totalListings}
            </div>
          </div>
        </div>

        <div className="mt-1 truncate text-[10px] text-zinc-400">
          {result.source === 'cache'
            ? 'Caché · '
            : result.source === 'estimated'
              ? 'Estimación · '
              : 'Trade2 en vivo · '}
          {result.verdictReason}
        </div>
      </div>
    </div>
  );
}

export function OverlayBadgeWindow() {
  const [state, setState] = useState<OverlayStatePayload | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode');
    document.body.classList.add('overlay-mode');

    const api = window.poe2Api;
    if (api?.price) {
      void api.price.getOverlayState().then((res) => {
        if (res.ok && res.data) setState(res.data);
      });
      const unsub = api.price.onOverlayUpdate((payload) => {
        setState(payload);
      });
      return () => {
        unsub();
        document.documentElement.classList.remove('overlay-mode');
        document.body.classList.remove('overlay-mode');
      };
    }

    return () => {
      document.documentElement.classList.remove('overlay-mode');
      document.body.classList.remove('overlay-mode');
    };
  }, []);

  if (!state) return null;

  return (
    <div className="flex h-screen w-screen items-center justify-end bg-transparent p-1">
      <OverlayBadgeCard state={state} compact />
    </div>
  );
}
