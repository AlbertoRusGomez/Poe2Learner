PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS builds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  class TEXT NOT NULL,
  ascendancy TEXT,
  level INTEGER NOT NULL,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS base_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slot TEXT NOT NULL,
  item_class TEXT NOT NULL,
  required_level INTEGER NOT NULL,
  implicit_text TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS affixes (
  id TEXT PRIMARY KEY,
  affix_group TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('prefix', 'suffix')),
  tier INTEGER NOT NULL,
  min_ilvl INTEGER NOT NULL,
  weight INTEGER NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  applicable_slots_json TEXT NOT NULL DEFAULT '[]',
  stat_key TEXT NOT NULL,
  min_val REAL NOT NULL,
  max_val REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS affix_weights (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  affix_id TEXT NOT NULL,
  base_tag TEXT NOT NULL,
  weight_multiplier REAL NOT NULL DEFAULT 1.0,
  FOREIGN KEY (affix_id) REFERENCES affixes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_base_items_slot ON base_items(slot);
CREATE INDEX IF NOT EXISTS idx_affixes_type_ilvl ON affixes(type, min_ilvl);
CREATE INDEX IF NOT EXISTS idx_affixes_stat_key ON affixes(stat_key);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_reports (
  id TEXT PRIMARY KEY,
  build_id TEXT NOT NULL,
  weapon_set INTEGER NOT NULL DEFAULT 1,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  report_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_reports_lookup ON ai_reports(build_id, weapon_set, created_at DESC);

CREATE TABLE IF NOT EXISTS price_cache (
  cache_key TEXT PRIMARY KEY,
  league TEXT NOT NULL,
  item_name TEXT NOT NULL,
  result_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_price_cache_league ON price_cache(league, updated_at DESC);
