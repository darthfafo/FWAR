// Indicadores de contexto que se actualizan solos:
//  - oil: precio diario del barril Brent (EIA, en el conjunto abierto de DataHub).
//  - people: refugiados y desplazados por país de origen (ACNUR e IDMC).
//  - net: conexión a internet por país (IODA, Georgia Tech).
//  - mil: gasto militar (SIPRI, servido por el Banco Mundial).
//  - food: personas en crisis alimentaria (Clasificación Integrada de las Fases, CIF).
//  - gps: aviones que informan mala señal de navegación (GPSJAM).
//  - nuke: ojivas nucleares (Federación de Científicos Estadounidenses, en Our World in Data).
//  - sanc: sanciones de la ONU y la Unión Europea (mapa de sanciones de la UE) y de Estados Unidos (Tesoro).
//  - vote: elecciones nacionales próximas (calendario de Wikipedia).
//  - cyber: ciberataques con origen atribuido (EuRepoC).
//  - prices: inflación general y de los alimentos (FMI y FAO) e índice mundial de la FAO.
//  - haz: terremotos, ciclones, inundaciones, sequías, volcanes e incendios (GDACS).
//  - ill: brotes de enfermedades (OMS).
//  - coup: golpes de Estado desde 1950 (Powell y Thyne).
//  - fire: focos de calor cerca de sitios estratégicos y de hechos violentos (NASA FIRMS, ver fires.mjs).
// Cada fuente falla por separado: si una no responde, queda lo último guardado.
import { countries, country } from './series.mjs';
import { csv, getMeta, setMeta } from './ucdp.mjs';
import { unzipSingle } from './gdelt.mjs';
import { worldMap } from './api.mjs';
import { json } from './db.mjs';
import { analyse, parseFires } from './fires.mjs';
import { cellToBoundary, cellToLatLng, cellToParent } from 'h3-js';

const DAY = 864e5, HOUR = 36e5;
const IODA = 'https://api.ioda.inetintel.cc.gatech.edu/v2/signals/raw/country', UNHCR = 'https://api.unhcr.org/population/v1', WB = 'https://api.worldbank.org/v2/country/all/indicator';
const num = (v) => Number(v) || 0, iso10 = (t) => new Date(t).toISOString().slice(0, 10);
const sorted = (l) => [...l].sort((a, b) => a - b);
export const quantile = (l, q) => (l.length ? sorted(l)[Math.min(l.length - 1, Math.floor(q * l.length))] : null);

const AGENT = { 'User-Agent': 'conflict-dashboard/1.0' };
async function pull(url, type = 'json', tries = 2, body, ms = body ? 45000 : 20000) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: body ? { ...AGENT, 'content-type': 'application/json' } : AGENT, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
    if (!r.ok) throw new Error(`HTTP ${r.status} en ${new URL(url).hostname}`);
    return await r[type]();
  } catch (e) { if (tries > 1) return pull(url, type, tries - 1, body, ms); throw e; }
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

/* ---------- Hambre ---------- */
const table = (text) => { const [head, ...rows] = [...csv(text)]; return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]]))); };
// Fase 3 o más: la gente no puede comer lo suficiente o vende lo que tiene para hacerlo. Fase 5: catástrofe.
// Cada análisis trae un período actual y hasta dos proyecciones, que a veces cubren solo una parte del país. De los
// que empezaron y siguen vigentes o terminaron hace menos de un año, se usa el que abarca más población y, si empatan, el último.
export function parseFood(text, now) {
  const today = iso10(now), old = iso10(now - 365 * DAY), out = [];
  for (const r of table(text)) {
    const c = country.get(r.Country); if (!c) continue;
    const P = ['current', 'first projection', 'second projection'].map((k) => { const f = k === 'current' ? 'Current' : k[0].toUpperCase() + k.slice(1); return { from: r[`${f} from`], to: r[`${f} to`], seen: [1, 2, 3, 4, 5].reduce((a, i) => a + num(r[`Phase ${i} number ${k}`]), 0), n: num(r[`Phase 3+ number ${k}`]), worst: num(r[`Phase 5 number ${k}`]), planned: k !== 'current' }; }).filter((p) => p.n && p.seen && p.from <= today && p.to >= old);
    // La población «analizada» que declara el archivo a veces es la de todo el país aunque el período cubra una parte: se suman las fases.
    const most = Math.max(...P.map((p) => p.seen)), best = P.filter((p) => p.seen >= 0.97 * most).sort((a, b) => b.from.localeCompare(a.from))[0];
    if (best) out.push({ iso: c.iso3, ...best, share: +(best.n / best.seen).toFixed(3), part: +Math.min(1, best.seen / (num(r['Total country population']) || c.pop)).toFixed(2) });
  }
  return out.sort((a, b) => b.n - a.n);
}
async function food(db, now) {
  // La dirección del archivo cambia con cada edición: se pregunta al catálogo.
  const { result } = await pull('https://data.humdata.org/api/3/action/package_show?id=global-acute-food-insecurity-country-data'), file = result.resources.find((r) => r.name === 'ipc_global_national_wide_latest.csv');
  const list = parseFood(await pull(file.url, 'text'), now); if (list.length < 15) throw new Error('CIF: respuesta incompleta');
  setMeta(db, 'food', JSON.stringify(list));
}

/* ---------- Ojivas nucleares ---------- */
export const parseNukes = (text) => table(text).filter((r) => country.has(r.code) && r.number_of_warheads !== '').map((r) => ['nuke', r.code, r.year, +r.number_of_warheads]);
async function nuke(db) {
  const rows = parseNukes(await pull('https://ourworldindata.org/grapher/nuclear-warhead-stockpiles.csv?csvType=full&useColumnShortNames=true', 'text'));
  if (rows.length < 500) throw new Error('Ojivas: respuesta incompleta');
  store(db, rows, ['nuke']);
}

/* ---------- Interferencia de GPS ---------- */
// Cada celda del mapa de la fuente se junta en otra mayor, de unos 120 km, y se asigna a un país o a un mar.
const SEAS = [['baltico', 'Mar Báltico', 9, 53.5, 30.5, 66], ['negro', 'Mar Negro', 27.3, 40.8, 42, 47.3], ['mediterraneo', 'Mediterráneo oriental', 22, 30.5, 36.6, 37.5], ['golfo', 'Golfo Pérsico y Ormuz', 47, 23, 58.5, 30.8], ['rojo', 'Mar Rojo y Adén', 32, 10.5, 51, 30], ['china', 'Mar de China Meridional', 105, 3, 121, 23], ['corea', 'Mares de Corea y Japón', 121, 30, 142, 46]];
const seaName = new Map(SEAS.map(([id, n]) => [`mar:${id}`, n]));
let shapes = null; const zones = new Map();
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
export function zoneOf(cell) {
  if (zones.has(cell)) return zones.get(cell);
  shapes ??= worldMap().features.filter((f) => f.properties.iso).flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(([r]) => ({ iso: f.properties.iso, r, x0: Math.min(...r.map((p) => p[0])), x1: Math.max(...r.map((p) => p[0])), y0: Math.min(...r.map((p) => p[1])), y1: Math.max(...r.map((p) => p[1])) })));
  const [y, x] = cellToLatLng(cell), hit = shapes.find((s) => y >= s.y0 && y <= s.y1 && [x, x + 360, x - 360].some((k) => k >= s.x0 && k <= s.x1 && inRing(k, y, s.r)));
  const sea = !hit && SEAS.find(([, , x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1), z = hit?.iso ?? (sea ? `mar:${sea[0]}` : '');
  zones.set(cell, z); return z;
}
export function parseGps(text) {
  const m = new Map();
  for (const l of text.split('\n').slice(1)) { const [h, g, b] = l.trim().split(','); if (!/^84[0-9a-f]{13}$/.test(h)) continue; const k = cellToParent(h, 3), c = m.get(k) ?? m.set(k, [0, 0]).get(k); c[0] += +g; c[1] += +b; }
  return m;
}
async function gps(db, now) {
  const have = new Set(db.prepare('SELECT DISTINCT day FROM gps_cell').all().map((r) => r.day)), min = iso10(now - 15 * DAY);
  const days = (await pull('https://gpsjam.org/data/manifest.csv', 'text')).trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, bad]) => bad === 'false' && d >= min && !have.has(d)).map(([d]) => d);
  const put = db.prepare('INSERT OR REPLACE INTO gps_cell VALUES (?,?,?,?)');
  for (const d of days) {
    const cells = parseGps(await pull(`https://gpsjam.org/data/${d}-h3_4.csv`, 'text')); if (cells.size < 2000) throw new Error(`GPSJAM: ${d} incompleto`);
    const Z = new Map(); for (const [c, [g, b]] of cells) { const z = zoneOf(c); if (z) { const t = Z.get(z) ?? Z.set(z, [0, 0]).get(z); t[0] += g; t[1] += b; } }
    db.exec('BEGIN'); try { for (const [c, [g, b]] of cells) put.run(d, c, g, b); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    store(db, [...Z].flatMap(([z, [g, b]]) => [['gpsn', z, d, g + b], ['gpsb', z, d, b]]));
  }
  db.prepare('DELETE FROM gps_cell WHERE day < ?').run(iso10(now - 16 * DAY)); db.prepare("DELETE FROM indicator WHERE kind IN ('gpsn','gpsb') AND t < ?").run(iso10(now - 400 * DAY));
}
export const JAM = 0.1, MIN_PLANES = 20; // parte de aviones con mala señal y pasadas que hacen falta para marcar una celda
function readGps(db, all) {
  const days = db.prepare('SELECT DISTINCT day FROM gps_cell ORDER BY day DESC LIMIT 7').all().map((r) => r.day); if (!days.length) return null;
  const last = days[0], from = days.at(-1), before = iso10(Date.parse(from) - 7 * DAY);
  // Se resta un avión por celda, como hace la fuente, para no marcar una zona por un solo equipo fallado.
  const cells = db.prepare('SELECT cell, SUM(good) g, SUM(bad) b FROM gps_cell WHERE day >= ? GROUP BY cell HAVING g + b >= ?').all(from, MIN_PLANES).map((r) => ({ c: r.cell, p: (r.b - 1) / (r.g + r.b) })).filter((r) => r.p >= JAM)
    .map((r) => ({ p: +r.p.toFixed(2), r: cellToBoundary(r.c, true).map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]) })).filter((r) => Math.max(...r.r.map((q) => q[0])) - Math.min(...r.r.map((q) => q[0])) < 180);
  const Z = {}; for (const [k, kind] of [['n', 'gpsn'], ['b', 'gpsb']]) for (const r of all.all(kind)) ((Z[r.iso] ??= {})[r.t] ??= {})[k] = r.v;
  const sum = (d, a, b) => Object.entries(d).filter(([t]) => t >= a && t < b).reduce((s, [, x]) => [s[0] + x.n, s[1] + x.b], [0, 0]), end = iso10(Date.parse(last) + DAY);
  const list = Object.entries(Z).map(([iso, d]) => { const [n, b] = sum(d, from, end), [n0, b0] = sum(d, before, from); return { iso, name: seaName.get(iso) ?? country.get(iso)?.name, sea: seaName.has(iso), n, p: n ? +(b / n).toFixed(3) : 0, prev: n0 >= 500 ? +(b0 / n0).toFixed(3) : null }; }).filter((x) => x.n >= 500 && x.p >= 0.02).sort((a, b) => b.p - a.p);
  return { from, to: last, cells, list };
}

/* ---------- Sanciones ---------- */
const iso2 = new Map(countries.map((c) => [c.iso2, c.iso3]));
// Programas del Tesoro de Estados Unidos que se refieren a un país. El resto (terrorismo, drogas, etc.) no se asigna.
const USA = [['RUS', /RUSSIA|UKRAINE|PEESA/], ['IRN', /IRAN|IFSR|IRGC|IFCA|HRIT-IR/], ['PRK', /DPRK/], ['VEN', /VENEZUELA/], ['CUB', /CUBA/], ['MMR', /BURMA/], ['BLR', /BELARUS/], ['COD', /DRCONGO/], ['SSD', /SOUTH SUDAN/], ['SDN', /(?<!SOUTH )SUDAN|DARFUR/], ['LBY', /LIBYA/], ['SOM', /SOMALIA/], ['CAF', /^CAR$/], ['NIC', /NICARAGUA/], ['LBN', /LEBANON/], ['IRQ', /IRAQ/], ['SYR', /SYRIA|PAARSSR/], ['YEM', /YEMEN/], ['MLI', /^MALI/], ['ETH', /ETHIOPIA/], ['ZWE', /ZIMBABWE/], ['HKG', /^HK-/]];
const KINDS = [['armas', /^Arms/], ['economia', /Financial|Invest|Crude|Petrol|Iron|Gas$|Restrictions on (goods|services)/], ['bienes', /Asset freeze/], ['viajes', /admission/]];
export function parseSanctions(regimes, sdn) {
  const M = new Map(), at = (iso) => M.get(iso) ?? M.set(iso, { iso, un: false, eu: false, us: 0, m: [] }).get(iso);
  for (const r of regimes) {
    const t = r.specification, two = r.country?.data?.code, kinds = new Set(r.measures.data.filter((m) => !m.suspend).flatMap((m) => KINDS.filter(([, re]) => re.test(m.type.data.title)).map(([k]) => k)));
    // No cuentan: bienes robados por ex funcionarios, un atentado de 2005, medidas contra leyes ajenas ni marcos sin nadie en la lista.
    if (!two || !kinds.size || /Misappropriation|2005 terrorist bombing/.test(t) || (!r.has_lists && !kinds.has('armas') && !kinds.has('economia'))) continue;
    // Las medidas por la ocupación de Ucrania son contra Rusia.
    const iso = two === 'UA' ? 'RUS' : iso2.get(two); if (!iso) continue;
    const x = at(iso), by = r.adopted_by.data.title; x.un ||= /UN/.test(by); x.eu ||= /EU/.test(by); x.m = KINDS.map(([k]) => k).filter((k) => kinds.has(k) || x.m.includes(k));
  }
  for (const r of csv(sdn)) { if (r.length < 4) continue; const P = r[3].split(/\]\s*\[/).map((p) => p.replace(/[[\]]/g, '').trim()); for (const [iso, re] of USA) if (P.some((p) => re.test(p))) at(iso).us++; }
  // Embargo general de Estados Unidos, que no depende de la lista.
  for (const iso of ['CUB', 'IRN', 'PRK']) if (M.has(iso)) { const x = at(iso); x.m = KINDS.map(([k]) => k).filter((k) => k === 'economia' || x.m.includes(k)); }
  return [...M.values()].sort((a, b) => b.un + b.eu + !!b.us - (a.un + a.eu + !!a.us) || b.us - a.us);
}
async function sanc(db) {
  const [eu, us] = await Promise.all([pull('https://www.sanctionsmap.eu/api/v1/regime'), pull('https://www.treasury.gov/ofac/downloads/sdn.csv', 'text')]);
  if (eu.data.length < 30 || us.length < 1e6) throw new Error('Sanciones: respuesta incompleta');
  setMeta(db, 'sanc', JSON.stringify(parseSanctions(eu.data, us)));
}

/* ---------- Elecciones ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ALIAS = { Palestine: 'PSE', 'Timor-Leste': 'TLS', 'East Timor': 'TLS', 'Ivory Coast': 'CIV', 'Czech Republic': 'CZE', Turkey: 'TUR', 'Cape Verde': 'CPV', Swaziland: 'SWZ', 'São Tomé and Príncipe': 'STP', 'DR Congo': 'COD', 'Democratic Republic of the Congo': 'COD', 'Republic of the Congo': 'COG', Congo: 'COG', 'North Macedonia': 'MKD', Gambia: 'GMB', Bahamas: 'BHS', Burma: 'MMR' };
const english = new Map([...countries.map((c) => [c.en.toLowerCase(), c.iso3]), ...Object.entries(ALIAS).map(([n, i]) => [n.toLowerCase(), i])]);
const BALLOTS = [['P', /president/i], ['L', /parliament|assembly|senate|chamber|house|council|congress|sejm|legislat|bundestag|knesset|diet|duma|riksdag|general election/i], ['R', /referendum/i]];
// Solo votaciones populares: las elecciones que hace un parlamento no están en los títulos por mes.
export function parseVotes(text, year) {
  const out = []; let month = -1, open = false, head = null;
  for (const raw of text.replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').split('\n')) {
    const h = /^==\s*([^=]+?)\s*==/.exec(raw); if (h) { month = MONTHS.indexOf(h[1]); open = month >= 0 || h[1] === 'Unknown date'; head = null; continue; }
    const l = /^(\*+)\s*(.*)$/.exec(raw); if (!open || !l) continue;
    const d = /^(?:(\d{1,2})\s+)?([A-Z][a-z]+)[^:[]*:\s*(.*)$/.exec(l[2]), dated = d && MONTHS.includes(d[2]);
    if (dated) head = [MONTHS.indexOf(d[2]), d[1]]; else if (l[1].length === 1) head = null;
    const body = dated ? d[3] : l[2], links = [...body.matchAll(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g)].map((m) => m[1].trim()); if (!links.length) continue;
    const iso = english.get(links[0].replace(/^the /i, '').toLowerCase()), rest = body.slice(body.indexOf(']]') + 2), what = BALLOTS.filter(([, re]) => re.test(rest)).map(([k]) => k); if (!iso || !what.length) continue;
    const mm = head ? head[0] : month, two = (n) => String(n).padStart(2, '0');
    out.push({ iso, t: mm < 0 ? `${year}` : `${year}-${two(mm + 1)}${head?.[1] ? `-${two(head[1])}` : ''}`, what: what.join('') });
  }
  return out;
}
async function vote(db, now) {
  const Y = new Date(now).getUTCFullYear(), list = [];
  for (const y of [Y, Y + 1]) list.push(...parseVotes(await pull(`https://en.wikipedia.org/w/index.php?action=raw&title=${y}_national_electoral_calendar`, 'text'), y));
  if (list.length < 15) throw new Error('Elecciones: respuesta incompleta');
  setMeta(db, 'vote', JSON.stringify(list));
}

/* ---------- Ciberataques ---------- */
const NAMES = { Russia: 'RUS', 'Iran, Islamic Republic of': 'IRN', "Korea, Democratic People's Republic of": 'PRK', 'Korea, Republic of': 'KOR', 'Syrian Arab Republic': 'SYR', Syria: 'SYR', 'Moldova, Republic of': 'MDA', Turkey: 'TUR', 'Türkiye': 'TUR', Vietnam: 'VNM', 'Viet Nam': 'VNM', 'Congo, the Democratic Republic of the': 'COD', 'Tanzania, United Republic of': 'TZA', 'Palestine, State of': 'PSE', Palestine: 'PSE', 'Venezuela, Bolivarian Republic of': 'VEN', 'Taiwan, Province of China': 'TWN', 'Czech Republic': 'CZE' };
const place = (v) => [...new Set(String(v ?? '').split(/;\s*/).map((n) => NAMES[n.trim()] ?? english.get(n.trim().toLowerCase())).filter(Boolean))];
const SECTORS = [['gobierno', /Government|Civil service|Legislative|Judiciary|Political|Election/], ['defensa', /Military|Defence|Police|Intelligence/], ['energia', /Energy/], ['agua', /Water/], ['salud', /Health/], ['finanzas', /Finance/], ['transporte', /Transport|Space/], ['telecomunicaciones', /Telecom|Digital/], ['industria', /Manufact|Chemical|Food/], ['medios', /Media|Journal/], ['ciencia', /Research|Education/]];
const ACTS = [['robo', /Data theft/], ['interrupcion', /Disruption/], ['rescate', /Ransomware/], ['intrusion', /Hijacking/]];
// «Estatal» incluye a los grupos que las fuentes vinculan con un Estado, no solo a sus organismos.
export function parseCyber(rows, now) {
  const from = iso10(now - 365 * DAY), to = iso10(now + DAY), L = rows.filter((r) => r.start_date >= from && r.start_date <= to).map((r) => {
    const tag = `${r.initiator_category};${r.initiator_category_subcode}`, where = String(r.receiver_category_subcode), act = String(r.incident_type);
    return { t: r.start_date, from: place(r.initiator_country), to: place(r.receiver_country), state: /(^|[;\s-])State(;|$| -)|state-affiliation suggested/.test(tag), s: SECTORS.filter(([, re]) => re.test(where)).map(([k]) => k), a: ACTS.filter(([, re]) => re.test(act)).map(([k]) => k) };
  });
  const sum = (key) => { const m = {}; for (const r of L) for (const i of r[key]) { const x = (m[i] ??= { n: 0, state: 0 }); x.n++; if (r.state && r.from.length) x.state++; } return Object.entries(m).map(([iso, x]) => ({ iso, ...x })).sort((a, b) => b.n - a.n); };
  return { from, n: L.length, known: L.filter((r) => r.from.length).length, to: sum('to'), origin: sum('from').filter((x) => x.state).sort((a, b) => b.state - a.state), list: L.filter((r) => r.state && r.from.length && r.to.length).sort((a, b) => b.t.localeCompare(a.t)) };
}
async function cyber(db, now) {
  // La tabla pública de EuRepoC se consulta como lo hace su propia página: se leen los filtros iniciales y se pide el último año.
  const B = 'https://database.eurepoc-dashboard.eu/', [layout, deps] = await Promise.all([pull(`${B}_dash-layout`), pull(`${B}_dash-dependencies`)]), props = {};
  (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (o.props?.id) props[o.props.id] = o.props; Object.values(o).forEach(walk); } })(layout);
  const d = deps.find((x) => x.output.includes('datatable.data.')), set = { start_date: iso10(now - 366 * DAY), page_size: 5000, page_current: 0, sort_by: [], href: B };
  const outputs = d.output.slice(2, -2).split('...').map((o) => ({ id: o.slice(0, o.lastIndexOf('.')), property: o.slice(o.lastIndexOf('.') + 1) }));
  const r = await pull(`${B}_dash-update-component`, 'json', 2, { output: d.output, outputs, inputs: d.inputs.map((i) => ({ ...i, value: set[i.property] ?? props[i.id]?.[i.property] ?? null })), changedPropIds: ['date-picker-range.start_date'], state: [] });
  const x = parseCyber(r.response.datatable.data, now); if (x.n < 100) throw new Error('EuRepoC: respuesta incompleta');
  setMeta(db, 'cyber', JSON.stringify(x));
}

/* ---------- Inflación y precio de los alimentos ---------- */
const byNum = new Map(countries.map((c) => [+c.num, c.iso3])), median = (l) => quantile(l, 0.5);
export function parseImf(xml) {
  const out = {};
  for (const [, head, body] of xml.matchAll(/<Series ([^>]*)>([\s\S]*?)<\/Series>/g)) {
    const at = (k) => new RegExp(`\\b${k}="([^"]*)"`).exec(head)?.[1], iso = at('COUNTRY'), kind = { CP01: 'food', _T: 'all' }[at('COICOP_1999')]; if (!country.has(iso) || !kind) continue;
    for (const [, y, m, v] of body.matchAll(/TIME_PERIOD="(\d{4})-M(\d\d)" OBS_VALUE="([^"]+)"/g)) if (Number.isFinite(+v)) ((out[iso] ??= {})[kind] ??= {})[`${y}-${m}`] = +v;
  }
  return out;
}
// Del archivo de la FAO (un millón de filas) se leen solo las de inflación de alimentos.
export function parseFao(text, since) {
  const out = {};
  for (const l of text.split('\n')) {
    if (!l.includes('"23014"')) continue;
    const c = l.slice(1).split('","'), iso = byNum.get(+c[1].replace(/\D/g, '')), t = `${c[10]}-${String(c[7] - 7000).padStart(2, '0')}`;
    if (iso && t >= since && c[12] !== '') (out[iso] ??= {})[t] = +c[12];
  }
  return out;
}
// De alimentos se usa el dato más nuevo entre las dos fuentes. Si en los meses que comparten no coinciden ni de cerca, el del FMI está mal empalmado y se descarta.
export function mergePrices(imf, fao, now) {
  const since = iso10(now - 400 * DAY).slice(0, 7), last = (o) => Object.entries(o ?? {}).filter(([t]) => t >= since).sort().at(-1), out = [];
  for (const iso of new Set([...Object.keys(imf), ...Object.keys(fao)])) {
    const A = imf[iso]?.food ?? {}, B = fao[iso] ?? {}, gap = Object.keys(A).filter((t) => t in B).map((t) => Math.abs(A[t] - B[t]));
    const a = gap.length && median(gap) > 20 ? null : last(A), b = last(B), f = a && (!b || a[0] >= b[0]) ? [...a, 'FMI'] : b && [...b, 'FAO'], g = last(imf[iso]?.all);
    if (f || g) out.push({ iso, ...(f && { food: +f[1].toFixed(1), at: f[0], src: f[2] }), ...(g && { all: +g[1].toFixed(1), allAt: g[0] }) });
  }
  return out.sort((a, b) => (b.food ?? -99) - (a.food ?? -99));
}
export const parseIndex = (text) => text.split(/\r?\n/).map((l) => l.split(',')).filter(([t, v]) => /^\d{4}-\d\d$/.test(t) && t >= '2019' && +v > 0).map(([t, v, meat, dairy, cereals, oils, sugar]) => [t, +v, +cereals, +oils, +meat, +dairy, +sugar]);
async function prices(db, now) {
  const since = iso10(now - 480 * DAY).slice(0, 7), [xml, zip, idx] = await Promise.all([pull(`https://api.imf.org/external/sdmx/2.1/data/CPI/.CPI.CP01+_T.YOY_PCH_PA_PT.M?startPeriod=${since}`, 'text'), pull('https://bulks-faostat.fao.org/production/ConsumerPriceIndices_E_All_Data_(Normalized).zip', 'arrayBuffer'), pull('https://www.fao.org/media/docs/worldfoodsituationlibraries/wfs-library/food_price_indices_data.csv', 'text')]);
  const list = mergePrices(parseImf(xml), parseFao(unzipSingle(Buffer.from(zip)).toString('latin1'), since), now), index = parseIndex(idx);
  if (list.length < 120 || index.length < 80) throw new Error('Precios: respuesta incompleta');
  setMeta(db, 'prices', JSON.stringify({ list, index }));
}

/* ---------- Desastres naturales ---------- */
const GDACS = 'https://www.gdacs.org/gdacsapi/api/events', ALERT = { Green: 0, Orange: 1, Red: 2 };
// Las alertas verdes solo interesan mientras duran; las naranjas y rojas, dos meses. Los incendios y sismos verdes son cientos y casi nunca causan daños.
const KEEP = { FL: 10, TC: 7, VO: 30, DR: 20, EQ: 0, WF: 0 };
const active = (k, level, to, now) => (level || KEEP[k] > 0) && to >= iso10(now - (level ? 60 : KEEP[k]) * DAY);
export function parseHazards(features, now) {
  const M = new Map();
  for (const { geometry: g, properties: p } of features) {
    const level = ALERT[p.alertlevel], to = p.todate.slice(0, 10), k = p.eventtype; if (!(k in KEEP) || level === undefined || g?.type !== 'Point' || !active(k, level, to, now)) continue;
    M.set(`${k}${p.eventid}`, { id: `${k}${p.eventid}`, k, level, at: g.coordinates.map((x) => +x.toFixed(2)), from: p.fromdate.slice(0, 10), to, isos: [...new Set((p.affectedcountries?.length ? p.affectedcountries.map((c) => c.iso3) : [p.iso3]).filter((i) => country.has(i)))].sort((a, b) => country.get(b).pop - country.get(a).pop), n: Math.round((p.severitydata?.severity ?? 0) * 10) / 10, ...(k === 'TC' && { name: String(p.eventname).replace(/-\d+$/, '') }), url: `https://www.gdacs.org/report.aspx?eventid=${p.eventid}&episodeid=${p.episodeid}&eventtype=${k}` });
  }
  return [...M.values()];
}
// Muertes que GDACS recoge de los partes locales. Un parte repetido se cuenta una vez; aun así es un piso, no un total.
export const deathsIn = (reports) => [...new Map((reports ?? []).filter((r) => r.sendainame === 'death').map((r) => [`${r.description}|${String(r.onset_date).slice(0, 10)}`, num(r.sendaivalue)])).values()].reduce((a, n) => a + n, 0);
async function haz(db, now) {
  const span = `fromdate=${iso10(now - 60 * DAY)}&todate=${iso10(now + DAY)}`, l = [], failed = [];
  // GDACS a veces tarda: cada tipo se pide por separado y, si uno falla, queda lo último guardado de ese tipo.
  await Promise.all(Object.keys(KEEP).map(async (k) => {
    try { const text = await pull(`${GDACS}/geteventlist/SEARCH?eventlist=${k}&alertlevel=${KEEP[k] ? 'green;' : ''}orange;red&${span}`, 'text', 2, undefined, 45000); l.push(...parseHazards(text ? JSON.parse(text).features ?? [] : [], now)); } catch (e) { failed.push(`${k} ${e.message}`); }
  }));
  if (failed.length === Object.keys(KEEP).length) throw new Error(`GDACS: ${failed[0]}`);
  if (failed.length) console.warn('GDACS, sin respuesta:', failed.join('; '));
  l.push(...JSON.parse(getMeta(db, 'haz') ?? '[]').filter((x) => failed.some((f) => f.startsWith(x.k))));
  const floods = l.filter((x) => x.k !== 'DR' && !failed.some((f) => f.startsWith(x.k)));
  // De a seis consultas por vez. Si un parte no responde, el desastre queda sin cifra de muertes.
  await Promise.all(Array.from({ length: 6 }, async () => { for (let x; (x = floods.shift());) try { x.dead = deathsIn((await pull(`${GDACS}/geteventdata?eventtype=${x.k}&eventid=${x.id.slice(2)}`, 'json', 1)).properties.sendai); } catch { /* sin cifra */ } }));
  setMeta(db, 'haz', JSON.stringify(l.sort((a, b) => b.level - a.level || (b.dead ?? 0) - (a.dead ?? 0) || b.to.localeCompare(a.to))));
}

/* ---------- Brotes de enfermedades ---------- */
const ILL = [[/ebola/i, 'Ébola'], [/marburg/i, 'Marburgo'], [/nipah/i, 'Virus Nipah'], [/mpox/i, 'Mpox'], [/MERS|middle east respiratory/i, 'MERS'], [/yellow fever/i, 'Fiebre amarilla'], [/cholera/i, 'Cólera'], [/measles/i, 'Sarampión'], [/polio/i, 'Poliomielitis'], [/influenza|H5N1|H9N2|avian/i, 'Gripe aviar o zoonótica'], [/arboviral/i, 'Dengue, zika y chikunguña'], [/chikungunya/i, 'Chikunguña'], [/dengue/i, 'Dengue'], [/zika/i, 'Zika'], [/lassa/i, 'Fiebre de Lassa'], [/crimean/i, 'Fiebre de Crimea-Congo'], [/meningo|meningitis/i, 'Meningitis'], [/diphtheria/i, 'Difteria'], [/plague/i, 'Peste'], [/rift valley/i, 'Fiebre del valle del Rift'], [/hantavirus/i, 'Hantavirus'], [/anthrax/i, 'Ántrax'], [/west nile/i, 'Virus del Nilo Occidental'], [/undetermined|unknown/i, 'Enfermedad sin identificar']];
const REGIONS = [[/african region/i, 'África'], [/americas/i, 'las Américas'], [/south-east asia/i, 'Asia sudoriental'], [/european region/i, 'Europa'], [/eastern mediterranean/i, 'Mediterráneo oriental'], [/western pacific/i, 'Pacífico occidental'], [/global|multi-?country|worldwide/i, 'varios países']];
const gazette = [...new Map([...english, ...Object.entries(NAMES).map(([n, i]) => [n.toLowerCase(), i]), ['united states of america', 'USA'], ['russian federation', 'RUS']])].sort((a, b) => b[0].length - a[0].length);
export function parseOutbreaks(rows, now) {
  const out = [];
  for (const r of [...rows].sort((a, b) => b.PublicationDate.localeCompare(a.PublicationDate))) {
    const t = r.PublicationDate.slice(0, 10), name = ILL.find(([re]) => re.test(r.Title))?.[1]; if (!name || t < iso10(now - 60 * DAY)) continue;
    let rest = ` ${r.Title.toLowerCase().replace(/[^\p{L}' .-]/gu, ' ').replace(/[\u2010-\u2015-]/g, ' ')} `; const isos = [];
    for (const [n, iso] of gazette) { const k = ` ${n.replace(/-/g, ' ')} `; if (rest.includes(k)) { if (!isos.includes(iso)) isos.push(iso); rest = rest.replaceAll(k, '  '); } }
    const where = isos.length ? null : REGIONS.find(([re]) => re.test(r.Title))?.[1] ?? null; if (!isos.length && !where) continue;
    // Queda solo el aviso más nuevo de cada brote.
    if (out.some((x) => x.name === name && (isos.length ? x.isos.some((i) => isos.includes(i)) : x.where === where))) continue;
    out.push({ name, t, isos, ...(where && { where }), url: `https://www.who.int/emergencies/disease-outbreak-news/item${r.ItemDefaultUrl}` });
  }
  return out;
}
async function ill(db, now) {
  const { value } = await pull('https://www.who.int/api/news/diseaseoutbreaknews?$orderby=PublicationDateAndTime%20desc&$top=40&$select=Title,PublicationDate,ItemDefaultUrl');
  if (!(value?.length > 10)) throw new Error('OMS: respuesta incompleta');
  setMeta(db, 'ill', JSON.stringify(parseOutbreaks(value, now)));
}

/* ---------- Golpes de Estado ---------- */
// Países que ya no existen con ese nombre: cuentan para el que los sucedió. Vietnam del Sur no tiene sucesor y queda sin país.
const PAST = { 'yemen arab republic; n. yemen': 'YEM', "yemen people's republic; s. yemen": 'YEM', iran: 'IRN', laos: 'LAO', 'south korea': 'KOR', 'sao tome and principe': 'STP' };
export function parseCoups(text) {
  const it = csv(text), head = it.next().value, at = (k) => head.indexOf(k), [C, Y, M, D, K, V] = ['country', 'year', 'month', 'day', 'coup', 'version'].map(at), out = []; let version = '';
  if (Math.min(C, Y, M, D, K) < 0) throw new Error('Golpes de Estado: formato desconocido');
  for (const r of it) {
    if (!/^(1|2)$/.test(r[K] ?? '') || !(+r[Y] >= 1950)) continue;
    const n = r[C].toLowerCase(), iso = PAST[n] ?? english.get(n) ?? gazette.find(([g]) => g === n)?.[1] ?? null;
    out.push([`${r[Y]}-${r[M].padStart(2, '0')}-${r[D].padStart(2, '0')}`, iso, r[K] === '2' ? 1 : 0, ...(iso ? [] : [r[C]])]); version = r[V] || version;
  }
  if (out.length < 400) throw new Error('Golpes de Estado: respuesta incompleta');
  return { asOf: version.replace(/^V/, '').replaceAll('.', '-'), list: out.sort((a, b) => b[0].localeCompare(a[0])) };
}
const POWELL = 'https://jonathanmpowell.com';
async function coup(db) {
  // Cada versión sale con un archivo nuevo: se busca el más reciente en la página de los autores.
  const page = await pull(`${POWELL}/coups/`, 'text'), file = [...page.matchAll(/\/wp-content\/uploads\/\d{4}\/\d\d\/pt_(\d{8})[\w-]*\.csv/g)].sort((a, b) => b[1].localeCompare(a[1]))[0];
  if (!file) throw new Error('Golpes de Estado: no se encontró el archivo');
  setMeta(db, 'coup', JSON.stringify(parseCoups(await pull(POWELL + file[0], 'text'))));
}

/* ---------- Focos de calor ---------- */
const FIRMS = 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_7d.csv';
// Lugares con hechos violentos de los últimos tres días, dentro de la zona de un conflicto. Se omiten los que GDELT solo ubica por país, estado o provincia.
export function violentPlaces(db, now, conflicts) {
  const inside = (e) => conflicts.some((c) => c.theatre.includes(e.iso) && e.lon >= c.bbox[0] && e.lon <= c.bbox[2] && e.lat >= c.bbox[1] && e.lat <= c.bbox[3]);
  const from = new Date(now - 3 * DAY).toISOString().replace(/\D/g, '').slice(0, 14);
  return db.prepare('SELECT lat, lon, place, iso, url, MAX(mentions) m FROM events WHERE ts > ? GROUP BY lat, lon').all(from).filter((e) => inside(e) && !/\(general\)|\b(state|province|region|district) of\b|^[^,]*\b(state|province|region)\b/i.test(e.place))
    .map((e) => ({ id: `e:${e.lat},${e.lon}`, name: e.place.split(',')[0].trim(), at: [e.lon, e.lat], iso: e.iso, why: 'hecho', url: e.url }));
}
async function fire(db, now) {
  const rows = parseFires(await pull(FIRMS, 'text', 2, undefined, 60000)); if (rows.length < 20000) throw new Error('FIRMS: respuesta incompleta');
  const slim = (why) => (s) => ({ id: `${why[0]}:${s.id}`, name: s.name, at: s.at, iso: s.iso, why });
  const { cells, ...r } = analyse(rows, [...json('data/resources.json').sites.map(slim('recurso')), ...json('data/bases.json').bases.map(slim('base')), ...violentPlaces(db, now, json('data/conflicts.json').conflicts)]);
  setMeta(db, 'fire', JSON.stringify(r)); setMeta(db, 'fire_cells', JSON.stringify(cells));
}
export const fireCells = (db) => JSON.parse(getMeta(db, 'fire_cells') ?? '[]');

// Cada cuánto se vuelve a consultar cada fuente.
const JOBS = { coup: [coup, 3 * DAY], fire: [fire, 6 * HOUR], prices: [prices, DAY], haz: [haz, 3 * HOUR], ill: [ill, 12 * HOUR], sanc: [sanc, DAY], vote: [vote, DAY], cyber: [cyber, DAY], food: [food, DAY], nuke: [nuke, 7 * DAY], gps: [gps, 6 * HOUR], oil: [oil, 6 * HOUR], people: [people, 3 * DAY], net: [net, 50 * 6e4], mil: [mil, 7 * DAY] };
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
  const B = by('nuke'), ny = Object.values(B).flatMap(Object.keys).sort().at(-1);
  const nukes = Object.keys(B).map((iso) => { const s = Object.entries(B[iso]).map(([y, v]) => [+y, v]); return { iso, name: name(iso), n: B[iso][ny] ?? 0, before: B[iso][String(ny - 10)] ?? null, series: s.filter(([, v], i) => v || s[i + 1]?.[1] || s[i - 1]?.[1]) }; }).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const hungry = JSON.parse(getMeta(db, 'food') ?? '[]').map((x) => ({ ...x, name: name(x.iso), over: x.to < iso10(now) }));
  const saved = (k) => JSON.parse(getMeta(db, k) ?? 'null'), named = (l) => l.map((x) => ({ ...x, name: name(x.iso) })), today = iso10(now), limit = iso10(now + 365 * DAY);
  const Cy = saved('cyber'), Sa = saved('sanc'), Pr = saved('prices');
  // Una fecha de mes o de año sin día sigue vigente hasta que termina ese período.
  const votes = (saved('vote') ?? []).filter((x) => x.t >= today.slice(0, x.t.length) && x.t <= limit.slice(0, x.t.length)).sort((a, b) => (a.t.length === 4) - (b.t.length === 4) || a.t.localeCompare(b.t));
  return { prices: Pr && { ...Pr, list: named(Pr.list) }, haz: saved('haz')?.filter((x) => active(x.k, x.level, x.to, now)) ?? null, ill: saved('ill'), coup: saved('coup'), fire: saved('fire'), sanc: Sa && named(Sa), vote: votes.length ? named(votes) : null, cyber: Cy && { ...Cy, to: named(Cy.to), origin: named(Cy.origin) }, food: hungry.length ? hungry : null, gps: readGps(db, all), nuke: nukes.length ? { year: +ny, list: nukes } : null, oil: all.all('oil').map((r) => [r.t, r.v]), people: ppl.length ? { year: py, mid: now < Date.UTC(py + 1, 5, 10), list: ppl } : null, mil: spend.length ? { year: +my, before: my - 5, list: spend } : null, net: web && { at: N.at, drop: DROP, hours: MIN_HOURS, list: web } };
}
export const netSeries = (db, iso) => db.prepare("SELECT t, v FROM indicator WHERE kind = 'net' AND iso = ? ORDER BY t").all(iso).map((r) => [r.t, r.v]);
