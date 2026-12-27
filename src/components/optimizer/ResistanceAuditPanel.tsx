import { AlertTriangle, CheckCircle2, Flame, Skull, Snowflake, Zap } from 'lucide-react';
import { SLOT_LABELS } from '@/components/character/EquipmentGrid';
import type { ResistanceElement, ResistanceReport } from '@/types';

interface ResistanceAuditPanelProps {
  resistances: Record<ResistanceElement, ResistanceReport>;
}

const ELEMENT_META: Record<
  ResistanceElement,
  { icon: typeof Flame; color: string; bar: string }
> = {
  fire: { icon: Flame, color: 'text-poe-fire', bar: 'bg-poe-fire' },
  cold: { icon: Snowflake, color: 'text-poe-cold', bar: 'bg-poe-cold' },
  lightning: { icon: Zap, color: 'text-poe-lightning', bar: 'bg-poe-lightning' },
  chaos: { icon: Skull, color: 'text-poe-chaos', bar: 'bg-poe-chaos' },
};

const STATUS_BADGE: Record<
  ResistanceReport['status'],
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  optimal: {
    label: 'Óptima',
    className: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
    icon: CheckCircle2,
  },
  overcapped: {
    label: 'Overcap >30%',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    icon: AlertTriangle,
  },
  uncapped: {
    label: 'Sin capear',
    className: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    icon: AlertTriangle,
  },
  critical_low: {
    label: 'Crítica',
    className: 'border-red-500/45 bg-red-500/15 text-red-300',
    icon: AlertTriangle,
  },
};

export function ResistanceAuditPanel({ resistances }: ResistanceAuditPanelProps) {
  const elements: ResistanceElement[] = ['fire', 'cold', 'lightning', 'chaos'];

  return (
    <div className="rounded-xl border border-poe-border bg-poe-panel p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-poe-gold">
            Auditoría de Resistencias y Overcap
          </h3>
          <p className="text-xs text-zinc-400">
            Detecta resistencias sin capear (&lt;75%) y sufijos redundantes (overcap &gt;30%).
          </p>
        </div>
        <span className="rounded border border-poe-border bg-poe-bg px-2.5 py-1 text-[11px] text-zinc-400">
          Umbral overcap: +30%
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {elements.map((element) => {
          const report = resistances[element];
          const meta = ELEMENT_META[element];
          const badge = STATUS_BADGE[report.status];
          const Icon = meta.icon;
          const BadgeIcon = badge.icon;
          const fillPct = Math.min(100, Math.max(0, (report.current / report.capTarget) * 100));

          return (
            <div
              key={element}
              className="flex flex-col rounded-lg border border-poe-border bg-poe-bg p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Icon className={`h-4 w-4 ${meta.color}`} />
                  <span className="text-xs font-semibold text-zinc-200">
                    {report.label.replace(' Resistance', '')}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}
                >
                  <BadgeIcon className="h-3 w-3" />
                  {badge.label}
                </span>
              </div>

              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-xl font-bold text-zinc-100">{report.current}%</span>
                <span className="text-[11px] text-zinc-400">
                  {report.overcap > 0
                    ? `+${report.overcap}% overcap`
                    : report.gapToCap > 0
                      ? `-${report.gapToCap}% para cap`
                      : 'Exacta'}
                </span>
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full ${meta.bar}`}
                  style={{ width: `${fillPct}%` }}
                />
              </div>

              <div className="mt-3 space-y-1 border-t border-poe-border/70 pt-2.5 text-[11px]">
                <div className="flex items-center justify-between text-zinc-500">
                  <span>Fuentes en equipo</span>
                  <span className="font-mono text-zinc-300">+{report.gearTotal}%</span>
                </div>
                {report.contributors.length === 0 ? (
                  <div className="text-[10px] text-zinc-600">Sin fuentes en equipo</div>
                ) : (
                  <ul className="space-y-1">
                    {report.contributors.slice(0, 4).map((c, idx) => (
                      <li
                        key={`${c.slot}-${c.source}-${idx}`}
                        className="flex items-center justify-between gap-2 text-[10px]"
                      >
                        <span className="truncate text-zinc-400">
                          {SLOT_LABELS[c.slot]}
                          {c.source === 'rune' ? ' (runa)' : ''}
                        </span>
                        <span className="shrink-0 font-mono text-zinc-200">+{c.value}%</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
