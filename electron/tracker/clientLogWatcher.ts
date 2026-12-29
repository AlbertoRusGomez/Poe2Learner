import fs from 'fs';
import path from 'path';

export interface SessionTrackerEvent {
  id: string;
  timestamp: string;
  kind: 'area' | 'death' | 'level_up';
  label: string;
  area?: string;
}

export interface SessionTrackerState {
  running: boolean;
  logPath: string | null;
  logFound: boolean;
  startedAt: string | null;
  elapsedSeconds: number;
  currentArea: string | null;
  currentAreaEnteredAt: string | null;
  mapsCompleted: number;
  avgMapSeconds: number;
  deaths: number;
  levelUps: number;
  events: SessionTrackerEvent[];
}

const CANDIDATE_LOG_PATHS = [
  'C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt',
  'C:\\Program Files\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt',
  'C:\\Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
  'D:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
  'E:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt',
  'D:\\Games\\Path of Exile 2\\logs\\Client.txt',
];

const NON_MAP_AREAS = /hideout|encampment|refuge|keep|town|caravan|clearfell|ziggurat|kingsmarch/i;

export class ClientLogWatcher {
  private logPath: string | null = null;
  private offset = 0;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private startedAtMs: number | null = null;
  private currentArea: string | null = null;
  private currentAreaStartMs: number | null = null;
  private mapDurationsMs: number[] = [];
  private mapsCompleted = 0;
  private deaths = 0;
  private levelUps = 0;
  private events: SessionTrackerEvent[] = [];
  private onUpdate?: (state: SessionTrackerState) => void;

  constructor(onUpdate?: (state: SessionTrackerState) => void) {
    this.onUpdate = onUpdate;
    this.logPath = this.detectDefaultLogPath();
  }

  private detectDefaultLogPath(): string | null {
    for (const p of CANDIDATE_LOG_PATHS) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  public setLogPath(filePath: string): void {
    const resolved = path.resolve(filePath);
    if (fs.existsSync(resolved)) {
      this.logPath = resolved;
      const stat = fs.statSync(resolved);
      this.offset = stat.size;
      this.emit();
    }
  }

  public start(): SessionTrackerState {
    if (!this.logPath || !fs.existsSync(this.logPath)) {
      this.logPath = this.detectDefaultLogPath();
    }
    if (this.running) return this.getState();

    this.running = true;
    if (!this.startedAtMs) this.startedAtMs = Date.now();
    if (this.logPath && fs.existsSync(this.logPath)) {
      try {
        this.offset = fs.statSync(this.logPath).size;
      } catch {
        this.offset = 0;
      }
    }

    // Lightweight 2s tailer (pure file read, zero memory inspection, 100% ToS-safe)
    this.timer = setInterval(() => this.pollNewLines(), 2000);
    this.emit();
    return this.getState();
  }

  public stop(): SessionTrackerState {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.emit();
    return this.getState();
  }

  public reset(): SessionTrackerState {
    this.startedAtMs = this.running ? Date.now() : null;
    this.currentArea = null;
    this.currentAreaStartMs = null;
    this.mapDurationsMs = [];
    this.mapsCompleted = 0;
    this.deaths = 0;
    this.levelUps = 0;
    this.events = [];
    if (this.logPath && fs.existsSync(this.logPath)) {
      try {
        this.offset = fs.statSync(this.logPath).size;
      } catch {
        this.offset = 0;
      }
    }
    this.emit();
    return this.getState();
  }

  public getState(): SessionTrackerState {
    const elapsedSeconds = this.startedAtMs
      ? Math.max(0, Math.round((Date.now() - this.startedAtMs) / 1000))
      : 0;
    const avgMapSeconds =
      this.mapDurationsMs.length > 0
        ? Math.round(
            this.mapDurationsMs.reduce((s, v) => s + v, 0) /
              this.mapDurationsMs.length /
              1000
          )
        : 0;

    return {
      running: this.running,
      logPath: this.logPath,
      logFound: Boolean(this.logPath && fs.existsSync(this.logPath)),
      startedAt: this.startedAtMs ? new Date(this.startedAtMs).toISOString() : null,
      elapsedSeconds,
      currentArea: this.currentArea,
      currentAreaEnteredAt: this.currentAreaStartMs
        ? new Date(this.currentAreaStartMs).toISOString()
        : null,
      mapsCompleted: this.mapsCompleted,
      avgMapSeconds,
      deaths: this.deaths,
      levelUps: this.levelUps,
      events: this.events.slice(0, 40),
    };
  }

  private pushEvent(ev: Omit<SessionTrackerEvent, 'id' | 'timestamp'>): void {
    this.events.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...ev,
    });
    if (this.events.length > 50) this.events.length = 50;
  }

  private pollNewLines(): void {
    if (!this.running || !this.logPath || !fs.existsSync(this.logPath)) return;
    try {
      const stat = fs.statSync(this.logPath);
      if (stat.size < this.offset) {
        this.offset = 0;
      }
      if (stat.size === this.offset) return;

      const bytesToRead = Math.min(stat.size - this.offset, 128 * 1024);
      const fd = fs.openSync(this.logPath, 'r');
      const buf = Buffer.alloc(bytesToRead);
      try {
        fs.readSync(fd, buf, 0, bytesToRead, this.offset);
      } finally {
        fs.closeSync(fd);
      }
      this.offset += bytesToRead;

      const text = buf.toString('utf8');
      const lines = text.split(/\r?\n/).filter(Boolean);
      let changed = false;

      for (const line of lines) {
        // Area entry line: ": You have entered <Area Name>."
        const enterMatch = line.match(/:\s*You have entered\s+(.+?)\.\s*$/i);
        if (enterMatch?.[1]) {
          const nextArea = enterMatch[1].trim();
          const now = Date.now();
          if (
            this.currentArea &&
            this.currentAreaStartMs &&
            !NON_MAP_AREAS.test(this.currentArea) &&
            nextArea !== this.currentArea
          ) {
            const duration = now - this.currentAreaStartMs;
            if (duration >= 15000 && duration <= 3600 * 1000) {
              this.mapDurationsMs.push(duration);
              this.mapsCompleted += 1;
            }
          }
          this.currentArea = nextArea;
          this.currentAreaStartMs = now;
          this.pushEvent({ kind: 'area', label: `Entraste en ${nextArea}`, area: nextArea });
          changed = true;
          continue;
        }

        if (/:\s*.+\s+has been slain\./i.test(line)) {
          this.deaths += 1;
          this.pushEvent({ kind: 'death', label: `Muerte en ${this.currentArea ?? 'mapa'}` });
          changed = true;
          continue;
        }

        const lvlMatch = line.match(/:\s*(.+?)\s+is now level\s+(\d+)/i);
        if (lvlMatch) {
          this.levelUps += 1;
          this.pushEvent({ kind: 'level_up', label: `¡Nivel ${lvlMatch[2]}!` });
          changed = true;
        }
      }

      if (changed) this.emit();
    } catch {
      // Ignore transient file read locks
    }
  }

  private emit(): void {
    this.onUpdate?.(this.getState());
  }
}
