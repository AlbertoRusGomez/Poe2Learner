import { create } from 'zustand';
import { parseBuildJson } from '@/core/parser/buildParser';
import type {
  ActiveWeaponSet,
  AppSection,
  CharacterBuild,
  CraftingHandoff,
  EquipmentSlot,
  SavedBuildSummary,
} from '@/types';
import sampleBuildData from '../../data/sample-build.json';

const BROWSER_BUILDS_KEY = 'poe2.savedBuilds.v1';

function readBrowserBuilds(): CharacterBuild[] {
  try {
    const raw = window.localStorage.getItem(BROWSER_BUILDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CharacterBuild[]) : [];
  } catch {
    return [];
  }
}

function writeBrowserBuilds(builds: CharacterBuild[]): void {
  try {
    window.localStorage.setItem(BROWSER_BUILDS_KEY, JSON.stringify(builds));
  } catch {
    // ignore storage quota errors
  }
}

function toBuildSummary(b: CharacterBuild): SavedBuildSummary {
  return {
    id: b.id,
    name: b.name,
    class: b.class,
    ascendancy: b.ascendancy,
    level: b.level,
    updatedAt: new Date().toISOString(),
  };
}

interface DbCounts {
  builds: number;
  baseItems: number;
  affixes: number;
}

interface BuildStoreState {
  activeSection: AppSection;
  currentBuild: CharacterBuild | null;
  selectedSlot: EquipmentSlot | null;
  craftingHandoff: CraftingHandoff | null;
  activeWeaponSet: ActiveWeaponSet;
  savedBuilds: SavedBuildSummary[];
  dbCounts: DbCounts | null;
  isLoading: boolean;
  error: string | null;
  statusMessage: string | null;
  warnings: string[];

  setActiveSection: (section: AppSection) => void;
  setSelectedSlot: (slot: EquipmentSlot | null) => void;
  setActiveWeaponSet: (set: ActiveWeaponSet) => void;
  inspectSlot: (slot: EquipmentSlot, weaponSet?: ActiveWeaponSet) => void;
  openCraftingForSlot: (handoff: CraftingHandoff) => void;
  clearCraftingHandoff: () => void;
  clearMessages: () => void;

  initializeApp: () => Promise<void>;
  importBuildFromJson: (jsonText: string) => Promise<boolean>;
  loadSampleBuild: () => Promise<void>;
  loadSavedBuild: (id: string) => Promise<void>;
  deleteSavedBuild: (id: string) => Promise<void>;
}

export const useBuildStore = create<BuildStoreState>((set, get) => ({
  activeSection: 'importer',
  currentBuild: null,
  selectedSlot: null,
  craftingHandoff: null,
  activeWeaponSet: 1,
  savedBuilds: [],
  dbCounts: null,
  isLoading: false,
  error: null,
  statusMessage: null,
  warnings: [],

  setActiveSection: (section) => set({ activeSection: section }),

  setSelectedSlot: (slot) => set({ selectedSlot: slot }),

  setActiveWeaponSet: (activeWeaponSet) => set({ activeWeaponSet }),

  inspectSlot: (slot, weaponSet) =>
    set((state) => ({
      selectedSlot: slot,
      activeWeaponSet: weaponSet ?? state.activeWeaponSet,
      activeSection: 'character',
    })),

  openCraftingForSlot: (handoff) =>
    set({
      selectedSlot: handoff.slot === 'ring2' ? 'ring1' : handoff.slot,
      craftingHandoff: {
        ...handoff,
        slot: handoff.slot === 'ring2' ? 'ring1' : handoff.slot,
      },
      activeSection: 'crafting',
    }),

  clearCraftingHandoff: () => set({ craftingHandoff: null }),

  clearMessages: () => set({ error: null, statusMessage: null, warnings: [] }),

  initializeApp: async () => {
    const api = window.poe2Api;
    if (!api) {
      const localBuilds = readBrowserBuilds();
      set({ savedBuilds: localBuilds.map(toBuildSummary) });
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const [buildsRes, countsRes] = await Promise.all([
        api.builds.list(),
        api.db.getStatsCount(),
      ]);

      const savedBuilds = buildsRes.ok && buildsRes.data ? buildsRes.data : [];
      const dbCounts = countsRes.ok && countsRes.data ? countsRes.data : null;

      set({
        savedBuilds,
        dbCounts,
        isLoading: false,
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to initialize SQLite state',
      });
    }
  },

  importBuildFromJson: async (jsonText: string) => {
    set({ isLoading: true, error: null, statusMessage: null, warnings: [] });
    try {
      const { build, warnings } = parseBuildJson(jsonText);
      const api = window.poe2Api;

      if (api) {
        const saveRes = await api.builds.save(build);
        if (!saveRes.ok) {
          throw new Error(saveRes.error ?? 'Failed to persist build to SQLite');
        }
        const [listRes, countsRes] = await Promise.all([
          api.builds.list(),
          api.db.getStatsCount(),
        ]);
        set({
          savedBuilds: listRes.ok && listRes.data ? listRes.data : get().savedBuilds,
          dbCounts: countsRes.ok && countsRes.data ? countsRes.data : get().dbCounts,
        });
      } else {
        const existing = readBrowserBuilds().filter((b) => b.id !== build.id);
        const next = [build, ...existing];
        writeBrowserBuilds(next);
        set({ savedBuilds: next.map(toBuildSummary) });
      }

      set({
        currentBuild: build,
        selectedSlot: 'weapon1',
        activeWeaponSet: 1,
        activeSection: 'character',
        isLoading: false,
        warnings,
        statusMessage: `Imported "${build.name}" (Level ${build.level} ${build.ascendancy ?? build.class}).`,
      });
      return true;
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to import build JSON',
      });
      return false;
    }
  },

  loadSampleBuild: async () => {
    set({ isLoading: true, error: null, statusMessage: null, warnings: [] });
    try {
      const api = window.poe2Api;
      let build: CharacterBuild;

      if (api) {
        const res = await api.builds.loadSample();
        if (!res.ok || !res.data) {
          throw new Error(res.error ?? 'Could not load sample build from disk');
        }
        build = res.data;
        await api.builds.save(build);

        const [listRes, countsRes] = await Promise.all([
          api.builds.list(),
          api.db.getStatsCount(),
        ]);
        set({
          savedBuilds: listRes.ok && listRes.data ? listRes.data : get().savedBuilds,
          dbCounts: countsRes.ok && countsRes.data ? countsRes.data : get().dbCounts,
        });
      } else {
        build = sampleBuildData as CharacterBuild;
        const existing = readBrowserBuilds().filter((b) => b.id !== build.id);
        const next = [build, ...existing];
        writeBrowserBuilds(next);
        set({ savedBuilds: next.map(toBuildSummary) });
      }

      set({
        currentBuild: build,
        selectedSlot: 'weapon1',
        activeWeaponSet: 1,
        activeSection: 'character',
        isLoading: false,
        statusMessage: `Loaded sample build "${build.name}" (${build.ascendancy ?? build.class}).`,
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load sample build',
      });
    }
  },

  loadSavedBuild: async (id: string) => {
    const api = window.poe2Api;
    if (!api) {
      const found = readBrowserBuilds().find((b) => b.id === id);
      if (!found) {
        set({ error: 'Build guardada no encontrada.' });
        return;
      }
      set({
        currentBuild: found,
        selectedSlot: 'weapon1',
        activeWeaponSet: 1,
        activeSection: 'character',
        isLoading: false,
        statusMessage: `Loaded "${found.name}".`,
      });
      return;
    }

    set({ isLoading: true, error: null, statusMessage: null, warnings: [] });
    try {
      const res = await api.builds.get(id);
      if (!res.ok || !res.data) {
        throw new Error(res.error ?? 'Saved build not found');
      }

      set({
        currentBuild: res.data,
        selectedSlot: 'weapon1',
        activeWeaponSet: 1,
        activeSection: 'character',
        isLoading: false,
        statusMessage: `Loaded "${res.data.name}" from SQLite.`,
      });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load saved build',
      });
    }
  },

  deleteSavedBuild: async (id: string) => {
    const api = window.poe2Api;
    if (!api) {
      const next = readBrowserBuilds().filter((b) => b.id !== id);
      writeBrowserBuilds(next);
      set({
        savedBuilds: next.map(toBuildSummary),
        currentBuild: get().currentBuild?.id === id ? null : get().currentBuild,
      });
      return;
    }

    try {
      const res = await api.builds.delete(id);
      if (!res.ok) {
        throw new Error(res.error ?? 'Failed to delete build');
      }
      const [listRes, countsRes] = await Promise.all([
        api.builds.list(),
        api.db.getStatsCount(),
      ]);
      set({
        savedBuilds: listRes.ok && listRes.data ? listRes.data : [],
        dbCounts: countsRes.ok && countsRes.data ? countsRes.data : get().dbCounts,
        currentBuild: get().currentBuild?.id === id ? null : get().currentBuild,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to delete saved build',
      });
    }
  },
}));
