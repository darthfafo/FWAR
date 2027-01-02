// Pronóstico de víctimas: muertes por violencia organizada en los próximos 3 meses.
//
// Para cada mes de origen T se usa solo lo que se sabría al empezar ese mes: las muertes
// de UCDP hasta T-2, porque se publican con más de un mes de demora.
// Objetivo: suma de muertes de T, T+1 y T+2.
//
// También se probó agregar las noticias de GDELT desde 2015. A este horizonte no mejoraron
// el acierto, por eso no entran en el modelo.
import { country, countries } from './series.mjs';
import { trainGbm, predictGbm, explainGbm } from './gbm.mjs';

export const H = 3, LAG = 2, LEVELS = { conflict: 25, war: 250 }, TRAIN_FROM = 1994 * 12;
export const VERSION = 1;
const log = Math.log1p, FIRST = 1989 * 12;
export const toIdx = (m) => +m.slice(0, 4) * 12 + +m.slice(4) - 1;
export const toMonth = (i) => `${Math.floor(i / 12)}${String((i % 12) + 1).padStart(2, '0')}`;

export const FEATURES = {
  d1: 'Muertes en el último mes conocido', d3: 'Muertes en los últimos 3 meses', d6: 'Muertes en el último semestre',
  d12: 'Muertes en el último año', d60: 'Historia de los últimos 5 años', calm: 'Tiempo sin violencia',
  change: 'Cambio frente a los meses previos', near: 'Violencia en países vecinos', pop: 'Tamaño de la población',
};
const names = Object.keys(FEATURES);

export function loadPanel(db) {
  const last = db.prepare('SELECT MAX(month) m FROM deaths_month').get().m;
  if (!last) return null;
  const end = toIdx(last), D = new Map(countries.map((c) => [c.iso3, new Float64Array(end - FIRST + 1)]));
  for (const r of db.prepare('SELECT month, iso, deaths FROM deaths_month').all()) { const d = D.get(r.iso); if (d) d[toIdx(r.month) - FIRST] = r.deaths; }
  // En los microestados la serie es casi toda ceros: quedan fuera los de menos de 300.000 habitantes.
  return { D, end, isos: countries.filter((c) => c.pop > 300000).map((c) => c.iso3) };
}
export const sumTo = (P, iso, t, w) => { const a = P.D.get(iso); let s = 0; for (let i = Math.max(0, t - FIRST - w + 1); i <= t - FIRST; i++) s += a[i]; return s; };

export function row(P, iso, T) {
  const t = T - LAG, s = (w) => sumTo(P, iso, t, w), d = P.D.get(iso), d3 = s(3), d12 = s(12);
  let calm = 0; while (calm < 120 && t - FIRST - calm >= 0 && d[t - FIRST - calm] < 5) calm++;
  const c = country.get(iso);
  return { d1: log(s(1)), d3: log(d3), d6: log(s(6)), d12: log(d12), d60: log(s(60)), calm: log(calm),
    change: log(d3) - log((d12 - d3) / 3), pop: log(c.pop),
    near: log(c.neighbours.reduce((a, n) => a + (P.D.has(n) ? sumTo(P, n, t, 3) : 0), 0)) };
}
export const target = (P, iso, T) => (T + H - 1 > P.end ? null : sumTo(P, iso, T + H - 1, H));

export function examples(P) {
  const E = [];
  for (let T = TRAIN_FROM; T + H - 1 <= P.end; T++) for (const iso of P.isos) { const x = row(P, iso, T); E.push({ iso, T, x, s: target(P, iso, T), known: Math.expm1(x.d3) }); }
  return E;
}
export const fitLevel = (E, level) => trainGbm(E.map((e) => e.x), E.map((e) => (e.s >= level ? 1 : 0)), { names });
// La magnitud se estima como cambio respecto de los últimos 3 meses conocidos: los árboles no
// extrapolan, y si estimaran el nivel directamente aplastarían a las guerras más grandes.
export const fitSize = (E) => trainGbm(E.map((e) => e.x), E.map((e) => log(e.s) - e.x.d3), { names, loss: 'l2' });
export const predictSize = (m, x) => Math.max(0, x.d3 + predictGbm(m, x));

// Margen de error: cuantiles 10 y 90 de los errores pasados, según el tamaño pronosticado.
export const BANDS = [0, 0.5, 1.5, 3, 4.5, 6, 20];
export const band = (m) => Math.max(0, BANDS.findIndex((b, i) => Math.max(0, m) < BANDS[i + 1]));

// Identifica una corrida: si no cambian los datos ni el mes, no hace falta volver a entrenar.
export function forecastKey(db, now = new Date()) {
  const r = db.prepare('SELECT MAX(month) m, SUM(deaths) d FROM deaths_month').get();
  return `${VERSION}|${r.m}|${r.d}|${now.toISOString().slice(0, 7)}`;
}

export function buildForecast(db, validation, now = new Date()) {
  const P = loadPanel(db); if (!P) return null;
  const T = Math.min(now.getUTCFullYear() * 12 + now.getUTCMonth(), P.end + LAG), E = examples(P);
  const mc = fitLevel(E, LEVELS.conflict), mw = fitLevel(E, LEVELS.war), ms = fitSize(E);
  const out = P.isos.map((iso) => {
    const x = row(P, iso, T), m = predictSize(ms, x), [lo, hi] = validation.residuals[band(m)];
    const why = explainGbm(Math.expm1(x.d3) < LEVELS.conflict ? mc : mw, x);
    return {
      iso, last3: sumTo(P, iso, P.end, 3), last12: sumTo(P, iso, P.end, 12), prev12: sumTo(P, iso, P.end - 12, 12),
      p25: +predictGbm(mc, x).toFixed(3), p250: +predictGbm(mw, x).toFixed(3),
      mid: Math.round(Math.expm1(m)), lo: Math.max(0, Math.round(Math.expm1(m + lo))), hi: Math.round(Math.expm1(m + hi)),
      drivers: Object.entries(why).filter(([, v]) => Math.abs(v) > 0.25).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4).map(([k, v]) => ({ label: FEATURES[k], value: +v.toFixed(2) })),
    };
  });
  return { version: VERSION, through: toMonth(P.end), from: toMonth(T), to: toMonth(T + H - 1), trained: E.length, countries: out };
}

// Serie mensual y anual de muertes para un grupo de países.
export function deathSeries(db, isos, months = 36) {
  const P = loadPanel(db); if (!P) return null;
  const list = isos[0] === 'WLD' ? [...P.D.keys()] : isos.filter((i) => P.D.has(i)), at = (t) => list.reduce((a, i) => a + sumTo(P, i, t, 1), 0);
  const monthly = [], years = [];
  for (let t = P.end - months + 1; t <= P.end; t++) monthly.push({ m: toMonth(t), v: at(t) });
  for (let y = FIRST / 12; y * 12 <= P.end; y++) { let v = 0; for (let t = y * 12; t < y * 12 + 12 && t <= P.end; t++) v += at(t); years.push({ y, v }); }
  return { monthly, years, partial: P.end % 12 < 11 ? toMonth(P.end) : null };
}
