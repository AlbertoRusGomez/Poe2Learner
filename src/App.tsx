import { useEffect } from 'react';
import { CharacterView } from '@/components/character/CharacterView';
import { CraftingView } from '@/components/crafting/CraftingView';
import { HomeView } from '@/components/home/HomeView';
import { MarketProfitView } from '@/components/market/MarketProfitView';
import { Sidebar } from '@/components/layout/Sidebar';
import { StatusBar } from '@/components/layout/StatusBar';
import { Topbar } from '@/components/layout/Topbar';
import { OptimizerView } from '@/components/optimizer/OptimizerView';
import { PriceOverlayView } from '@/components/price-overlay/PriceOverlayView';
import { ToolsView } from '@/components/tools/ToolsView';
import { useBuildStore } from '@/store/useBuildStore';

export function App() {
  const activeSection = useBuildStore((state) => state.activeSection);
  const initializeApp = useBuildStore((state) => state.initializeApp);

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  if (activeSection === 'importer') {
    return <HomeView />;
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-poe-bg text-zinc-100">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />

        <main className="flex-1 overflow-y-auto p-6">
          {activeSection === 'character' && <CharacterView />}
          {activeSection === 'optimizer' && <OptimizerView />}
          {activeSection === 'crafting' && <CraftingView />}
          {activeSection === 'market' && <MarketProfitView />}
          {activeSection === 'price_overlay' && <PriceOverlayView />}
          {activeSection === 'tools' && <ToolsView />}
        </main>

        <StatusBar />
      </div>
    </div>
  );
}

export default App;
