// Indicadores de contexto que se actualizan solos:
//  - oil: precio diario del barril Brent (EIA, en el conjunto abierto de DataHub).
//  - people: refugiados y desplazados por país de origen (ACNUR e IDMC).
//  - net: conexión a internet por país (IODA, Georgia Tech).
//  - mil: gasto militar (SIPRI, servido por el Banco Mundial).
// Cada fuente falla por separado: si una no responde, queda lo último guardado.
import { countries, country } from './series.mjs';
import { getMeta, setMeta } from './ucdp.mjs';

const DAY = 864e5, HOUR = 36e5;
const IODA = 'https://api.ioda.inetintel.cc.gatech.edu/v2/signals/raw/country', UNHCR = 'https://api.unhcr.org/population/v1', WB = 'https://api.worldbank.org/v2/country/all/indicator';
const num = (v) => Number(v) || 0, iso10 = (t) => new Date(t).toISOString().slice(0, 10);
const sorted = (l) => [...l].sort((a, b) => a - b);
export const quantile = (l, q) => (l.length ? sorted(l)[Math.min(l.length - 1, Math.floor(q * l.length))] : null);

async function pull(url, type = 'json', tries = 2) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} en ${new URL(url).hostname}`);
    return await r[type]();
  } catch (e) { if (tries > 1) return pull(url, type, tries - 1); throw e; }
}
function store(db, rows, clear = []) {
  const q = db.prepare('INSERT OR REPLACE INTO indicator VALUES (?,?,?,?)');
  db.exec('BEGIN');
  try { for (const k of clear) db.prepare('DELETE FROM indicator WHERE kind = ?').run(k); for (const r of rows) q.run(...r); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/* ---------- Petróleo ---------- */
export const parseOil = (text) => text.trim().split(/\r?\n/).slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && d >= '2019' && Number(v) > 0).map(([d, v]) => ['oil', '', d, +v]);
async function oil(db) {
  const rows = parseOil(await pull('https://raw.githubusercontent.com/datasets/oil-prices/main/data/brent-daily.csv', 'text'));
  if (rows.length < 1000) throw new Error('Brent: respuesta incompleta');
  store(db, rows);
}

/* ---------- Refugiados y desplazados ---------- */
// Fuera del país: refugiados, solicitantes de asilo y otras personas que necesitan protección.
export function parsePeople(pop, idmc) {
  const rows = [];
  for (const r of pop) if (country.has(r.coo_iso)) rows.push(['out', r.coo_iso, String(r.year), num(r.refugees) + num(r.asylum_seekers) + num(r.oip)], ['idp', r.coo_iso, String(r.year), num(r.idps)]);
  for (const r of idmc) if (country.has(r.coo_iso)) rows.push(['idmc', r.coo_iso, String(r.year), num(r.total)]);
  return rows;
}
async function people(db, now) {
  const Y = new Date(now).getUTCFullYear(), q = `limit=10000&coo_all=true&yearFrom=2010&yearTo=${Y}`;
  const [p, i] = await Promise.all([pull(`${UNHCR}/population/?${q}`), pull(`${UNHCR}/idmc/?${q}`)]);
  if (p.maxPages > 1 || i.maxPages > 1 || p.items.length < 1000 || i.items.length < 300) throw new Error('ACNUR: respuesta incompleta');
  store(db, parsePeople(p.items, i.items), ['out', 'idp', 'idmc']);
}
// Dos conteos de desplazados internos: ACNUR (a mitad de año) e IDMC (a fin de año). Se usa el de ACNUR
// si cubre al menos el 90 % de lo que contó IDMC ese año; si no, el de IDMC, que abarca más países.
export function displaced({ out, idp, idmc }) {
  const years = Object.keys(out).sort(), last = years.at(-1); if (!last) return null;
  // IDMC repite el último dato en el año en curso, hasta que publica el nuevo.
  const Iy = Object.keys(idmc).sort(); while (Iy.length > 1 && Iy.at(-1) >= last && idmc[Iy.at(-1)] === idmc[Iy.at(-2)]) Iy.pop();
  const ref = Iy.at(-1), own = idp[last] > 0 && (!ref || (idp[ref] ?? 0) >= 0.9 * idmc[ref]), S = own ? idp : idmc;
  const inY = own ? last : ref, inside = inY ? S[inY] : null;
  const series = years.map((y) => ({ y: +y, v: out[y] + (S[y] ?? 0) }));
  const total = out[last] + (inside ?? 0);
  return { out: out[last], in: inside || null, src: inside ? (own ? 'ACNUR' : 'IDMC') : null, inYear: inside ? +inY : null, total, year: +last, prev: series.at(-2)?.v ?? null, series };
}

/* ---------- Internet ---------- */
export const DROP = 0.15, MIN_HOURS = 3, MIN_UNITS = 100; // caída, duración y redes medidas que hacen falta para contar un corte
// Las redes que responden son la señal principal. Las rutas anunciadas cambian también por motivos administrativos: se exige más.
const SIGNALS = [['ping', 'ping-slash24', DROP], ['bgp', 'bgp', 0.3]];
const BLACKOUT = 0.1; // parte de lo habitual en el año por debajo de la cual se habla de apagón prolongado
const two = new Map(countries.filter((c) => c.pop > 300000 && c.iso2).map((c) => [c.iso2, c.iso3]));
async function ioda(source, from, until, points) {
  const codes = [...two.keys()], jobs = [], out = new Map();
  for (let i = 0; i < codes.length; i += 20) jobs.push(codes.slice(i, i + 20));
  let bad = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) {
    try { const d = await pull(`${IODA}/${j.join()}?from=${Math.round(from / 1000)}&until=${Math.round(until / 1000)}&maxPoints=${points}&datasource=${source}`); if (d.error) throw new Error(d.error); for (const s of (d.data ?? []).flat()) if (two.has(s.entityCode)) out.set(two.get(s.entityCode), s); } catch { bad++; }
  } }));
  if (bad > 2) throw new Error(`IODA: ${bad} consultas sin respuesta`);
  return out;
}
// Cortes: tramos de tres horas o más con una caída fuerte frente a lo habitual del mes, o de una hora si cae a la mitad. Lo habitual es el
// percentil 90, para que un apagón de varias semanas no pase a ser la norma. Una baja parcial que dura más de
// una semana es casi siempre un cambio en las redes o en la medición, y no se cuenta.
export function outages({ from, step, values }, drop = DROP, now = Infinity, units = MIN_UNITS) {
  const base = quantile(values.filter((v) => v !== null), 0.9), out = []; if (!base || base < units) return { base: null, list: out };
  const end = values.findLastIndex((v) => v !== null) + 1; let a = -1, low = Infinity;
  const close = (i) => {
    if (a >= 0) { const start = (from + a * step) * 1000, hours = (Math.min((from + i * step) * 1000, now) - start) / HOUR, fall = 1 - low / base;
      if ((hours >= MIN_HOURS || (hours >= 1 && fall >= 0.5)) && (hours <= 168 || fall >= 0.5)) out.push({ from: start, hours: Math.round(hours), drop: +fall.toFixed(2), open: i >= end }); }
    a = -1; low = Infinity;
  };
  values.forEach((v, i) => { if (v === null) return; if (v <= base * (1 - drop)) { if (a < 0) a = i; low = Math.min(low, v); } else close(i); });
  close(end);
  return { base, list: out };
}
async function net(db, now) {
  // Historia diaria: un año la primera vez y después solo lo nuevo. La fuente da menos de 100 días por consulta.
  const last = db.prepare("SELECT MAX(t) t FROM indicator WHERE kind = 'net'").get().t, start = last ? Date.parse(last) - 2 * DAY : now - 364 * DAY;
  if (!last || iso10(now - DAY) > last) for (let a = start; a < now; a += 98 * DAY) {
    const b = Math.min(now, a + 98 * DAY), days = new Map();
    for (const [iso, s] of await ioda('ping-slash24', a, b, Math.ceil((b - a) / DAY) + 1)) s.values.forEach((v, i) => { const t = (s.from + i * s.step) * 1000; if (v === null || t >= now - DAY) return; const k = `${iso}|${iso10(t)}`; (days.get(k) ?? days.set(k, []).get(k)).push(v); });
    store(db, [...days].map(([k, l]) => ['net', ...k.split('|'), Math.round(l.reduce((x, y) => x + y, 0) / l.length)]));
  }
  const recent = {};
  for (const [id, source, drop] of SIGNALS) for (const [iso, s] of await ioda(source, now - 29 * DAY, now, 700)) { const r = outages(s, drop, now); if (r.base) (recent[iso] ??= {})[id] = { list: r.list }; }
  if (Object.keys(recent).length < 100) throw new Error('IODA: respuesta incompleta');
  db.prepare("DELETE FROM indicator WHERE kind = 'net' AND t < ?").run(iso10(now - 400 * DAY));
  setMeta(db, 'net_recent', JSON.stringify({ at: now, recent }));
}

/* ---------- Gasto militar ---------- */
// SIPRI permite reproducir menos del 10 % de su base sin fines comerciales: se guardan hasta tres años por país.
export function parseMil(usd, gdp) {
  const ok = (l) => l.filter((r) => r.value != null && country.has(r.countryiso3code)), year = ok(usd).map((r) => r.date).sort().at(-1); if (!year) return [];
  const keep = (r) => +r.date >= year - 1 || +r.date === year - 5;
  return [...ok(usd).filter(keep).map((r) => ['mil', r.countryiso3code, r.date, r.value]), ...ok(gdp).filter(keep).map((r) => ['milgdp', r.countryiso3code, r.date, r.value])];
}
async function mil(db) {
  const get = async (id) => (await pull(`${WB}/${id}?format=json&per_page=3000&mrv=7`))[1] ?? [];
  const rows = parseMil(...await Promise.all([get('MS.MIL.XPND.CD'), get('MS.MIL.XPND.GD.ZS')]));
  if (rows.length < 300) throw new Error('Banco Mundial: respuesta incompleta');
  store(db, rows, ['mil', 'milgdp']);
}

// Cada cuánto se vuelve a consultar cada fuente.
const JOBS = { oil: [oil, 6 * HOUR], people: [people, 3 * DAY], net: [net, 50 * 6e4], mil: [mil, 7 * DAY] };
export async function syncIndicators(db, now = Date.now()) {
  const errors = [];
  await Promise.all(Object.entries(JOBS).map(async ([k, [job, every]]) => {
    if (now - Number(getMeta(db, `ind_${k}`) ?? 0) < every) return;
    try { await job(db, now); setMeta(db, `ind_${k}`, now); } catch (e) { errors.push(`${k}: ${e.message}`); }
  }));
  return errors;
}

/* ---------- Lectura ---------- */
export function indicators(db, now = Date.now()) {
  const all = db.prepare('SELECT kind, iso, t, v FROM indicator WHERE kind = ? ORDER BY t'), name = (iso) => country.get(iso)?.name ?? iso;
  const by = (kind) => { const m = {}; for (const r of all.all(kind)) (m[r.iso] ??= {})[r.t] = r.v; return m; };
  const P = by('out'), I = by('idp'), D = by('idmc');
  const ppl = Object.keys(P).map((iso) => ({ iso, name: name(iso), ...displaced({ out: P[iso], idp: I[iso] ?? {}, idmc: D[iso] ?? {} }) })).filter((x) => x.total >= 1000).sort((a, b) => b.total - a.total);
  // ACNUR publica la mitad de cada año en octubre o noviembre y el cierre, en junio del año siguiente.
  const py = Math.max(...ppl.map((x) => x.year));
  const M = by('mil'), G = by('milgdp'), ms = Object.values(M).flatMap(Object.keys).sort(), my = ms.at(-1);
  // Si un país todavía no informó el último año, se usa el anterior y se indica.
  const spend = Object.keys(M).map((iso) => { const y = [my, String(my - 1)].find((k) => M[iso][k] != null); return y && { iso, name: name(iso), year: +y, usd: M[iso][y], gdp: G[iso]?.[y] ?? null, gdp5: G[iso]?.[String(my - 5)] ?? null }; }).filter(Boolean).sort((a, b) => b.usd - a.usd);
  const stored = getMeta(db, 'net_recent'), N = stored ? JSON.parse(stored) : null, daily = by('net');
  const web = N && Object.entries(N.recent).map(([iso, r]) => {
    const d = Object.values(daily[iso] ?? {}), hab = d.length >= 90 ? quantile(d, 0.75) : null;
    const long = hab >= MIN_UNITS && quantile(d.slice(-3), 0.5) < BLACKOUT * hab;
    // Un mismo corte puede verse en las dos señales: se cuenta una vez.
    const p = r.ping?.list ?? [], end = (o) => o.from + o.hours * HOUR, list = [...p, ...(r.bgp?.list ?? []).filter((o) => !p.some((q) => o.from < end(q) && q.from < end(o)))].sort((a, b) => b.from - a.from);
    return { iso, name: name(iso), long, chart: hab >= MIN_UNITS, list };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { oil: all.all('oil').map((r) => [r.t, r.v]), people: ppl.length ? { year: py, mid: now < Date.UTC(py + 1, 5, 10), list: ppl } : null, mil: spend.length ? { year: +my, before: my - 5, list: spend } : null, net: web && { at: N.at, drop: DROP, hours: MIN_HOURS, list: web } };
}
export const netSeries = (db, iso) => db.prepare("SELECT t, v FROM indicator WHERE kind = 'net' AND iso = ? ORDER BY t").all(iso).map((r) => [r.t, r.v]);
