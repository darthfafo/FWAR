// Ingesta de eventos GDELT 2.0 (un archivo cada 15 minutos).
import { inflateRawSync } from 'node:zlib';
import { json } from './db.mjs';

const BASE = 'https://data.gdeltproject.org/gdeltv2/';
const countries = json('data/countries.json');
const byFips = new Map(countries.filter((c) => c.fips).map((c) => [c.fips, c.iso3]));
byFips.set('GZ', 'PSE'); byFips.set('WE', 'PSE');
const isoSet = new Set(countries.map((c) => c.iso3));
const cameo = (c) => (c === 'ROM' ? 'ROU' : c === 'TMP' ? 'TLS' : isoSet.has(c) ? c : null);

export const SAMPLE_HOURS = 1; // un archivo por hora alimenta las series diarias
export const HISTORY_DAYS = 180;
const EVENT_DAYS = 4;
const ARMED_ROOT = new Set(['18', '19', '20']);
const ARMED_TYPES = new Set(['MIL', 'REB', 'INS', 'UAF', 'SEP', 'GOV', 'SPY']);

export const stamp = (d) => d.toISOString().replace(/\D/g, '').slice(0, 14);
export const parseStamp = (s) => new Date(s.replace(/(....)(..)(..)(..)(..)(..)/, '$1-$2-$3T$4:$5:$6Z'));

// Lee la única entrada de un .zip sin dependencias externas.
export function unzipSingle(buf, max = 200e6) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip inválido');
  const cd = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(cd + 10), size = buf.readUInt32LE(cd + 20), lo = buf.readUInt32LE(cd + 42);
  const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
  const data = buf.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data, { maxOutputLength: max });
}

export function parseExport(tsv) {
  const seen = new Set(), rows = [];
  for (const line of tsv.split('\n')) {
    const f = line.split('\t');
    if (f.length < 61) continue;
    const root = f[28], quad = +f[29], iso = byFips.get(f[53]) ?? null, url = f[60].trim();
    const c1 = cameo(f[7]), c2 = cameo(f[17]);
    // Una misma nota genera muchas filas casi iguales: se cuenta una sola vez.
    const key = `${url}|${root}|${iso}|${c1}|${c2}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const types = [12, 13, 14, 22, 23, 24].some((i) => ARMED_TYPES.has(f[i]));
    // Exigir un actor armado, estatal o de otro país descarta la mayor parte del delito común.
    const armed = ARMED_ROOT.has(root) && (types || (c1 && c2 && c1 !== c2));
    rows.push({ id: f[0], iso, c1, c2, quad, gold: +f[30] || 0, armed: !!armed, code: f[26],
      a1: f[6], a2: f[16], mentions: +f[31] || 0, geo: +f[51], place: f[52],
      lat: parseFloat(f[56]), lon: parseFloat(f[57]), url });
  }
  return rows;
}

export function storeFile(db, ts, rows, { sampled }) {
  const day = ts.slice(0, 8), fresh = Date.now() - parseStamp(ts) < EVENT_DAYS * 864e5;
  const C = new Map(), D = new Map();
  const add = (m, k, r, mat) => {
    const x = m.get(k) ?? m.set(k, { n: 0, armed: 0, verbal: 0, gold: 0 }).get(k);
    x.n++; x.armed += mat ? 1 : 0; x.verbal += r.quad === 3 ? 1 : 0; x.gold += r.gold;
  };
  const ev = db.prepare('INSERT OR IGNORE INTO events VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  db.exec('BEGIN');
  try {
    for (const r of rows) {
      if (sampled) {
        if (r.iso) add(C, r.iso, r, r.armed);
        if (r.c1 && r.c2 && r.c1 !== r.c2) add(D, [r.c1, r.c2].sort().join('|'), r, r.quad === 4);
      }
      if (fresh && r.armed && r.iso && r.geo >= 3 && Number.isFinite(r.lat) && Number.isFinite(r.lon) && /^https?:\/\//.test(r.url))
        ev.run(r.id, ts, r.iso, r.lat, r.lon, r.place, r.code, r.a1, r.a2, r.mentions, r.url);
    }
    const up = 'n=n+excluded.n, armed=armed+excluded.armed, verbal=verbal+excluded.verbal, gold=gold+excluded.gold';
    const qc = db.prepare(`INSERT INTO country_day VALUES (?,?,?,?,?,?) ON CONFLICT DO UPDATE SET ${up}`);
    const qd = db.prepare(`INSERT INTO dyad_day VALUES (?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET ${up}`);
    for (const [k, x] of C) qc.run(day, k, x.n, x.armed, x.verbal, x.gold);
    for (const [k, x] of D) qd.run(day, ...k.split('|'), x.n, x.armed, x.verbal, x.gold);
    db.prepare('INSERT OR REPLACE INTO files VALUES (?,?,?)').run(ts, sampled ? 1 : 0, rows.length);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const isSample = (d) => d.getUTCMinutes() === 0 && d.getUTCHours() % SAMPLE_HOURS === 0;

// Archivos pendientes: 24 h completas para el mapa y una muestra por hora para la historia.
export function pending(db, now = new Date(), days = HISTORY_DAYS) {
  const done = new Set(db.prepare('SELECT ts FROM files').all().map((r) => r.ts));
  const q = 15 * 6e4, last = Math.floor((now - 5 * 6e4) / q) * q, out = [];
  for (let t = last; t > last - days * 864e5; t -= q) {
    const d = new Date(t), s = isSample(d);
    if ((s || last - t < 864e5) && !done.has(stamp(d))) out.push({ ts: stamp(d), sampled: s });
  }
  return out;
}

export async function ingest(db, list, { concurrency = 8, onProgress } = {}) {
  let i = 0, ok = 0, failed = 0;
  const work = async () => {
    while (i < list.length) {
      const { ts, sampled } = list[i++];
      try {
        const res = await fetch(`${BASE}${ts}.export.CSV.zip`, { signal: AbortSignal.timeout(30000) });
        if (res.status === 404) {
          // GDELT a veces omite un archivo; si ya es viejo no se vuelve a pedir.
          if (Date.now() - parseStamp(ts) > 6 * 36e5) db.prepare('INSERT OR IGNORE INTO files VALUES (?,?,0)').run(ts, sampled ? 1 : 0);
          failed++; continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = unzipSingle(Buffer.from(await res.arrayBuffer())).toString('utf8');
        storeFile(db, ts, parseExport(text), { sampled });
        ok++;
      } catch (e) { failed++; if (failed <= 3) console.warn('GDELT', ts, e.message); }
      onProgress?.({ done: ok + failed, total: list.length });
    }
  };
  await Promise.all(Array.from({ length: concurrency }, work));
  const cut = stamp(new Date(Date.now() - EVENT_DAYS * 864e5));
  db.prepare('DELETE FROM events WHERE ts < ?').run(cut);
  return { ok, failed };
}
