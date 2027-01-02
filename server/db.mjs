import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const root = new URL('..', import.meta.url);
export const json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

// Tablas que se distribuyen ya calculadas en data/seed.json.gz (ver scripts/build-seed.mjs).
export const SEED_TABLES = ['deaths_month', 'ucdp_candidate', 'dyad_month', 'country_day', 'dyad_day', 'files', 'meta', 'group_month', 'group_candidate', 'group_name'];
export function loadSeed(db, file = new URL('data/seed.json.gz', root)) {
  // Una base de una versión anterior recibe solo las tablas que le faltan.
  const empty = SEED_TABLES.filter((t) => !db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get());
  if (!existsSync(file) || !empty.some((t) => t === 'deaths_month' || t.startsWith('group_m'))) return false;
  const seed = JSON.parse(gunzipSync(readFileSync(file)));
  db.exec('BEGIN');
  try {
    for (const t of empty) {
      if (!seed[t]) continue;
      const { cols, data } = seed[t], q = db.prepare(`INSERT OR IGNORE INTO ${t} (${cols.join()}) VALUES (${cols.map(() => '?').join()})`);
      for (let i = 0; i < data[0].length; i++) q.run(...data.map((c) => c[i]));
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return true;
}

export function openDb(path = process.env.FWAR_DB || new URL('data/fwar.db', root).pathname) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS files (ts TEXT PRIMARY KEY, sampled INT, rows INT);
    CREATE TABLE IF NOT EXISTS country_day (day TEXT, iso TEXT, n INT, armed INT, verbal INT, gold REAL, PRIMARY KEY (day, iso)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS dyad_day (day TEXT, a TEXT, b TEXT, n INT, armed INT, verbal INT, gold REAL, PRIMARY KEY (day, a, b)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, ts TEXT, iso TEXT, lat REAL, lon REAL, place TEXT, code TEXT, a1 TEXT, a2 TEXT, mentions INT, url TEXT) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
    CREATE TABLE IF NOT EXISTS news (url TEXT PRIMARY KEY, ts INT, title TEXT, source TEXT, lang TEXT, severity INT, conflicts TEXT);
    CREATE INDEX IF NOT EXISTS news_ts ON news (ts);
    -- Historia larga. deaths_month: UCDP (1989 en adelante). dyad_month: GDELT (2015 en adelante).
    CREATE TABLE IF NOT EXISTS deaths_month (month TEXT, iso TEXT, events INT, deaths INT, civilians INT, PRIMARY KEY (month, iso)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS ucdp_candidate (id INT PRIMARY KEY, month TEXT, iso TEXT, deaths INT, civilians INT);
    -- Muertes en hechos donde participó cada grupo no estatal. a y b son los bandos; 0 si es un Estado o población civil.
    CREATE TABLE IF NOT EXISTS group_month (month TEXT, iso TEXT, a INT, b INT, deaths INT, PRIMARY KEY (month, iso, a, b)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS group_candidate (id INT PRIMARY KEY, month TEXT, iso TEXT, deaths INT, a INT, b INT);
    CREATE TABLE IF NOT EXISTS group_name (id INT PRIMARY KEY, name TEXT);
    -- Barcos por día en los estrechos (FMI, PortWatch).
    CREATE TABLE IF NOT EXISTS sea_month (id INT, month TEXT, days INT, total REAL, tanker REAL, PRIMARY KEY (id, month)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS sea_day (id INT, day TEXT, total INT, tanker INT, PRIMARY KEY (id, day)) WITHOUT ROWID;
    -- Petróleo, desplazados, internet y gasto militar (ver indicators.mjs).
    CREATE TABLE IF NOT EXISTS gps_cell (day TEXT, cell TEXT, good INTEGER, bad INTEGER, PRIMARY KEY (day, cell)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS indicator (kind TEXT, iso TEXT, t TEXT, v REAL, PRIMARY KEY (kind, iso, t)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS dyad_month (month TEXT, a TEXT, b TEXT, n INT, armed INT, verbal INT, gold REAL, PRIMARY KEY (month, a, b)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
  `);
  return db;
}
