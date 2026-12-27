import { Sparkles, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getEquipmentForWeaponSet, hasWeaponSet3 } from '@/core/stats/statsCalculator';
import { useBuildStore } from '@/store/useBuildStore';
import type { EquipmentSlot, EquippedItem } from '@/types';
import { EquipmentGrid, SLOT_LABELS } from './EquipmentGrid';
import { ItemTooltipCard } from './ItemTooltipCard';
import { SkillsPanel } from './SkillsPanel';
import { StatsSummary } from './StatsSummary';

export function CharacterView() {
  const currentBuild = useBuildStore((state) => state.currentBuild);
  const selectedSlot = useBuildStore((state) => state.selectedSlot);
  const setSelectedSlot = useBuildStore((state) => state.setSelectedSlot);
  const activeWeaponSet = useBuildStore((state) => state.activeWeaponSet);
  const setActiveWeaponSet = useBuildStore((state) => state.setActiveWeaponSet);
  const setActiveSection = useBuildStore((state) => state.setActiveSection);
  const loadSampleBuild = useBuildStore((state) => state.loadSampleBuild);

  const hasSet3 = hasWeaponSet3(currentBuild);
  const [pob2SkillDps, setPob2SkillDps] = useState<Record<string, number> | null>(null);
  const [pob2TotalDps, setPob2TotalDps] = useState<number>(0);
  const [pob2StatusLabel, setPob2StatusLabel] = useState<string | null>(null);
  const [isCalculatingPob2, setIsCalculatingPob2] = useState(false);

  // Reset to SET I when loading a build without SET III so we never stay on a hidden tab.
  useEffect(() => {
    if (activeWeaponSet === 3 && !hasSet3) {
      setActiveWeaponSet(1);
    }
  }, [activeWeaponSet, hasSet3, setActiveWeaponSet]);

  // Inside Electron desktop, query real PoB2 Headless DPS once for Stats, Topbar & Skills
  useEffect(() => {
    if (!currentBuild) {
      setPob2SkillDps(null);
      setPob2TotalDps(0);
      setPob2StatusLabel(null);
      setIsCalculatingPob2(false);
      return;
    }

    let cancelled = false;
    const api = window.poe2Api;
    if (!api?.pob2) {
      setPob2SkillDps(null);
      setPob2TotalDps(0);
      setPob2StatusLabel(null);
      return;
    }

    setIsCalculatingPob2(true);
    void api.pob2
      .getStatus()
      .then((statusRes) => {
        if (cancelled) return;
        if (!statusRes.ok || !statusRes.data?.available) {
          setPob2SkillDps(null);
          setPob2TotalDps(0);
          setPob2StatusLabel(statusRes.data?.reason ?? 'PoB2 Headless no detectado');
          setIsCalculatingPob2(false);
          return;
        }

        return api.pob2.calculateBuildDps(currentBuild, activeWeaponSet).then((dpsRes) => {
          if (cancelled) return;
          if (dpsRes.ok && dpsRes.data) {
            setPob2SkillDps(dpsRes.data.skillDps);
            setPob2TotalDps(dpsRes.data.totalDps);
            setPob2StatusLabel('DPS real (PoB2 Headless)');
          } else {
            setPob2SkillDps(null);
            setPob2TotalDps(0);
            setPob2StatusLabel(dpsRes.error ?? 'Error al calcular en PoB2');
          }
          setIsCalculatingPob2(false);
        });
      })
      .catch(() => {
        if (!cancelled) {
          setIsCalculatingPob2(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeWeaponSet, currentBuild]);

  const effectiveEquipment = useMemo<Record<EquipmentSlot, EquippedItem | null> | null>(() => {
    if (!currentBuild) return null;
    return getEquipmentForWeaponSet(currentBuild, activeWeaponSet);
  }, [activeWeaponSet, currentBuild]);

  if (!currentBuild || !effectiveEquipment) {
    return (
      <div className="flex min-h-[460px] flex-col items-center justify-center rounded-xl border border-dashed border-poe-border bg-poe-panel/60 p-8 text-center">
        <h2 className="text-lg font-semibold text-zinc-100">
          Ninguna build cargada todavía
        </h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-zinc-400">
          Importa un JSON desde la vista Importer o carga la build de ejemplo de Path of Exile 2 para inspeccionar el equipo, las resistencias y los afijos.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void loadSampleBuild()}
            className="inline-flex items-center gap-2 rounded-lg bg-poe-gold px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-poe-goldBright"
          >
            <Sparkles className="h-4 w-4" />
            Cargar build de ejemplo
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('importer')}
            className="inline-flex items-center gap-2 rounded-lg border border-poe-border bg-poe-bg px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500"
          >
            <Upload className="h-4 w-4" />
            Ir al inicio
          </button>
        </div>
      </div>
    );
  }

  const activeSlot = selectedSlot ?? 'weapon1';
  const activeItem = effectiveEquipment[activeSlot];
  const isWeaponSlot = activeSlot === 'weapon1' || activeSlot === 'weapon2';
  const setLabelSuffix =
    isWeaponSlot ? ` (SET ${activeWeaponSet === 1 ? 'I' : activeWeaponSet === 2 ? 'II' : 'III'})` : '';

  return (
    <div className="space-y-6">
      <StatsSummary
        build={currentBuild}
        pob2TotalDps={pob2TotalDps}
        pob2StatusLabel={pob2StatusLabel}
        isCalculatingPob2={isCalculatingPob2}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <EquipmentGrid
            equipment={effectiveEquipment}
            selectedSlot={activeSlot}
            onSelectSlot={setSelectedSlot}
            activeWeaponSet={activeWeaponSet}
            onSelectWeaponSet={setActiveWeaponSet}
            hasSet3={hasSet3}
          />
        </div>
        <div className="xl:col-span-5">
          <ItemTooltipCard
            item={activeItem}
            slotLabel={`${SLOT_LABELS[activeSlot]}${setLabelSuffix}`}
          />
        </div>
      </div>

      <SkillsPanel
        build={currentBuild}
        pob2SkillDps={pob2SkillDps}
        pob2StatusLabel={pob2StatusLabel}
        isCalculatingPob2={isCalculatingPob2}
      />
    </div>
  );
}
