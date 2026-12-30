import { Coins, Hammer, Shield, Sparkles, TrendingUp, User, Wrench } from 'lucide-react';
import { useBuildStore } from '@/store/useBuildStore';
import type { AppSection } from '@/types';

interface NavItem {
  id: AppSection;
  label: string;
  subtitle: string;
  icon: typeof User;
  phaseBadge?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'character',
    label: 'Character',
    subtitle: 'Equipo, stats y resistencias',
    icon: User,
  },
  {
    id: 'optimizer',
    label: 'Optimizer',
    subtitle: 'Prioridad de reemplazos',
    icon: Sparkles,
  },
  {
    id: 'crafting',
    label: 'Crafting',
    subtitle: 'Rutas y probabilidades',
    icon: Hammer,
  },
  {
    id: 'market',
    label: 'Market',
    subtitle: 'Profit, flips y lista',
    icon: TrendingUp,
  },
  {
    id: 'price_overlay',
    label: 'Price Overlay',
    subtitle: 'Precio NPC vs Mercado',
    icon: Coins,
  },
  {
    id: 'tools',
    label: 'Herramientas',
    subtitle: 'Regex, F6 y Div/h',
    icon: Wrench,
  },
];

export function Sidebar() {
  const activeSection = useBuildStore((state) => state.activeSection);
  const setActiveSection = useBuildStore((state) => state.setActiveSection);
  const currentBuild = useBuildStore((state) => state.currentBuild);

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-poe-border bg-poe-panel">
      <div className="flex items-center gap-3 border-b border-poe-border px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-poe-gold/40 bg-poe-gold/10 text-poe-gold">
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <div className="text-sm font-semibold tracking-wide text-poe-goldBright">
            PoE2 Optimizer
          </div>
          <div className="text-[11px] text-zinc-400">Build &amp; Crafting Guide</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1.5 p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                isActive
                  ? 'border-poe-gold/50 bg-poe-gold/10 text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:border-poe-border hover:bg-poe-panelHover hover:text-zinc-200'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-poe-goldBright' : 'text-zinc-500 group-hover:text-zinc-300'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{item.label}</span>
                  {item.phaseBadge && (
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                      {item.phaseBadge}
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] text-zinc-500">{item.subtitle}</div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-poe-border p-4">
        {currentBuild ? (
          <div className="rounded-lg border border-poe-border bg-poe-bg/80 p-3">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">
              Active Build
            </div>
            <div className="mt-1 truncate text-sm font-semibold text-poe-goldBright">
              {currentBuild.name}
            </div>
            <div className="mt-0.5 text-xs text-zinc-400">
              Lvl {currentBuild.level} {currentBuild.ascendancy ?? currentBuild.class}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-poe-border p-3 text-xs text-zinc-500">
            Sin build activa. Importa un JSON o carga el ejemplo.
          </div>
        )}
      </div>
    </aside>
  );
}
