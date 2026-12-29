import { Dices, Lock, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import {
  DEFAULT_CURRENCY_EXALTED_PRICES,
  applySimCurrency,
  createInitialSimItem,
  getSimTargetGroupsForSlot,
  runMonteCarloCraftingSim,
  type MonteCarloSummary,
  type SimCurrencyId,
  type SimItemState,
} from '@/core/crafting/craftingSimulator';
import type { EquipmentSlot } from '@/types';

const SIM_SLOTS: EquipmentSlot[] = [
  'ring1',
  'amulet',
  'belt',
  'boots',
  'gloves',
  'helm',
  'body',
  'weapon1',
];

const DEFAULT_BASE: Record<EquipmentSlot, string> = {
  ring1: 'Amethyst Ring',
  ring2: 'Amethyst Ring',
  amulet: 'Gold Amulet',
  belt: 'Heavy Belt',
  boots: 'Daggerfoot Shoes',
  gloves: 'Spined Bracers',
  helm: 'Ancestral Tiara',
  body: 'Sleek Jacket',
  weapon1: 'Imperial Sword',
  weapon2: 'Tawhoan Tower Shield',
};

const BASIC_CURRENCIES: SimCurrencyId[] = [
  'Orb of Transmutation',
  'Orb of Augmentation',
  'Regal Orb',
  'Exalted Orb',
  'Chaos Orb',
  'Orb of Annulment',
  'Divine Orb',
  'Fracturing Orb',
  'Vaal Orb',
  "Artificer's Orb",
];

const ESSENCE_CURRENCIES: SimCurrencyId[] = [
  'Greater Essence of the Body',
  'Greater Essence of Thawing',
  'Greater Essence of Insulation',
  'Greater Essence of Grounding',
  'Greater Essence of Ruin',
  'Greater Essence of Ice',
  'Greater Essence of Flames',
  'Greater Essence of Electricity',
];

const ADVANCED_CURRENCIES: SimCurrencyId[] = [
  'Preserved Collarbone',
  'Preserved Jawbone',
  'Preserved Rib',
  'Omen of Sinistral Erasure',
  'Omen of Dextral Erasure',
  'Omen of Light',
  'Omen of Sanctification',
];

export function CraftingSimulatorPanel({ initialSlot = 'ring1' }: { initialSlot?: EquipmentSlot }) {
  const [slot, setSlot] = useState<EquipmentSlot>(initialSlot === 'ring2' ? 'ring1' : initialSlot);
  const [ilvl, setIlvl] = useState(82);
  const [item, setItem] = useState<SimItemState>(() =>
    createInitialSimItem(slot, DEFAULT_BASE[slot], ilvl)
  );
  const [undoStack, setUndoStack] = useState<SimItemState[]>([]);
  const [spent, setSpent] = useState<Partial<Record<SimCurrencyId, number>>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Monte Carlo state
  const availableTargets = useMemo(() => getSimTargetGroupsForSlot(slot), [slot]);
  const [targetGroups, setTargetGroups] = useState<string[]>(['life', 'chaos_res']);
  const [mcEssence, setMcEssence] = useState<SimCurrencyId | ''>('Greater Essence of Ruin');
  const [mcResult, setMcResult] = useState<MonteCarloSummary | null>(null);

  const totalSpentEx = useMemo(() => {
    return Object.entries(spent).reduce(
      (sum, [k, qty]) => sum + (qty ?? 0) * (DEFAULT_CURRENCY_EXALTED_PRICES[k as SimCurrencyId] ?? 1),
      0
    );
  }, [spent]);

  const resetItem = (nextSlot = slot, nextIlvl = ilvl) => {
    setItem(createInitialSimItem(nextSlot, DEFAULT_BASE[nextSlot], nextIlvl));
    setUndoStack([]);
    setSpent({});
    setFeedback(null);
  };

  const handleSlotChange = (nextSlot: EquipmentSlot) => {
    setSlot(nextSlot);
    resetItem(nextSlot, ilvl);
    setMcResult(null);
    const valid = new Set(getSimTargetGroupsForSlot(nextSlot).map((t) => t.group));
    setTargetGroups((prev) => prev.filter((g) => valid.has(g)).slice(0, 3));
  };

  const handleUseCurrency = (currency: SimCurrencyId) => {
    const res = applySimCurrency(item, currency);
    setFeedback({ ok: res.ok, msg: res.message });
    if (!res.ok) return;
    setUndoStack((prev) => [item, ...prev.slice(0, 19)]);
    setItem(res.item);
    setSpent((prev) => ({ ...prev, [currency]: (prev[currency] ?? 0) + 1 }));
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const [last, ...rest] = undoStack;
    setItem(last);
    setUndoStack(rest);
    setFeedback({ ok: true, msg: 'Deshecho el último paso.' });
  };

  const handleRunMonteCarlo = () => {
    const activeTargets = targetGroups.length > 0 ? targetGroups : ['life'];
    const summary = runMonteCarloCraftingSim({
      slot,
      baseType: DEFAULT_BASE[slot],
      ilvl,
      targetGroups: activeTargets,
      essenceCurrency: mcEssence || null,
      trials: 100,
    });
    setMcResult(summary);
  };

  const rarityStyle =
    item.rarity === 'rare'
      ? 'border-amber-400/50 text-amber-300'
      : item.rarity === 'magic'
        ? 'border-sky-400/50 text-sky-300'
        : 'border-zinc-600 text-zinc-200';

  return (
    <div className="space-y-5">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-poe-border bg-poe-panel p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {SIM_SLOTS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => handleSlotChange(s)}
              className={`rounded border px-2.5 py-1 text-xs transition ${
                slot === s
                  ? 'border-poe-gold/60 bg-poe-gold/15 font-semibold text-poe-goldBright'
                  : 'border-poe-border bg-poe-bg text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {s === 'ring1' ? 'Ring' : SLOT_LABELS[s]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-zinc-400">
            iLvl
            <input
              type="number"
              min={1}
              max={100}
              value={ilvl}
              onChange={(e) => {
                const v = Math.max(1, Math.min(100, Number(e.target.value) || 82));
                setIlvl(v);
                resetItem(slot, v);
              }}
              className="w-14 rounded border border-poe-border bg-poe-bg px-2 py-1 font-mono text-zinc-100"
            />
          </label>
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="inline-flex items-center gap-1 rounded border border-poe-border bg-poe-bg px-2.5 py-1 text-zinc-300 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Deshacer
          </button>
          <button
            type="button"
            onClick={() => resetItem()}
            className="inline-flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-red-200 hover:bg-red-500/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Base nueva
          </button>
        </div>
      </div>

      {/* Main Sandbox */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Virtual Item Card */}
        <div className="lg:col-span-5 space-y-3">
          <div className={`rounded-xl border bg-poe-bg p-4 ${rarityStyle}`}>
            <div className="flex items-start justify-between gap-2 border-b border-poe-border/70 pb-2.5">
              <div>
                <div className="text-sm font-bold">{item.baseType}</div>
                <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                  {item.rarity} · iLvl {item.ilvl} · {item.prefixes.length}/3P · {item.suffixes.length}/3S
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-1">
                {item.sockets > 0 && (
                  <span className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-px font-mono text-[10px] text-zinc-200">
                    {item.sockets} hueco(s)
                  </span>
                )}
                {item.sanctified && (
                  <span className="rounded border border-yellow-500/50 bg-yellow-500/20 px-1.5 py-px text-[10px] font-semibold text-yellow-200">
                    Sanctified
                  </span>
                )}
                {item.corrupted && (
                  <span className="rounded border border-red-500/50 bg-red-500/20 px-1.5 py-px text-[10px] font-semibold text-red-300">
                    Corrupted
                  </span>
                )}
              </div>
            </div>

            {item.activeOmen && (
              <div className="mt-2 rounded border border-purple-500/45 bg-purple-500/15 px-2.5 py-1 text-[11px] text-purple-200">
                <Sparkles className="mr-1 inline h-3 w-3" />
                Omen armado: <strong>{item.activeOmen}</strong>
              </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs">
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Prefijos ({item.prefixes.length}/{item.rarity === 'magic' ? 1 : 3})
                </div>
                {item.prefixes.length === 0 ? (
                  <div className="text-zinc-600">—</div>
                ) : (
                  item.prefixes.map((m) => (
                    <div
                      key={m.id}
                      className={`mb-1 flex items-center justify-between gap-2 rounded px-2 py-1 ${
                        m.fractured
                          ? 'border border-yellow-500/40 bg-yellow-950/30 text-yellow-200'
                          : m.desecrated
                            ? 'border border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                            : 'bg-poe-panel text-sky-300'
                      }`}
                    >
                      <span className="flex items-center gap-1">
                        {m.fractured && <Lock className="h-3 w-3" />}
                        {m.format()}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {m.desecrated ? 'ABYSS ' : ''}T{m.tier}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Sufijos ({item.suffixes.length}/{item.rarity === 'magic' ? 1 : 3})
                </div>
                {item.suffixes.length === 0 ? (
                  <div className="text-zinc-600">—</div>
                ) : (
                  item.suffixes.map((m) => (
                    <div
                      key={m.id}
                      className={`mb-1 flex items-center justify-between gap-2 rounded px-2 py-1 ${
                        m.fractured
                          ? 'border border-yellow-500/40 bg-yellow-950/30 text-yellow-200'
                          : m.desecrated
                            ? 'border border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                            : 'bg-poe-panel text-indigo-200'
                      }`}
                    >
                      <span className="flex items-center gap-1">
                        {m.fractured && <Lock className="h-3 w-3" />}
                        {m.format()}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {m.desecrated ? 'ABYSS ' : ''}T{m.tier}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {feedback && (
              <div
                className={`mt-3 rounded border px-2.5 py-1.5 text-[11px] ${
                  feedback.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
              >
                {feedback.msg}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-poe-border bg-poe-panel p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Currency gastada (ref.)
              </span>
              <span className="font-mono font-bold text-poe-goldBright">
                ~{totalSpentEx.toFixed(1)} Ex
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.entries(spent).length === 0 ? (
                <span className="text-[11px] text-zinc-500">Aún no has tirado currency.</span>
              ) : (
                Object.entries(spent).map(([name, qty]) => (
                  <span key={name} className="rounded border border-poe-border bg-poe-bg px-2 py-0.5 text-[10px] text-zinc-300">
                    {qty}× {name}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Currency Buttons + Log */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-poe-border bg-poe-panel p-4 space-y-3">
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Orbs básicos
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BASIC_CURRENCIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleUseCurrency(c)}
                    className="rounded-md border border-poe-border bg-poe-bg px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-poe-gold/60 hover:text-poe-goldBright"
                  >
                    {c}
                    <span className="ml-1 font-mono text-[9px] text-zinc-500">
                      ({DEFAULT_CURRENCY_EXALTED_PRICES[c]}Ex)
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                Greater Essences (Mágico → Raro)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ESSENCE_CURRENCIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleUseCurrency(c)}
                    className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-200 transition hover:border-sky-400"
                  >
                    {c.replace('Greater Essence of ', '')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                Abyssal Desecration &amp; Omens (PoE2 1.0)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ADVANCED_CURRENCIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleUseCurrency(c)}
                    className="rounded-md border border-purple-500/35 bg-purple-500/10 px-2.5 py-1 text-[11px] text-purple-200 transition hover:border-purple-400"
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-poe-border bg-poe-panel p-4">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Historial de tiradas
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto text-[11px] text-zinc-300">
              {item.history.slice(0, 12).map((line, i) => (
                <div key={i} className="rounded bg-poe-bg px-2.5 py-1">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Monte Carlo 100-trial estimator */}
      <div className="rounded-xl border border-sky-500/35 bg-poe-panel p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-sky-200">
              <Dices className="h-4 w-4" />
              Estimador Monte Carlo (100 intentos virtuales)
            </h3>
            <p className="text-[11px] text-zinc-400">
              Elige los afijos objetivo y comprueba cuánto te costaría de media antes de gastar tu currency real.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunMonteCarlo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400"
          >
            <Dices className="h-3.5 w-3.5" />
            Simular 100 intentos
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {availableTargets.slice(0, 12).map((t) => {
            const active = targetGroups.includes(t.group);
            return (
              <button
                key={t.group}
                type="button"
                onClick={() =>
                  setTargetGroups((prev) =>
                    prev.includes(t.group)
                      ? prev.filter((x) => x !== t.group)
                      : prev.length < 4
                        ? [...prev, t.group]
                        : prev
                  )
                }
                className={`rounded border px-2 py-1 text-[11px] transition ${
                  active
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-poe-border bg-poe-bg text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.label} ({t.slotType === 'prefix' ? 'P' : 'S'})
              </button>
            );
          })}
          <select
            value={mcEssence}
            onChange={(e) => setMcEssence(e.target.value as SimCurrencyId | '')}
            className="rounded border border-poe-border bg-poe-bg px-2 py-1 text-[11px] text-zinc-200"
          >
            <option value="">Sin Greater Essence (solo Regal)</option>
            {ESSENCE_CURRENCIES.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
        </div>

        {mcResult && (
          <div className="grid grid-cols-2 gap-3 pt-2 lg:grid-cols-5">
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="text-[10px] uppercase text-zinc-500">Éxito</div>
              <div className="font-mono text-xl font-bold text-emerald-300">{mcResult.successRatePct}%</div>
              <div className="text-[10px] text-zinc-500">{mcResult.successes}/{mcResult.trials} bases</div>
            </div>
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="text-[10px] uppercase text-zinc-500">Coste medio</div>
              <div className="font-mono text-xl font-bold text-poe-goldBright">{mcResult.avgCostEx} Ex</div>
            </div>
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="text-[10px] uppercase text-zinc-500">Mediana (P50)</div>
              <div className="font-mono text-xl font-bold text-zinc-100">{mcResult.p50CostEx} Ex</div>
            </div>
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="text-[10px] uppercase text-zinc-500">Mala suerte (P90)</div>
              <div className="font-mono text-xl font-bold text-amber-300">{mcResult.p90CostEx} Ex</div>
            </div>
            <div className="rounded-lg border border-poe-border bg-poe-bg p-3">
              <div className="text-[10px] uppercase text-zinc-500">Pasos medios</div>
              <div className="font-mono text-xl font-bold text-sky-300">{mcResult.avgSteps}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
