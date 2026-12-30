import { contextBridge, ipcRenderer } from 'electron';
import type {
  ActiveWeaponSet,
  AiAnalyzeRequest,
  AiChatRequest,
  AiChatStepRequest,
  AiProvider,
  AiSettingsUpdate,
  CharacterBuild,
  EquipmentSlot,
  OverlaySettings,
  OverlayStatePayload,
  Poe2ApiBridge,
} from '../src/types';

const api: Poe2ApiBridge = {
  builds: {
    list: () => ipcRenderer.invoke('builds:list'),
    get: (id: string) => ipcRenderer.invoke('builds:get', id),
    save: (build: CharacterBuild) => ipcRenderer.invoke('builds:save', build),
    delete: (id: string) => ipcRenderer.invoke('builds:delete', id),
    loadSample: () => ipcRenderer.invoke('builds:loadSample'),
  },
  db: {
    getBaseItems: (slot?: EquipmentSlot) => ipcRenderer.invoke('db:getBaseItems', slot),
    getAffixes: (slot?: EquipmentSlot) => ipcRenderer.invoke('db:getAffixes', slot),
    getStatsCount: () => ipcRenderer.invoke('db:getStatsCount'),
  },
  analysis: {
    ping: () => ipcRenderer.invoke('analysis:ping'),
    analyze: (build: CharacterBuild, weaponSet?: ActiveWeaponSet) =>
      ipcRenderer.invoke('analysis:analyze', build, weaponSet),
  },
  ai: {
    getSettings: () => ipcRenderer.invoke('ai:getSettings'),
    saveSettings: (update: AiSettingsUpdate) => ipcRenderer.invoke('ai:saveSettings', update),
    clearKey: (provider: AiProvider) => ipcRenderer.invoke('ai:clearKey', provider),
    getLatestReport: (buildId: string, weaponSet: ActiveWeaponSet) =>
      ipcRenderer.invoke('ai:getLatestReport', buildId, weaponSet),
    saveReport: (report) => ipcRenderer.invoke('ai:saveReport', report),
    analyze: (request: AiAnalyzeRequest) => ipcRenderer.invoke('ai:analyze', request),
    chat: (request: AiChatRequest) => ipcRenderer.invoke('ai:chat', request),
    chatStep: (request: AiChatStepRequest) => ipcRenderer.invoke('ai:chatStep', request),
    transcribeAudio: (params) => ipcRenderer.invoke('ai:transcribeAudio', params),
  },
  crafting: {
    ping: () => ipcRenderer.invoke('crafting:ping'),
    previewPlaceholder: (slot: EquipmentSlot) =>
      ipcRenderer.invoke('crafting:previewPlaceholder', slot),
    generatePlan: (params: {
      targetSlot: EquipmentSlot;
      baseItemId: string;
      desiredAffixIds: string[];
      chosenIlvl?: number;
      build?: CharacterBuild | null;
    }) => ipcRenderer.invoke('crafting:generatePlan', params),
  },
  price: {
    getLeagues: () => ipcRenderer.invoke('price:getLeagues'),
    getSettings: () => ipcRenderer.invoke('price:getSettings'),
    saveSettings: (update: Partial<OverlaySettings>) =>
      ipcRenderer.invoke('price:saveSettings', update),
    setOverlayEnabled: (enabled: boolean) =>
      ipcRenderer.invoke('price:setOverlayEnabled', enabled),
    getOverlayState: () => ipcRenderer.invoke('price:getOverlayState'),
    checkItemText: (
      rawText: string,
      options?: { league?: string; status?: OverlaySettings['status']; forceRefresh?: boolean }
    ) => ipcRenderer.invoke('price:checkItemText', rawText, options),
    checkClipboard: () => ipcRenderer.invoke('price:checkClipboard'),
    getHistory: () => ipcRenderer.invoke('price:getHistory'),
    resetSession: () => ipcRenderer.invoke('price:resetSession'),
    checkMarketQuery: (params) => ipcRenderer.invoke('price:checkMarketQuery', params),
    onOverlayUpdate: (callback: (payload: OverlayStatePayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: OverlayStatePayload) => {
        callback(payload);
      };
      ipcRenderer.on('overlay:update', listener);
      return () => {
        ipcRenderer.removeListener('overlay:update', listener);
      };
    },
  },
  pob2: {
    getStatus: () => ipcRenderer.invoke('pob2:getStatus'),
    calculateBuildDps: (build: CharacterBuild, weaponSet?: ActiveWeaponSet) =>
      ipcRenderer.invoke('pob2:calculateBuildDps', build, weaponSet),
    listLocalBuilds: () => ipcRenderer.invoke('pob2:listLocalBuilds'),
    readBuildFile: (filePath: string) => ipcRenderer.invoke('pob2:readBuildFile', filePath),
    decodeCode: (code: string) => ipcRenderer.invoke('pob2:decodeCode', code),
  },
  tracker: {
    getState: () => ipcRenderer.invoke('tracker:getState'),
    start: () => ipcRenderer.invoke('tracker:start'),
    stop: () => ipcRenderer.invoke('tracker:stop'),
    reset: () => ipcRenderer.invoke('tracker:reset'),
    pickLogFile: () => ipcRenderer.invoke('tracker:pickLogFile'),
    onUpdate: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, state: Parameters<typeof callback>[0]) => {
        callback(state);
      };
      ipcRenderer.on('tracker:update', listener);
      return () => {
        ipcRenderer.removeListener('tracker:update', listener);
      };
    },
  },
  cheatsheet: {
    toggle: () => ipcRenderer.invoke('cheatsheet:toggle'),
    hide: () => ipcRenderer.invoke('cheatsheet:hide'),
    getState: () => ipcRenderer.invoke('cheatsheet:getState'),
    setShortcut: (accelerator: string) => ipcRenderer.invoke('cheatsheet:setShortcut', accelerator),
  },
  perf: {
    detect: (customConfigPath?: string | null) =>
      ipcRenderer.invoke('perf:detect', customConfigPath),
    pickConfig: () => ipcRenderer.invoke('perf:pickConfig'),
    applySettings: (params: { configPath: string; settings: Record<string, string> }) =>
      ipcRenderer.invoke('perf:applySettings', params),
    restoreBackup: (configPath: string) => ipcRenderer.invoke('perf:restoreBackup', configPath),
    clearShaderCache: (configPath?: string | null) =>
      ipcRenderer.invoke('perf:clearShaderCache', configPath),
  },
};

contextBridge.exposeInMainWorld('poe2Api', api);
