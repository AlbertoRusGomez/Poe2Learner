import { Flame, Home, Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { estimateBaselineDpsFromBuild } from '@/core/optimizer/dpsEstimator';
import { useBuildStore } from '@/store/useBuildStore';
import type { AppSection } from '@/types';

const SECTION_TITLES: Record<AppSection, { title: string; desc: string }> = {
  character: {
    title: 'Character Overview',
    desc: 'Equipo equipado, reservas defensivas, resistencias y gemas',
  },
  importer: {
    title: 'Build Importer',
    desc: 'Importa una build desde JSON o carga la build de ejemplo de PoE2',
  },
  optimizer: {
    title: 'Slot Optimizer',
    desc: 'Análisis de cuellos de botella y prioridad de reemplazos (Fase 2)',
  },
  crafting: {
    title: 'Crafting Guide',
    desc: 'Rutas deterministas y cálculo probabilístico por pesos (Fase 3)',
  },
  market: {
    title: 'Market & Profit',
    desc: 'Crafteos rentables, flips de mercado y lista de compras de tu build',
  },
  price_overlay: {
    title: 'Price Overlay',
    desc: 'Verificación de precios en Trade2 y veredicto NPC vs Mercado',
  },
  tools: {
    title: 'Herramientas In-Game',
    desc: 'Generador de Regex, Cheat-Sheet Overlay (F6) y Session Tracker (Div/h)',
  },
};

export function Topbar() {
  const activeSection = useBuildStore((state) => state.activeSection);
  const currentBuild = useBuildStore((state) => state.currentBuild);
  const loadSampleBuild = useBuildStore((state) => state.loadSampleBuild);
  const setActiveSection = useBuildStore((state) => state.setActiveSection);
  const isLoading = useBuildStore((state) => state.isLoading);

  const meta = SECTION_TITLES[activeSection];
  const displayDps = useMemo(() => {
    if (!currentBuild) return 0;
    const raw = Math.max(0, Math.round(currentBuild.computedStats.dpsEstimate || 0));
    return raw > 0 ? raw : estimateBaselineDpsFromBuild(currentBuild);
  }, [currentBuild]);

  return (
    <header className="flex items-center justify-between border-b border-poe-border bg-poe-panel/70 px-6 py-3.5">
      <div>
        <h1 className="text-lg font-semibold text-zinc-100">{meta.title}</h1>
        <p className="text-xs text-zinc-400">{meta.desc}</p>
      </div>

      <div className="flex items-center gap-3">
        {currentBuild && (
          <div className="hidden items-center gap-4 rounded-lg border border-poe-border bg-poe-bg px-3.5 py-1.5 text-xs md:flex">
            <span className="font-medium text-poe-goldBright">{currentBuild.name}</span>
            <span className="text-zinc-500">|</span>
            <span className="text-zinc-300">
              {currentBuild.passiveTree.allocatedNodeIds.length} nodos
            </span>
            <span className="text-zinc-500">|</span>
            <span className="flex items-center gap-1 text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              {displayDps.toLocaleString()} DPS
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void loadSampleBuild()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-poe-gold/40 bg-poe-gold/10 px-3 py-1.5 text-xs font-medium text-poe-goldBright transition hover:bg-poe-gold/20 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Cargar Ejemplo
        </button>

        {activeSection !== 'importer' && (
          <button
            type="button"
            onClick={() => setActiveSection('importer')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-poe-border bg-poe-bg px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500"
          >
            <Home className="h-3.5 w-3.5" />
            Cambiar build
          </button>
        )}
      </div>
    </header>
  );
}
