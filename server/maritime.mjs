// Barcos por día en los principales pasos marítimos: FMI, PortWatch (señales satelitales AIS).
// Se renueva una vez por semana, con algunos días de demora.
import { json } from './db.mjs';
import { setMeta, getMeta } from './ucdp.mjs';

const URL_Q = 'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query';
export const { points, routes, incidents, asOf } = json('data/maritime.json');
export const infra = json('data/infra.json'); // trenes, oleoductos, gasoductos y cables
const BASE = '2023'; // año de comparación: antes de los ataques en el mar Rojo y de la guerra con Irán
const WINDOW = 28;
const num = (s) => +String(s).replace('chokepoint', '');

async function query(params) {
  const out = [];
  for (let offset = 0; ; offset += 2000) {
    const r = await fetch(`${URL_Q}?${new URLSearchParams({ f: 'json', resultOffset: offset, resultRecordCount: 2000, ...params })}`, { signal: AbortSignal.timeout(40000) });
    if (!r.ok) throw new Error(`PortWatch HTTP ${r.status}`);
    const d = await r.json(); if (d.error) throw new Error(`PortWatch: ${d.error.message}`);
    out.push(...d.features.map((f) => f.attributes));
    if (d.features.length < 2000) return out;
  }
}

export function storeSea(db, { months = [], days = [] }) {
  const qm = db.prepare('INSERT OR REPLACE INTO sea_month VALUES (?,?,?,?,?)'), qd = db.prepare('INSERT OR REPLACE INTO sea_day VALUES (?,?,?,?)');
  db.exec('BEGIN');
  try {
    for (const m of months) qm.run(num(m.portid), `${m.year}${String(m.month).padStart(2, '0')}`, m.days, m.total, m.tanker);
    for (const d of days) qd.run(num(d.portid), new Date(d.date).toISOString().slice(0, 10).replaceAll('-', ''), d.n_total, d.n_tanker);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Devuelve true si trajo datos. Consulta como mucho una vez cada seis horas.
export async function syncSea(db, now = Date.now()) {
  if (now - Number(getMeta(db, 'sea_checked') ?? 0) < 6 * 36e5 && db.prepare('SELECT 1 FROM sea_month LIMIT 1').get()) return false;
  const stat = (type, field, name) => ({ statisticType: type, onStatisticField: field, outStatisticFieldName: name });
  const since = new Date(now - 130 * 864e5).toISOString().slice(0, 10);
  const [months, days] = await Promise.all([
    query({ where: 'year >= 2019', groupByFieldsForStatistics: 'portid,year,month', orderByFields: 'portid,year,month', outStatistics: JSON.stringify([stat('avg', 'n_total', 'total'), stat('avg', 'n_tanker', 'tanker'), stat('count', 'n_total', 'days')]) }),
    query({ where: `date >= DATE '${since}'`, outFields: 'date,portid,n_total,n_tanker', orderByFields: 'date,portid', returnGeometry: false }),
  ]);
  if (!months.length || !days.length) throw new Error('PortWatch no devolvió datos');
  storeSea(db, { months, days });
  setMeta(db, 'sea_checked', now);
  return true;
}

export function sea(db) {
  const last = db.prepare('SELECT MAX(day) d FROM sea_day').get().d;
  const r1 = (x) => (x === null ? null : Math.round(x * 10) / 10);
  const list = points.map((p) => {
    const monthly = db.prepare('SELECT month m, days, total v, tanker t FROM sea_month WHERE id = ? ORDER BY month').all(p.id);
    const ref = monthly.filter((m) => m.m.startsWith(BASE)), base = ref.length ? ref.reduce((a, m) => a + m.v * m.days, 0) / ref.reduce((a, m) => a + m.days, 0) : null;
    const d = last ? db.prepare(`SELECT total, tanker FROM sea_day WHERE id = ? AND day <= ? ORDER BY day DESC LIMIT ${WINDOW}`).all(p.id, last) : [];
    const now = d.length === WINDOW ? d.reduce((a, x) => a + x.total, 0) / WINDOW : null;
    const avg = (l) => (l.length === 7 ? l.reduce((a, x) => a + x.total, 0) / 7 : null), week = avg(d.slice(0, 7)), before = avg(d.slice(7, 14));
    return { ...p, now: r1(now), week: r1(week), before: r1(before), tanker: now === null ? null : r1(d.reduce((a, x) => a + x.tanker, 0) / WINDOW), base: r1(base), change: now !== null && base ? Math.round((now / base - 1) * 1000) / 1000 : null,
      // El mes en curso se dibuja solo si ya tiene diez días.
      monthly: monthly.filter((m) => m.days >= 10).map((m) => ({ m: m.m, v: r1(m.v) })) };
  });
  return { through: last, base: BASE, window: WINDOW, asOf, points: list, routes, incidents, infra };
}
