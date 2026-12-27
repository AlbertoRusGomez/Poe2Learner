import { spawn, type ChildProcessByStdio } from 'child_process';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import type { Readable, Writable } from 'stream';

type ProbeStatus = 'SENT' | 'READY_TO_COPY' | 'NOT_POE' | 'BUSY' | 'ERROR';

let worker: ChildProcessByStdio<Writable, Readable, null> | null = null;
let ready = false;
let stdoutBuffer = '';
let pendingResolve: ((status: ProbeStatus) => void) | null = null;
let pendingTimeout: NodeJS.Timeout | null = null;

function resolveWorkerScriptPath(): string {
  const segments = ['electron', 'overlay', 'autoHoverWorker.ps1'];
  const candidates = [
    path.join(process.resourcesPath ?? '', ...segments),
    path.join(app.getAppPath(), ...segments),
    path.resolve(__dirname, '..', '..', ...segments),
    path.resolve(__dirname, 'autoHoverWorker.ps1'),
    path.resolve(process.cwd(), ...segments),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error('Could not locate electron/overlay/autoHoverWorker.ps1');
}

function clearPending(status: ProbeStatus): void {
  if (pendingTimeout) {
    clearTimeout(pendingTimeout);
    pendingTimeout = null;
  }
  const resolve = pendingResolve;
  pendingResolve = null;
  if (resolve) resolve(status);
}

export function startAutoHoverWorker(): void {
  if (process.platform !== 'win32') return;
  if (worker && !worker.killed) return;

  let scriptPath: string;
  try {
    scriptPath = resolveWorkerScriptPath();
  } catch (err) {
    console.error('[PriceOverlay] Auto-Hover script missing:', err);
    return;
  }

  ready = false;
  stdoutBuffer = '';

  const proc = spawn(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', scriptPath],
    {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    }
  );
  worker = proc;

  proc.stdout.on('data', (chunk: Buffer) => {
    stdoutBuffer += chunk.toString('utf8');
    let idx = stdoutBuffer.indexOf('\n');
    while (idx !== -1) {
      const line = stdoutBuffer.slice(0, idx).trim();
      stdoutBuffer = stdoutBuffer.slice(idx + 1);
      if (line === 'READY') {
        ready = true;
        console.log('[PriceOverlay] Auto-Hover Win32 worker ready');
      } else if (
        line === 'SENT' ||
        line === 'READY_TO_COPY' ||
        line === 'NOT_POE' ||
        line === 'BUSY' ||
        line === 'ERROR'
      ) {
        clearPending(line);
      }
      idx = stdoutBuffer.indexOf('\n');
    }
  });

  proc.on('exit', () => {
    ready = false;
    if (worker === proc) worker = null;
    clearPending('ERROR');
  });

  proc.on('error', () => {
    ready = false;
    if (worker === proc) worker = null;
    clearPending('ERROR');
  });
}

export function stopAutoHoverWorker(): void {
  const proc = worker;
  if (!proc) return;
  try {
    proc.stdin.write('QUIT\n');
    proc.kill();
  } catch {
    // ignore
  }
  worker = null;
  ready = false;
  clearPending('ERROR');
}

function sendWorkerCommand(cmd: 'IS_POE' | 'CHECK'): Promise<ProbeStatus> {
  if (process.platform !== 'win32') return Promise.resolve('NOT_POE');
  const proc = worker;
  if (!proc || proc.killed) {
    startAutoHoverWorker();
    return Promise.resolve('BUSY');
  }
  if (!ready || pendingResolve) {
    return Promise.resolve('BUSY');
  }

  return new Promise<ProbeStatus>((resolve) => {
    pendingResolve = resolve;
    pendingTimeout = setTimeout(() => {
      clearPending('ERROR');
    }, 350);
    try {
      proc.stdin.write(`${cmd}\n`);
    } catch {
      clearPending('ERROR');
    }
  });
}

export function checkPoEForeground(): Promise<ProbeStatus> {
  return sendWorkerCommand('IS_POE');
}

export function probeHoverCopy(): Promise<ProbeStatus> {
  return sendWorkerCommand('CHECK');
}
