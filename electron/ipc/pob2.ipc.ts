import { spawn } from 'child_process';
import { ipcMain } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { exportBuildToPoB2Xml } from '../../src/core/pob2/pob2XmlExporter';
import type { ActiveWeaponSet, CharacterBuild } from '../../src/types/build';
import type {
  IpcResult,
  Pob2DpsResult,
  Pob2EngineStatus,
  Pob2LocalBuildEntry,
} from '../../src/types/ipc';

function findExistingFile(candidates: string[]): string | undefined {
  return candidates.find((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
}

function detectPoB2Environment(): Pob2EngineStatus {
  const envPob = process.env.POB2_PATH?.trim();
  const localApp = process.env.LOCALAPPDATA ?? '';
  const programFiles = process.env.PROGRAMFILES ?? 'C:\\Program Files';
  const programFilesX86 = process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';

  const pobCandidates = [
    ...(envPob ? [envPob] : []),
    path.join(localApp, 'Programs', 'Path of Building Community (PoE2)'),
    path.join(programFiles, 'Path of Building Community (PoE2)'),
    path.join(programFilesX86, 'Path of Building Community (PoE2)'),
  ].filter(Boolean);

  const pobPath = findExistingFile(
    pobCandidates.map((dir) => path.join(dir, 'src', 'HeadlessWrapper.lua'))
  );
  const pobRoot = pobPath ? path.dirname(path.dirname(pobPath)) : undefined;

  const luajitCandidates = [
    ...(process.env.LUAJIT_PATH ? [process.env.LUAJIT_PATH] : []),
    ...(pobRoot ? [path.join(pobRoot, 'luajit.exe'), path.join(pobRoot, 'lua51.dll')] : []),
    path.join(localApp, 'Programs', 'LuaJIT', 'luajit.exe'),
  ].filter(Boolean);

  const luajitPath = findExistingFile(
    luajitCandidates.filter((p) => p.toLowerCase().endsWith('.exe'))
  );

  if (!pobRoot) {
    return {
      available: false,
      reason:
        'No se encontró Path of Building PoE2 (src/HeadlessWrapper.lua). Define POB2_PATH o instala PoB2 Community.',
    };
  }

  if (!luajitPath) {
    return {
      available: false,
      pobPath: pobRoot,
      reason:
        'Se detectó PoB2, pero falta el ejecutable luajit.exe (define LUAJIT_PATH para habilitar el cálculo real).',
    };
  }

  return {
    available: true,
    pobPath: pobRoot,
    luajitPath,
  };
}

function runPoB2Headless(
  status: Pob2EngineStatus,
  xml: string,
  skillCount: number
): Promise<Pob2DpsResult> {
  return new Promise((resolve, reject) => {
    if (!status.pobPath || !status.luajitPath) {
      reject(new Error('PoB2 Headless no está disponible.'));
      return;
    }

    const tmpXml = path.join(os.tmpdir(), `poe2w-pob-${Date.now()}.xml`);
    const tmpLua = path.join(os.tmpdir(), `poe2w-pob-${Date.now()}.lua`);

    const luaScript = `
package.path = [[${status.pobPath.replace(/\\/g, '/')}/src/?.lua;]] .. package.path
dofile([[${status.pobPath.replace(/\\/g, '/')}/src/HeadlessWrapper.lua]])

local f = assert(io.open([[${tmpXml.replace(/\\/g, '/')}]], "r"))
local xml = f:read("*all")
f:close()

loadBuildFromXML(xml, "PoE2Widget")
local out = {}
for i = 1, ${Math.max(1, skillCount)} do
  pcall(function()
    build.mainSocketGroup = i
    build.calcsTab:BuildOutput()
    local grp = build.skillsTab.socketGroupList[i]
    local name = grp and grp.displayLabel
    if not name or name == "" then
      local active = grp and grp.mainActiveSkill
      name = (active and active.activeEffect and active.activeEffect.grantedEffect and active.activeEffect.grantedEffect.name) or ("Skill" .. i)
    end
    local mo = build.calcsTab.mainOutput or {}
    local dps = mo.CombinedDPS or mo.FullDPS or mo.TotalDPS or mo.TotalDotDPS or mo.WithBleedDPS or mo.WithPoisonDPS or mo.WithIgniteDPS or mo.AverageDamage or 0
    table.insert(out, tostring(name) .. "\\t" .. tostring(math.floor(dps)))
  end)
end
print("POB2_RESULT_START")
for _, line in ipairs(out) do print(line) end
print("POB2_RESULT_END")
`;

    try {
      fs.writeFileSync(tmpXml, xml, 'utf-8');
      fs.writeFileSync(tmpLua, luaScript, 'utf-8');
    } catch (err) {
      reject(err);
      return;
    }

    const cleanup = () => {
      try {
        if (fs.existsSync(tmpXml)) fs.unlinkSync(tmpXml);
        if (fs.existsSync(tmpLua)) fs.unlinkSync(tmpLua);
      } catch {
        // ignore
      }
    };

    const proc = spawn(status.luajitPath, [tmpLua], {
      cwd: path.join(status.pobPath, 'src'),
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill();
      cleanup();
      reject(new Error('Tiempo de espera agotado ejecutando PoB2 Headless.'));
    }, 15000);

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      cleanup();
      const start = stdout.indexOf('POB2_RESULT_START');
      const end = stdout.indexOf('POB2_RESULT_END');
      if (code !== 0 || start === -1 || end === -1) {
        reject(new Error(`PoB2 Headless terminó con error (${code}): ${stderr.slice(0, 200)}`));
        return;
      }

      const body = stdout
        .slice(start + 'POB2_RESULT_START'.length, end)
        .trim()
        .split(/\r?\n/)
        .filter(Boolean);

      const skillDps: Record<string, number> = {};
      let totalDps = 0;

      for (const line of body) {
        const [name, rawVal] = line.split('\t');
        const val = Number(rawVal);
        if (name && Number.isFinite(val) && val > 0) {
          skillDps[name] = val;
          totalDps = Math.max(totalDps, val);
        }
      }

      resolve({
        totalDps,
        skillDps,
        source: 'pob2',
      });
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      cleanup();
      reject(err);
    });
  });
}

function getLocalBuildRoots(): Array<{ dir: string; source: 'pob2' | 'game_planner' }> {
  const home = os.homedir();
  const docs = path.join(home, 'Documents');
  const oneDriveDocs = process.env.OneDrive ? path.join(process.env.OneDrive, 'Documents') : '';
  const roots: Array<{ dir: string; source: 'pob2' | 'game_planner' }> = [
    { dir: path.join(docs, 'Path of Building (PoE2)', 'Builds'), source: 'pob2' },
    { dir: path.join(docs, 'My Games', 'Path of Building (PoE2)', 'Builds'), source: 'pob2' },
    { dir: path.join(docs, 'My Games', 'Path of Exile 2', 'BuildPlanner'), source: 'game_planner' },
  ];
  if (oneDriveDocs) {
    roots.push(
      { dir: path.join(oneDriveDocs, 'Path of Building (PoE2)', 'Builds'), source: 'pob2' },
      { dir: path.join(oneDriveDocs, 'My Games', 'Path of Exile 2', 'BuildPlanner'), source: 'game_planner' }
    );
  }
  return roots;
}

function scanBuildFiles(
  rootDir: string,
  source: 'pob2' | 'game_planner',
  maxDepth = 2
): Pob2LocalBuildEntry[] {
  const results: Pob2LocalBuildEntry[] = [];
  const allowedExt = source === 'pob2' ? ['.xml'] : ['.build', '.json'];

  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const lower = entry.name.toLowerCase();
      if (!allowedExt.some((ext) => lower.endsWith(ext))) continue;

      try {
        const stat = fs.statSync(fullPath);
        results.push({
          name: entry.name.replace(/\.(xml|build|json)$/i, ''),
          filePath: fullPath,
          folder: path.relative(rootDir, dir) || 'Builds',
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          source,
        });
      } catch {
        // ignore unreadable entry
      }
    }
  };

  walk(rootDir, 0);
  return results;
}

export function registerPob2IpcHandlers(): void {
  ipcMain.handle('pob2:getStatus', (): IpcResult<Pob2EngineStatus> => {
    return { ok: true, data: detectPoB2Environment() };
  });

  ipcMain.handle('pob2:listLocalBuilds', (): IpcResult<Pob2LocalBuildEntry[]> => {
    try {
      const seenPaths = new Set<string>();
      const all: Pob2LocalBuildEntry[] = [];
      for (const root of getLocalBuildRoots()) {
        if (!fs.existsSync(root.dir)) continue;
        for (const item of scanBuildFiles(root.dir, root.source)) {
          const norm = item.filePath.toLowerCase();
          if (seenPaths.has(norm)) continue;
          seenPaths.add(norm);
          all.push(item);
        }
      }
      all.sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());
      return { ok: true, data: all };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Error escaneando builds locales.',
      };
    }
  });

  ipcMain.handle(
    'pob2:readBuildFile',
    (_event, filePath: string): IpcResult<{ name: string; content: string }> => {
      try {
        const resolved = path.resolve(filePath);
        if (!fs.existsSync(resolved)) {
          return { ok: false, error: 'El archivo seleccionado ya no existe.' };
        }
        const content = fs.readFileSync(resolved, 'utf-8').replace(/^\uFEFF/, '');
        const name = path.basename(resolved).replace(/\.(xml|build|json)$/i, '');
        return { ok: true, data: { name, content } };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo leer el archivo de build.',
        };
      }
    }
  );

  ipcMain.handle('pob2:decodeCode', (_event, code: string): IpcResult<string> => {
    try {
      const cleaned = code.trim().replace(/\s+/g, '');
      if (!cleaned) {
        return { ok: false, error: 'Pega un código de exportación de PoB2.' };
      }
      if (cleaned.startsWith('<?xml') || cleaned.startsWith('<PathOfBuilding')) {
        return { ok: true, data: cleaned };
      }
      const base64 = cleaned.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const buf = Buffer.from(padded, 'base64');
      const xml = zlib.inflateSync(buf).toString('utf-8');
      if (!xml.includes('<PathOfBuilding')) {
        return {
          ok: false,
          error: 'El código descomprimido no corresponde a una build de Path of Building 2.',
        };
      }
      return { ok: true, data: xml };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Código de PoB2 inválido: ${err.message}`
            : 'No se pudo decodificar el código de PoB2.',
      };
    }
  });

  ipcMain.handle(
    'pob2:calculateBuildDps',
    async (
      _event,
      build: CharacterBuild,
      weaponSet: ActiveWeaponSet = 1
    ): Promise<IpcResult<Pob2DpsResult>> => {
      const status = detectPoB2Environment();
      if (!status.available) {
        return {
          ok: false,
          error: status.reason ?? 'PoB2 Headless no disponible.',
        };
      }

      try {
        const xml = exportBuildToPoB2Xml(build, weaponSet);
        const result = await runPoB2Headless(status, xml, build.skills.length);
        return { ok: true, data: result };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Error ejecutando PoB2 Headless',
        };
      }
    }
  );
}
