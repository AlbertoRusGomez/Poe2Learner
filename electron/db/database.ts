import Database from 'better-sqlite3';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';

let dbInstance: Database.Database | null = null;

function resolveAssetPath(...segments: string[]): string {
  const candidates = [
    path.join(process.resourcesPath ?? '', ...segments),
    path.join(app.getAppPath(), ...segments),
    path.resolve(__dirname, '..', '..', ...segments),
    path.resolve(process.cwd(), ...segments),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(`Could not locate asset: ${segments.join('/')}`);
}

export function getDatabase(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const userDataDir = app.getPath('userData');
  if (!fs.existsSync(userDataDir)) {
    fs.mkdirSync(userDataDir, { recursive: true });
  }

  const dbPath = path.join(userDataDir, 'poe2-optimizer.db');
  dbInstance = new Database(dbPath);

  const schemaPath = resolveAssetPath('electron', 'db', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  dbInstance.exec(schemaSql);

  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function resolveDataFile(fileName: string): string {
  return resolveAssetPath('data', fileName);
}
