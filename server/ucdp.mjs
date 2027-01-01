// Víctimas de la violencia organizada: UCDP, Universidad de Uppsala (CC BY 4.0).
//  - GED: base anual revisada, 1989 en adelante. Se distribuye resumida por mes en data/seed.
//  - Candidate: archivos mensuales preliminares; se descargan solos cuando aparecen.
// De cada hecho se guarda también qué grupos no estatales participaron (tablas group_*).
import { json } from './db.mjs';

const gw = json('data/gw.json');
export const GED_END = '202512'; // último mes cubierto por la base anual distribuida
const URL_C = (y, m) => `https://ucdp.uu.se/downloads/candidateged/GEDEvent_v${y}_0_${m}.csv`;

// Lector de CSV con comillas y saltos de línea dentro de los campos.
export function* csv(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, row = [];
  while (i < text.length) {
    let v;
    if (text[i] === '"') {
      let j = i + 1; v = '';
      for (;;) { const k = text.indexOf('"', j); if (k < 0) { v += text.slice(j); i = text.length; break; } v += text.slice(j, k); if (text[k + 1] === '"') { v += '"'; j = k + 2; } else { i = k + 1; break; } }
    } else { let j = i; while (j < text.length && text[j] !== ',' && text[j] !== '\n' && text[j] !== '\r') j++; v = text.slice(i, j); i = j; }
    row.push(v);
    if (text[i] === ',') { i++; if (i === text.length) row.push(''); continue; }
    if (text[i] === '\r') i++;
    if (text[i] === '\n') i++;
    yield row; row = [];
  }
}

export function* parseEvents(text) {
  let col = null, width = 0;
  for (const r of csv(text)) {
    if (!col) {
      width = r.length; col = Object.fromEntries(r.map((n, i) => [n, i]));
      for (const c of ['id', 'date_end', 'country_id', 'adm_1', 'best', 'deaths_civilians', 'side_a', 'side_a_new_id', 'side_b', 'side_b_new_id']) if (!(c in col)) throw new Error(`UCDP: falta la columna ${c}`);
      continue;
    }
    if (r.length < width) continue;
    let iso = gw[r[col.country_id]];
    // UCDP registra Gaza y Cisjordania dentro de Israel.
    if (iso === 'ISR' && /gaza|west bank/i.test(r[col.adm_1])) iso = 'PSE';
    const month = r[col.date_end].slice(0, 7).replace('-', '');
    if (iso && /^\d{6}$/.test(month)) yield { id: +r[col.id], month, iso, deaths: Math.round(+r[col.best]) || 0, civilians: Math.round(+r[col.deaths_civilians]) || 0,
      sides: [[+r[col.side_a_new_id], r[col.side_a].trim()], [+r[col.side_b_new_id], r[col.side_b].trim()]] };
  }
}

// UCDP codifica a los hutíes como "Government of Yemen (North Yemen)", porque gobiernan Saná.
const HOUTHI = 123;
export const isGroup = (id, name) => id === HOUTHI || !(/^Government of /.test(name) || name === 'Civilians' || /^XXX/.test(name) || !name || !id);

export const getMeta = (db, k) => db.prepare('SELECT value FROM meta WHERE key=?').get(k)?.value;
export const setMeta = (db, k, v) => db.prepare('INSERT OR REPLACE INTO meta VALUES (?,?)').run(k, String(v));

export function storeCandidate(db, text, through) {
  const q = db.prepare('INSERT OR REPLACE INTO ucdp_candidate VALUES (?,?,?,?,?)');
  const g = db.prepare('INSERT OR REPLACE INTO group_candidate VALUES (?,?,?,?,?,?)'), names = db.prepare('INSERT OR REPLACE INTO group_name VALUES (?,?)');
  // Al volver a leer un mes viejo no se pierden los posteriores que ya estaban.
  const last = [through, getMeta(db, 'ucdp_through') ?? ''].sort().at(-1);
  let n = 0;
  db.exec('BEGIN');
  try {
    // Cada archivo corrige a los anteriores: se guarda la última versión de cada hecho.
    for (const e of parseEvents(text)) if (e.month > GED_END) {
      q.run(e.id, e.month, e.iso, e.deaths, e.civilians); n++;
      const [a, b] = e.sides.map(([id, name]) => { if (!isGroup(id, name)) return 0; names.run(id, name); return id; });
      g.run(e.id, e.month, e.iso, e.deaths, a, b);
    }
    db.prepare('DELETE FROM deaths_month WHERE month > ?').run(GED_END);
    db.prepare('INSERT INTO deaths_month SELECT month, iso, COUNT(*), SUM(deaths), SUM(civilians) FROM ucdp_candidate WHERE month > ? AND month <= ? GROUP BY month, iso').run(GED_END, last);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return n;
}

// Busca los meses que faltan. Devuelve cuántos archivos nuevos incorporó.
export async function syncUcdp(db, now = new Date()) {
  // Una base creada antes de que existieran los grupos vuelve a leer los archivos de este año.
  const from = ['ucdp_through', 'groups_through'].map((k) => getMeta(db, k) ?? GED_END).sort()[0];
  let [y, m] = from.match(/(....)(..)/).slice(1).map(Number), added = 0;
  const limit = now.getUTCFullYear() * 12 + now.getUTCMonth(); // el mes en curso todavía no existe
  for (;;) {
    m++; if (m > 12) { m = 1; y++; }
    if (y * 12 + m - 1 >= limit) break;
    const r = await fetch(URL_C(y % 100, m), { signal: AbortSignal.timeout(60000) });
    if (r.status === 404) break;
    if (!r.ok) throw new Error(`UCDP HTTP ${r.status}`);
    const through = `${y}${String(m).padStart(2, '0')}`;
    storeCandidate(db, await r.text(), through);
    if (through > (getMeta(db, 'ucdp_through') ?? '')) setMeta(db, 'ucdp_through', through);
    setMeta(db, 'groups_through', through); added++;
  }
  return added;
}
