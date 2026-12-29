import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';

export interface SystemHardwareInfo {
  cpuModel: string;
  cpuCores: number;
  cpuThreads: number;
  totalRamGb: number;
  freeRamGb: number;
  ramUsedPct: number;
  gpuName: string;
  vramGb: number | null;
  vramSource: 'nvidia-smi' | 'inferred' | 'unknown';
}

export interface CacheLocationInfo {
  id: string;
  label: string;
  path: string;
  sizeMb: number;
  kind: 'poe2' | 'nvidia' | 'amd' | 'd3d';
}

export interface Poe2ConfigSnapshot {
  found: boolean;
  configPath: string | null;
  gameRunning: boolean;
  hasBackup: boolean;
  backupAt: string | null;
  settings: Record<string, string>;
  shaderCacheMb: number;
  cacheLocations: CacheLocationInfo[];
}

export interface PerformanceEnvironment {
  hardware: SystemHardwareInfo;
  config: Poe2ConfigSnapshot;
}

export const SAFE_DISPLAY_KEYS = [
  'renderer_type',
  'resolution_width',
  'resolution_height',
  'fullscreen',
  'borderless_windowed_fullscreen',
  'vsync',
  'framerate_limit_enabled',
  'framerate_limit',
  'background_framerate_limit_enabled',
  'background_framerate_limit',
  'use_dynamic_resolution',
  'dynamic_resolution_fps',
  'use_dynamic_particle_culling2',
  'upscale',
  'upscale_quality',
  'upscale_resolution',
  'shadow_type',
  'global_illumination_detail',
  'light_quality',
  'water_detail',
  'screenspace_effects',
  'screenspace_effects_resolution',
  'bloom_strength',
  'time_manipulation_effects',
  'texture_quality',
  'texture_filtering',
  'reflex_mode',
  'screen_shake_v2',
] as const;

export const SAFE_SOUND_KEYS = ['channel_count', 'reverb_enabled2'] as const;

const SAFE_KEY_SET = new Set<string>([...SAFE_DISPLAY_KEYS, ...SAFE_SOUND_KEYS]);
const SOUND_KEY_SET = new Set<string>(SAFE_SOUND_KEYS);

function runCmd(file: string, args: string[], timeoutMs = 4000): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
      if (err) resolve('');
      else resolve((stdout ?? '').toString().trim());
    });
  });
}

function inferVramFromGpuName(gpuName: string): number | null {
  const name = gpuName.toLowerCase();
  if (/4090/.test(name)) return 24;
  if (/4080|3090|7900\s*xtx/.test(name)) return 16;
  if (/4070\s*ti\s*super|7900\s*xt|7800\s*xt|6800\s*xt|6800\b|6900|6950|4060\s*ti\s*16/.test(name)) return 16;
  if (/4070|3080\s*ti|3080\s*12|3060\b(?!\s*ti)|6700|6750|7700|arc\s*b580/.test(name)) return 12;
  if (/3080\b/.test(name)) return 10;
  if (/3060\s*ti|3070|4060|2080\b|2070|2060\s*super|6600|6650|7600|1070|1080|rx\s*5700|arc\s*a750/.test(name)) return 8;
  if (/1660|2060\b|1060\s*6|rx\s*580|rx\s*590|3050\s*8/.test(name)) return 6;
  if (/1650|1050\s*ti|3050\b|rx\s*570|6500/.test(name)) return 4;
  return null;
}

export async function detectHardwareSpecs(): Promise<SystemHardwareInfo> {
  const cpus = os.cpus();
  const cpuModel = (cpus[0]?.model ?? 'CPU desconocida').trim();
  const cpuThreads = Math.max(1, cpus.length);
  const cpuCores = Math.max(1, Math.round(cpuThreads / 2));

  const totalRamGb = Number((os.totalmem() / 1024 ** 3).toFixed(1));
  const freeRamGb = Number((os.freemem() / 1024 ** 3).toFixed(1));
  const ramUsedPct = Math.round(((totalRamGb - freeRamGb) / Math.max(0.1, totalRamGb)) * 100);

  let gpuName = 'GPU no detectada';
  let vramGb: number | null = null;
  let vramSource: SystemHardwareInfo['vramSource'] = 'unknown';

  if (process.platform === 'win32') {
    // Prefer nvidia-smi for exact VRAM (avoids WMI uint32 4 GB truncation)
    const nvsmi = await runCmd('nvidia-smi', [
      '--query-gpu=name,memory.total',
      '--format=csv,noheader,nounits',
    ]);
    if (nvsmi) {
      const firstLine = nvsmi.split(/\r?\n/)[0]?.trim();
      const [nName, nMemMb] = (firstLine ?? '').split(',').map((s) => s.trim());
      if (nName) {
        gpuName = nName;
        const mb = Number(nMemMb);
        if (Number.isFinite(mb) && mb > 500) {
          vramGb = Math.round(mb / 1024);
          vramSource = 'nvidia-smi';
        }
      }
    }

    if (gpuName === 'GPU no detectada') {
      const psOut = await runCmd('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "(Get-CimInstance Win32_VideoController | Where-Object { $_.Name -notmatch 'Basic|Virtual|Parsec|RDP' } | Select-Object -First 1).Name",
      ]);
      if (psOut) {
        gpuName = psOut.split(/\r?\n/)[0].trim();
      }
    }
  }

  if (vramGb === null && gpuName !== 'GPU no detectada') {
    const inferred = inferVramFromGpuName(gpuName);
    if (inferred !== null) {
      vramGb = inferred;
      vramSource = 'inferred';
    }
  }

  return {
    cpuModel,
    cpuCores,
    cpuThreads,
    totalRamGb,
    freeRamGb,
    ramUsedPct,
    gpuName,
    vramGb,
    vramSource,
  };
}

function candidateConfigPaths(): string[] {
  const home = os.homedir();
  const candidates = [
    path.join(home, 'OneDrive', 'Documentos', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(home, 'OneDrive', 'Documents', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(home, 'Documents', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
    path.join(home, 'Documentos', 'My Games', 'Path of Exile 2', 'poe2_production_Config.ini'),
  ];
  return Array.from(new Set(candidates));
}

export function detectPoe2ConfigPath(): string | null {
  for (const p of candidateConfigPaths()) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function getBackupPath(): string {
  const dir = path.join(app.getPath('userData'), 'config-backups');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'poe2_production_Config.backup.ini');
}

function getDirSizeMb(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const stack = [dirPath];
  let visited = 0;
  while (stack.length > 0 && visited < 4000) {
    const cur = stack.pop()!;
    visited += 1;
    try {
      const entries = fs.readdirSync(cur, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(cur, e.name);
        if (e.isDirectory()) stack.push(full);
        else if (e.isFile()) {
          total += fs.statSync(full).size;
        }
      }
    } catch {
      // ignore locked files
    }
  }
  return Number((total / (1024 * 1024)).toFixed(1));
}

function getCacheLocations(): CacheLocationInfo[] {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const out: CacheLocationInfo[] = [];

  // 1. Legacy/standalone PoE2 ShaderCache* folders
  const poeRoot = path.join(appData, 'Path of Exile 2');
  if (fs.existsSync(poeRoot)) {
    try {
      for (const e of fs.readdirSync(poeRoot, { withFileTypes: true })) {
        if (e.isDirectory() && /^ShaderCache/i.test(e.name)) {
          const full = path.join(poeRoot, e.name);
          out.push({
            id: `poe2-${e.name}`,
            label: `PoE2 ${e.name}`,
            path: full,
            sizeMb: getDirSizeMb(full),
            kind: 'poe2',
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 2. Modern driver shader caches (PoE2 DX12/Vulkan stores most shaders here)
  const driverCandidates: Array<{ id: string; label: string; dir: string; kind: CacheLocationInfo['kind'] }> = [
    { id: 'nvidia-dxcache', label: 'NVIDIA DXCache', dir: path.join(localAppData, 'NVIDIA', 'DXCache'), kind: 'nvidia' },
    { id: 'nvidia-glcache', label: 'NVIDIA GLCache', dir: path.join(localAppData, 'NVIDIA', 'GLCache'), kind: 'nvidia' },
    { id: 'amd-dxcache', label: 'AMD DxCache', dir: path.join(localAppData, 'AMD', 'DxCache'), kind: 'amd' },
    { id: 'amd-glcache', label: 'AMD GLCache', dir: path.join(localAppData, 'AMD', 'GLCache'), kind: 'amd' },
    { id: 'd3d-cache', label: 'Direct3D Cache', dir: path.join(localAppData, 'D3DSCache'), kind: 'd3d' },
  ];

  for (const c of driverCandidates) {
    if (!fs.existsSync(c.dir)) continue;
    const sizeMb = getDirSizeMb(c.dir);
    if (sizeMb > 0) {
      out.push({
        id: c.id,
        label: c.label,
        path: c.dir,
        sizeMb,
        kind: c.kind,
      });
    }
  }

  return out;
}

export async function isPoe2ProcessRunning(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const out = await runCmd('tasklist', ['/FI', 'IMAGENAME eq PathOfExile*', '/NH']);
  return /PathOfExile/i.test(out);
}

/**
 * Reads ONLY safe graphics/sound keys from `[DISPLAY]` and `[SOUND]`.
 * Never reads or returns personal account/auth/email settings.
 */
export function readSafePoe2Settings(configPath: string): Record<string, string> {
  const raw = fs.readFileSync(configPath, 'utf8');
  const settings: Record<string, string> = {};
  let section = '';

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    const secMatch = trimmed.match(/^\[(.+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim().toUpperCase();
      continue;
    }
    if (section !== 'DISPLAY' && section !== 'SOUND') continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (SAFE_KEY_SET.has(key)) {
      settings[key] = value;
    }
  }
  return settings;
}

export async function inspectPerformanceEnvironment(
  customConfigPath?: string | null
): Promise<PerformanceEnvironment> {
  const hardware = await detectHardwareSpecs();
  const configPath =
    customConfigPath && fs.existsSync(customConfigPath)
      ? customConfigPath
      : detectPoe2ConfigPath();
  const gameRunning = await isPoe2ProcessRunning();
  const backupPath = getBackupPath();
  const hasBackup = fs.existsSync(backupPath);
  const backupAt = hasBackup ? fs.statSync(backupPath).mtime.toISOString() : null;
  const cacheLocations = getCacheLocations();
  const shaderCacheMb = Number(
    cacheLocations.reduce((sum, c) => sum + c.sizeMb, 0).toFixed(1)
  );

  return {
    hardware,
    config: {
      found: Boolean(configPath),
      configPath,
      gameRunning,
      hasBackup,
      backupAt,
      settings: configPath ? readSafePoe2Settings(configPath) : {},
      shaderCacheMb,
      cacheLocations,
    },
  };
}

/**
 * Safely patches ONLY whitelisted graphics/audio keys inside `poe2_production_Config.ini`,
 * preserving every other section, key, order, and line ending. Always saves a backup first.
 */
export function applySafePoe2Settings(
  configPath: string,
  updates: Record<string, string>
): { updatedKeys: string[]; backupPath: string } {
  if (!fs.existsSync(configPath)) {
    throw new Error('No se encontró poe2_production_Config.ini en la ruta seleccionada.');
  }

  const sanitized: Record<string, string> = {};
  for (const [k, v] of Object.entries(updates)) {
    if (SAFE_KEY_SET.has(k) && typeof v === 'string' && !/[\r\n]/.test(v)) {
      sanitized[k] = v.trim();
    }
  }

  const keysToWrite = Object.keys(sanitized);
  if (keysToWrite.length === 0) {
    throw new Error('No hay ajustes válidos para aplicar.');
  }

  // Always save original backup once (or update if none exists)
  const backupPath = getBackupPath();
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(configPath, backupPath);
  }

  const raw = fs.readFileSync(configPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lines = raw.split(/\r?\n/);

  let section = '';
  const updated = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    const secMatch = trimmed.match(/^\[(.+)\]$/);

    if (secMatch) {
      // Before leaving DISPLAY or SOUND, append any missing target keys
      if (section === 'DISPLAY' || section === 'SOUND') {
        for (const k of keysToWrite) {
          if (updated.has(k)) continue;
          const belongsHere = section === 'SOUND' ? SOUND_KEY_SET.has(k) : !SOUND_KEY_SET.has(k);
          if (belongsHere) {
            out.push(`${k}=${sanitized[k]}`);
            updated.add(k);
          }
        }
      }
      section = secMatch[1].trim().toUpperCase();
      out.push(line);
      continue;
    }

    if (section === 'DISPLAY' || section === 'SOUND') {
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        if (key in sanitized) {
          out.push(`${key}=${sanitized[key]}`);
          updated.add(key);
          continue;
        }
      }
    }
    out.push(line);
  }

  // Flush any remaining keys if target section was the last section in file
  for (const k of keysToWrite) {
    if (!updated.has(k)) {
      const targetSec = SOUND_KEY_SET.has(k) ? '[SOUND]' : '[DISPLAY]';
      out.push(targetSec, `${k}=${sanitized[k]}`);
      updated.add(k);
    }
  }

  fs.writeFileSync(configPath, out.join(eol), 'utf8');
  return { updatedKeys: Array.from(updated), backupPath };
}

export function restorePoe2ConfigBackup(configPath: string): void {
  const backupPath = getBackupPath();
  if (!fs.existsSync(backupPath)) {
    throw new Error('No hay ninguna copia de seguridad previa guardada.');
  }
  fs.copyFileSync(backupPath, configPath);
}

/**
 * Safely deletes unlocked files inside detected PoE2/GPU shader cache folders
 * (leaving the folders themselves intact and silently skipping files locked by running apps).
 */
export function clearPoe2ShaderCache(): { freedMb: number; removedDirs: string[]; skippedLocked: number } {
  const locations = getCacheLocations();
  let freedMb = 0;
  let skippedLocked = 0;
  const removedDirs: string[] = [];

  for (const loc of locations) {
    if (!fs.existsSync(loc.path)) continue;
    let freedBytes = 0;

    const cleanDir = (dir: string) => {
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            cleanDir(full);
            try {
              fs.rmdirSync(full);
            } catch {
              // ignore non-empty
            }
          } else if (entry.isFile()) {
            try {
              const size = fs.statSync(full).size;
              fs.unlinkSync(full);
              freedBytes += size;
            } catch {
              skippedLocked += 1;
            }
          }
        }
      } catch {
        skippedLocked += 1;
      }
    };

    cleanDir(loc.path);
    if (freedBytes > 0) {
      freedMb += freedBytes / (1024 * 1024);
      removedDirs.push(`${loc.label} (${(freedBytes / (1024 * 1024)).toFixed(0)} MB)`);
    }
  }

  return {
    freedMb: Number(freedMb.toFixed(1)),
    removedDirs,
    skippedLocked,
  };
}
