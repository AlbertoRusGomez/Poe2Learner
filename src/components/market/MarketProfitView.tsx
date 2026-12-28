import {
  Bone,
  BookmarkCheck,
  Check,
  ExternalLink,
  Flame,
  FlaskConical,
  GitMerge,
  Hammer,
  Loader2,
  Lock,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import {
  resolveCraftingCurrencyIcons,
  type CurrencyIconKind,
} from '@/core/crafting/currencyIcons';
import {
  buildCurrencyTrade2Url,
  buildDirectTrade2Url,
  MARKET_FLIP_OPPORTUNITIES,
  PROFIT_CRAFT_OPPORTUNITIES,
  type MarketBudgetTier,
} from '@/core/market/marketOpportunities';
import { useBuildStore } from '@/store/useBuildStore';
import { useMarketStore } from '@/store/useMarketStore';
import type { MarketPriceQuote, TradeLeagueOption } from '@/types';
import { FALLBACK_POE2_LEAGUES } from '@/types/priceOverlay';

type MarketTab = 'craft_profit' | 'flips' | 'wishlist';

const TIER_META: Record<
  MarketBudgetTier,
  { label: string; desc: string; activeClass: string }
> = {
  low: {
    label: 'Bajo',
    desc: 'Base barata + currency accesible',
    activeClass: 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200',
  },
  medium: {
    label: 'Intermedio',
    desc: 'Esencias, omens y alto margen',
    activeClass: 'border-poe-gold/70 bg-poe-gold/15 text-poe-goldBright',
  },
  high: {
    label: 'Alto',
    desc: 'Min-max endgame · Divine Orbs',
    activeClass: 'border-purple-400/70 bg-purple-500/15 text-purple-200',
  },
};

function formatExOrDiv(exAmount: number): string {
  if (Math.abs(exAmount) >= 120) {
    return `${(exAmount / 100).toFixed(1).replace(/\.0$/, '')} Div`;
  }
  return `${Math.round(exAmount)} Ex`;
}

function MiniFallbackIcon({ kind }: { kind?: CurrencyIconKind }) {
  switch (kind) {
    case 'bone':
      return <Bone className="h-3 w-3 shrink-0 text-amber-200/90" />;
    case 'fracture':
      return <Lock className="h-3 w-3 shrink-0 text-yellow-300" />;
    case 'emotion':
      return <FlaskConical className="h-3 w-3 shrink-0 text-cyan-300" />;
    case 'vaal':
      return <Flame className="h-3 w-3 shrink-0 text-red-400" />;
    case 'recombinator':
      return <GitMerge className="h-3 w-3 shrink-0 text-emerald-300" />;
    case 'omen':
      return <Sparkles className="h-3 w-3 shrink-0 text-purple-300" />;
    default:
      return null;
  }
}

function CurrencyMiniChips({
  names,
  league,
  materialQuotes,
}: {
  names: string[];
  league: string;
  materialQuotes?: Record<string, MarketPriceQuote>;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {names.map((name) => {
        const cleanName = name.replace(/\s*\(opcional\)\s*/gi, '').trim();
        const icon = resolveCraftingCurrencyIcons(name)[0];
        const quote = materialQuotes?.[cleanName];
        return (
          <a
            key={name}
            href={buildCurrencyTrade2Url(league, cleanName, 'securable')}
            target="_blank"
            rel="noopener noreferrer"
            title={`Abrir ${cleanName} en Trade2 (${league})`}
            className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-panel px-1.5 py-0.5 text-[10px] text-zinc-300 transition hover:border-poe-gold/55 hover:text-poe-goldBright"
          >
            {icon?.iconUrl ? (
              <img
                src={icon.iconUrl}
                alt={cleanName}
                className="h-3.5 w-3.5 object-contain"
                loading="lazy"
              />
            ) : (
              <MiniFallbackIcon kind={icon?.kind} />
            )}
            <span>{name}</span>
            {quote && quote.minExalted > 0 && (
              <span className="ml-0.5 rounded bg-poe-gold/15 px-1 font-mono text-[9px] font-semibold text-poe-goldBright">
                {formatExOrDiv(quote.minExalted)}
              </span>
            )}
          </a>
        );
      })}
    </div>
  );
}

export function MarketProfitView() {
  const openCraftingForSlot = useBuildStore((state) => state.openCraftingForSlot);
  const wishlist = useMarketStore((state) => state.wishlist);
  const togglePurchased = useMarketStore((state) => state.togglePurchased);
  const removeItem = useMarketStore((state) => state.removeItem);
  const clearPurchased = useMarketStore((state) => state.clearPurchased);
  const activeLeague = useMarketStore((state) => state.activeLeague);
  const setActiveLeague = useMarketStore((state) => state.setActiveLeague);

  const isElectron = Boolean(window.poe2Api?.price?.checkMarketQuery);

  const [tab, setTab] = useState<MarketTab>('craft_profit');
  const [tier, setTier] = useState<MarketBudgetTier>('low');
  const [leagues, setLeagues] = useState<TradeLeagueOption[]>([...FALLBACK_POE2_LEAGUES]);
  const [quotes, setQuotes] = useState<Record<string, MarketPriceQuote>>({});
  const [materialQuotes, setMaterialQuotes] = useState<Record<string, MarketPriceQuote>>({});
  const [loadingIds, setLoadingIds] = useState<Record<string, boolean>>({});
  const [loadingMatIds, setLoadingMatIds] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const api = window.poe2Api?.price;
    if (!api) return;
    void Promise.all([api.getLeagues(), api.getSettings()]).then(([lRes, sRes]) => {
      if (lRes.ok && lRes.data?.length) {
        setLeagues(lRes.data);
        const preferred = sRes.data?.league || lRes.data[0].id;
        setActiveLeague(preferred);
      }
    });
  }, [setActiveLeague]);

  const checkLiveQuote = async (
    id: string,
    query: Record<string, unknown>
  ) => {
    const api = window.poe2Api?.price;
    if (!api?.checkMarketQuery) return;
    setLoadingIds((prev) => ({ ...prev, [id]: true }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const res = await api.checkMarketQuery({
        league: activeLeague,
        status: 'securable',
        query,
        cacheKey: `${id}::${activeLeague}`,
      });
      if (!res.ok || !res.data) {
        setErrors((prev) => ({
          ...prev,
          [id]: res.error ?? 'Error consultando Trade2.',
        }));
        return;
      }
      setQuotes((prev) => ({ ...prev, [id]: res.data! }));
    } finally {
      setLoadingIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const checkMaterialsLive = async (craftId: string, names: string[]) => {
    const api = window.poe2Api?.price;
    if (!api?.checkMarketQuery) return;
    setLoadingMatIds((prev) => ({ ...prev, [craftId]: true }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[craftId];
      return next;
    });
    try {
      for (const rawName of names) {
        const cleanName = rawName.replace(/\s*\(opcional\)\s*/gi, '').trim();
        if (!cleanName || /recombinator/i.test(cleanName)) continue;
        const res = await api.checkMarketQuery({
          league: activeLeague,
          status: 'securable',
          query: { type: cleanName },
          cacheKey: `mat::${cleanName.toLowerCase()}::${activeLeague}`,
        });
        if (res.ok && res.data) {
          setMaterialQuotes((prev) => ({ ...prev, [cleanName]: res.data! }));
        } else if (!res.ok && res.error) {
          setErrors((prev) => ({ ...prev, [craftId]: `${cleanName}: ${res.error}` }));
          if (/429/.test(res.error)) break;
        }
      }
    } finally {
      setLoadingMatIds((prev) => ({ ...prev, [craftId]: false }));
    }
  };

  const crafts = PROFIT_CRAFT_OPPORTUNITIES.filter((c) => c.tier === tier);
  const flips = MARKET_FLIP_OPPORTUNITIES.filter((f) => f.tier === tier);
  const purchasedCount = wishlist.filter((w) => w.purchased).length;
  const wishlistProgress =
    wishlist.length > 0 ? Math.round((purchasedCount / wishlist.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Header + league selector + budget tier selector */}
      <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-poe-goldBright">
              <TrendingUp className="h-5 w-5" />
              <h2 className="text-base font-semibold">
                Market &amp; Profit — Oportunidades en Trade2
              </h2>
            </div>
            <p className="mt-1 max-w-2xl text-xs text-zinc-400">
              Encuentra crafteos rentables, bases/runas con demanda y haz seguimiento de las piezas guardadas desde el <strong className="text-zinc-200">Optimizer</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-zinc-400">
              <span>Liga:</span>
              <select
                value={activeLeague}
                onChange={(e) => setActiveLeague(e.target.value)}
                className="rounded-lg border border-poe-border bg-poe-bg px-2.5 py-1.5 text-xs text-zinc-100 focus:border-poe-gold/60 focus:outline-none"
              >
                {leagues.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.text}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-poe-border/70 pt-4">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            {(
              [
                { id: 'craft_profit', label: 'Profit Crafting', icon: Hammer },
                { id: 'flips', label: 'Flips y Bases', icon: Store },
                {
                  id: 'wishlist',
                  label: `Lista de compras (${wishlist.length})`,
                  icon: BookmarkCheck,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-poe-gold/60 bg-poe-gold/15 text-poe-goldBright'
                      : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {tab !== 'wishlist' && (
            <div className="flex items-center gap-1.5">
              {(['low', 'medium', 'high'] as MarketBudgetTier[]).map((tKey) => {
                const meta = TIER_META[tKey];
                const isActive = tier === tKey;
                return (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => setTier(tKey)}
                    title={meta.desc}
                    className={`rounded-md border px-3 py-1 text-[11px] font-semibold transition ${
                      isActive
                        ? meta.activeClass
                        : 'border-poe-border bg-poe-bg text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* TAB 1: PROFIT CRAFTING */}
      {tab === 'craft_profit' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3.5 py-2 text-[11px] text-amber-100/85">
            Los valores marcados como <strong>Ref. coste / Ref. venta</strong> son orientativos (los precios de currencies, omens y catalysts fluctúan a diario en cada liga). Pulsa en cualquier chip de currency para ver su precio en Trade2{isElectron ? ' o usa «Cotizar mat.» para consultar su floor unitario en vivo' : ''}.
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {crafts.map((item) => {
            const live = quotes[item.id];
            const quotedMatValues = item.currenciesHint
              .map((n) => materialQuotes[n.replace(/\s*\(opcional\)\s*/gi, '').trim()])
              .filter((q): q is MarketPriceQuote => Boolean(q && q.minExalted > 0));
            const liveMatSumEx =
              quotedMatValues.length > 0
                ? quotedMatValues.reduce((acc, q) => acc + q.minExalted, 0)
                : null;
            const costEx = liveMatSumEx !== null ? Math.round(liveMatSumEx * 10) / 10 : item.estimatedCostEx;
            const saleEx = live && live.medianExalted > 0 ? live.medianExalted : item.estimatedSaleEx;
            const profitEx = Math.round(saleEx - costEx);
            const roiPct =
              costEx > 0
                ? Math.round((profitEx / costEx) * 100)
                : 0;
            const tradeUrl =
              live?.tradeUrl ?? buildDirectTrade2Url(activeLeague, item.tradeQuery, 'securable');
            const isLoading = Boolean(loadingIds[item.id]);
            const isLoadingMats = Boolean(loadingMatIds[item.id]);

            return (
              <div
                key={item.id}
                className="flex flex-col rounded-xl border border-poe-border bg-poe-panel p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                        {SLOT_LABELS[item.slot]}
                      </span>
                      <span className="rounded border border-purple-500/35 bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-medium text-purple-200">
                        {item.mechanicTag}
                      </span>
                      <span className="rounded border border-poe-border bg-poe-bg px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                        iLvl {item.minIlvl}+
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          item.riskLabel === 'Bajo'
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            : item.riskLabel === 'Medio'
                              ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                              : 'border-red-500/35 bg-red-500/10 text-red-300'
                        }`}
                      >
                        Riesgo: {item.riskLabel}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-zinc-100">{item.title}</h3>
                    <div className="text-[11px] text-zinc-400">
                      Base: <strong className="text-zinc-200">{item.baseType}</strong> · Demanda:{' '}
                      <strong className="text-emerald-300">{item.demandLabel}</strong>
                    </div>
                  </div>

                  <span
                    className={`rounded-full border px-2.5 py-1 font-mono text-xs font-bold ${
                      profitEx > 0
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                        : 'border-red-500/45 bg-red-500/15 text-red-300'
                    }`}
                  >
                    {profitEx > 0 ? '+' : ''}
                    {formatExOrDiv(profitEx)} ({roiPct > 0 ? '+' : ''}
                    {roiPct}%)
                  </span>
                </div>

                {/* Economics summary */}
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-poe-border/70 bg-poe-bg p-2.5 text-center text-[11px]">
                  <div>
                    <div className="text-[9px] uppercase text-zinc-500">
                      {liveMatSumEx !== null
                        ? `Coste vivo (${quotedMatValues.length}/${item.currenciesHint.length})`
                        : 'Ref. coste'}
                    </div>
                    <div className="font-mono font-semibold text-zinc-200">
                      {formatExOrDiv(costEx)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-zinc-500">
                      {live ? 'Base Trade2' : 'Ref. venta'}
                    </div>
                    <div className="font-mono font-semibold text-poe-goldBright">
                      {live ? live.medianDisplay : formatExOrDiv(item.estimatedSaleEx)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-zinc-500">ROI est.</div>
                    <div
                      className={`font-mono font-semibold ${
                        roiPct >= 0 ? 'text-emerald-300' : 'text-red-300'
                      }`}
                    >
                      {roiPct > 0 ? '+' : ''}
                      {roiPct}%
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Mods objetivo
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {item.targetModTexts.map((m) => (
                      <span
                        key={m}
                        className="rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-200"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-2.5">
                  <CurrencyMiniChips
                    names={item.currenciesHint}
                    league={activeLeague}
                    materialQuotes={materialQuotes}
                  />
                </div>

                <p className="mt-2.5 flex-1 text-[11px] leading-relaxed text-zinc-400">
                  {item.strategyNote}
                </p>

                {errors[item.id] && (
                  <div className="mt-2 text-[10px] text-red-300">{errors[item.id]}</div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-poe-border/70 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      openCraftingForSlot({
                        slot: item.slot,
                        baseType: item.baseType,
                        ilvl: item.minIlvl,
                        budgetTier:
                          item.tier === 'low'
                            ? 'basic'
                            : item.tier === 'high'
                              ? 'minmax'
                              : 'balanced',
                        sourceItemName: item.title,
                        targetModTexts: item.targetModTexts,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-3 py-1.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
                  >
                    <Hammer className="h-3.5 w-3.5" />
                    Ver ruta en Crafting
                  </button>

                  <a
                    href={tradeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-poe-gold/45 bg-poe-gold/10 px-2.5 py-1.5 text-[11px] font-medium text-poe-goldBright transition hover:bg-poe-gold/20"
                  >
                    <Store className="h-3.5 w-3.5" />
                    Trade2
                  </a>

                  {isElectron && (
                    <button
                      type="button"
                      disabled={isLoadingMats}
                      onClick={() => void checkMaterialsLive(item.id, item.currenciesHint)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-50"
                    >
                      {isLoadingMats ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      {liveMatSumEx !== null ? 'Recotizar mat.' : 'Cotizar mat.'}
                    </button>
                  )}

                  {isElectron && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void checkLiveQuote(item.id, item.tradeQuery)}
                      className="inline-flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg px-2.5 py-1.5 text-[11px] text-zinc-300 transition hover:border-zinc-500 disabled:opacity-50"
                    >
                      {isLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      {live ? `${live.totalListings} ofertas` : 'Ver precio en vivo'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* TAB 2: FLIPS & BASES */}
      {tab === 'flips' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {flips.map((flip) => {
            const live = quotes[flip.id];
            const buyEx = live && live.minExalted > 0 ? live.minExalted : flip.typicalBuyEx;
            const sellEx =
              live && live.medianExalted > 0 ? live.medianExalted : flip.typicalSellEx;
            const spread = Math.round(sellEx - buyEx);
            const tradeUrl =
              live?.tradeUrl ?? buildDirectTrade2Url(activeLeague, flip.tradeQuery, 'securable');
            const isLoading = Boolean(loadingIds[flip.id]);

            return (
              <div
                key={flip.id}
                className="flex flex-col rounded-xl border border-poe-border bg-poe-panel p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                      {flip.category}
                    </span>
                    <h3 className="mt-1.5 text-sm font-semibold text-zinc-100">{flip.name}</h3>
                    <div className="text-[11px] text-zinc-400">
                      Demanda: <strong className="text-emerald-300">{flip.demandLabel}</strong>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold ${
                      spread >= 0
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    Margen: {spread >= 0 ? '+' : ''}
                    {formatExOrDiv(spread)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-poe-border/70 bg-poe-bg p-2.5 text-center text-[11px]">
                  <div>
                    <div className="text-[9px] uppercase text-zinc-500">
                      {live ? 'Floor Trade2' : 'Compra típica'}
                    </div>
                    <div className="font-mono font-semibold text-zinc-200">
                      {live ? live.minDisplay : formatExOrDiv(flip.typicalBuyEx)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-zinc-500">
                      {live ? 'Mediana Trade2' : 'Venta típica'}
                    </div>
                    <div className="font-mono font-semibold text-poe-goldBright">
                      {live ? live.medianDisplay : formatExOrDiv(flip.typicalSellEx)}
                    </div>
                  </div>
                </div>

                <p className="mt-2.5 flex-1 text-[11px] text-zinc-400">{flip.tip}</p>

                {errors[flip.id] && (
                  <div className="mt-2 text-[10px] text-red-300">{errors[flip.id]}</div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-poe-border/70 pt-3">
                  <a
                    href={tradeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-poe-gold px-3 py-1.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buscar en Trade2
                  </a>
                  {isElectron && (
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void checkLiveQuote(flip.id, flip.tradeQuery)}
                      className="inline-flex items-center gap-1 rounded-lg border border-poe-border bg-poe-bg px-2.5 py-1.5 text-[11px] text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
                    >
                      {isLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      {live ? `${live.totalListings} ofertas` : 'Consultar en vivo'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: WISHLIST (saved from Optimizer) */}
      {tab === 'wishlist' && (
        <div className="space-y-4">
          {wishlist.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-poe-border bg-poe-panel px-4 py-3 text-xs">
              <div className="flex items-center gap-3">
                <ShoppingBag className="h-4 w-4 text-poe-gold" />
                <span>
                  Progreso de tu build:{' '}
                  <strong className="text-zinc-100">
                    {purchasedCount}/{wishlist.length}
                  </strong>{' '}
                  piezas ({wishlistProgress}%)
                </span>
              </div>
              {purchasedCount > 0 && (
                <button
                  type="button"
                  onClick={clearPurchased}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  Limpiar completadas
                </button>
              )}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all"
                  style={{ width: `${wishlistProgress}%` }}
                />
              </div>
            </div>
          )}

          {wishlist.length === 0 ? (
            <div className="rounded-xl border border-dashed border-poe-border bg-poe-panel/60 px-6 py-12 text-center">
              <BookmarkCheck className="mx-auto h-7 w-7 text-zinc-500" />
              <h3 className="mt-3 text-sm font-semibold text-zinc-200">
                Tu lista de compras está vacía
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                En el <strong className="text-zinc-200">Optimizer</strong>, despliega cualquier mejora de equipo y pulsa{' '}
                <strong className="text-poe-goldBright">Guardar</strong> para hacer seguimiento aquí.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {wishlist.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs transition ${
                    entry.purchased
                      ? 'border-emerald-500/35 bg-emerald-950/15'
                      : 'border-poe-border bg-poe-panel'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => togglePurchased(entry.id)}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition ${
                        entry.purchased
                          ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300'
                          : 'border-zinc-600 bg-poe-bg text-transparent hover:border-poe-gold'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                          {SLOT_LABELS[entry.slot]}
                        </span>
                        <span
                          className={`font-semibold ${
                            entry.purchased ? 'text-zinc-400 line-through' : 'text-zinc-100'
                          }`}
                        >
                          {entry.itemName}
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {entry.baseType} · iLvl {entry.ilvl}
                        </span>
                      </div>
                      {entry.targetModTexts.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {entry.targetModTexts.slice(0, 4).map((m, i) => (
                            <span
                              key={i}
                              className="rounded border border-poe-border bg-poe-bg px-1.5 py-px text-[10px] text-zinc-300"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={entry.tradeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-poe-gold/50 bg-poe-gold/10 px-2.5 py-1 text-[11px] font-medium text-poe-goldBright hover:bg-poe-gold/20"
                    >
                      <Store className="h-3 w-3" />
                      Market
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        openCraftingForSlot({
                          slot: entry.slot,
                          baseType: entry.baseType,
                          ilvl: entry.ilvl,
                          sourceItemName: entry.itemName,
                          targetModTexts: entry.targetModTexts,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20"
                    >
                      <Hammer className="h-3 w-3" />
                      Craftear
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(entry.id)}
                      title="Quitar de la lista"
                      className="rounded-md p-1.5 text-zinc-500 transition hover:bg-red-950/40 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
