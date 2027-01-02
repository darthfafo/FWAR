// Escenarios: ¿la violencia se agrava, sigue parecida o baja?
//
// Para cada conflicto se buscan las 300 situaciones más parecidas desde 1990 (países con al menos
// 100 muertes en un año) y se cuenta cómo siguieron. "Parecida" mira tres cosas: cuántas muertes
// hubo en el año, si los últimos 3 meses van por encima o por debajo de ese ritmo, y cómo viene
// el año frente al anterior. Cada país y mes es un caso, así que los casos vecinos se repiten.
// scripts/evaluate-scenarios.mjs comprueba el resultado con años que el cálculo no vio.
import { countries } from './series.mjs';
import { LAG, loadPanel, toMonth } from './forecast.mjs';

export const K = 300, UP = 1.5, MIN12 = 100, MIN_REF = 10, SPANS = { q: 3, y: 12 };
const log = Math.log1p, FIRST = 1989 * 12, FROM = 1990 * 12 + 11;
const prefix = (d) => { const a = new Float64Array(d.length + 1); for (let i = 0; i < d.length; i++) a[i + 1] = a[i] + d[i]; return a; };
const sum = (a, t, w) => a[t - FIRST + 1] - a[Math.max(0, t - FIRST + 1 - w)];
// 0: se agrava (más de una vez y media); 1: sigue parecido; 2: baja a menos de dos tercios.
export const outcome = (next, ref) => (next > ref * UP ? 0 : next < ref / UP ? 2 : 1);

export function situation(a, t, H) {
  const d12 = sum(a, t, 12), d3 = sum(a, t, 3), before = sum(a, t - 12, 12), ref = H === 3 ? d3 : d12 * H / 12;
  if (d12 < MIN12 || ref < MIN_REF) return null;
  return { ref, z: [log(d12) / 1.5, log(d3) - log(d12 / 4), (log(d12) - log(before)) / 2] };
}
export function cases(P, H) {
  const out = [];
  for (const iso of P.isos) { const a = prefix(P.D.get(iso)); for (let t = FROM; t + LAG + H - 1 <= P.end; t++) { const s = situation(a, t, H); if (!s) continue; const next = sum(a, t + LAG + H - 1, H); out.push({ iso, t, z: s.z, y: outcome(next, s.ref), quiet: next < s.ref / 10 }); } }
  return out;
}
export function odds(C, z, k = K) {
  const clim = [0, 1, 2].map((j) => C.filter((c) => c.y === j).length / C.length), calm = C.filter((c) => c.quiet).length / C.length;
  const near = C.map((c) => [Math.hypot(c.z[0] - z[0], c.z[1] - z[1], c.z[2] - z[2]), c]).sort((a, b) => a[0] - b[0]).slice(0, k);
  const mix = (n, base) => (n + 10 * base) / (near.length + 10);
  return { p: [0, 1, 2].map((j) => mix(near.filter(([, c]) => c.y === j).length, clim[j])), quiet: mix(near.filter(([, c]) => c.quiet).length, calm), far: near[near.length >> 1][0], places: new Set(near.map(([, c]) => c.iso)).size };
}

// groups: { id: [países] }. Las muertes de un conflicto se suman antes de comparar.
export function buildScenarios(db, groups, now = new Date()) {
  const P = loadPanel(db); if (!P) return null;
  const T = Math.min(now.getUTCFullYear() * 12 + now.getUTCMonth(), P.end + LAG), known = new Set(countries.map((c) => c.iso3)), list = {}, f = (x) => +x.toFixed(3);
  for (const [k, H] of Object.entries(SPANS)) {
    const C = cases(P, H);
    for (const [id, isos] of Object.entries(groups)) {
      const d = new Float64Array(P.end - FIRST + 1); for (const i of isos) if (known.has(i)) P.D.get(i).forEach((v, j) => { d[j] += v; });
      const s = situation(prefix(d), P.end, H); if (!s) continue;
      const o = odds(C, s.z); (list[id] ??= {})[k] = { p: o.p.map(f), quiet: f(o.quiet), ref: Math.round(s.ref), far: f(o.far), places: o.places };
    }
  }
  return { through: toMonth(P.end), spans: Object.fromEntries(Object.entries(SPANS).map(([k, H]) => [k, [toMonth(T), toMonth(T + H - 1)]])), list };
}
export const scenarioKey = (db) => { const r = db.prepare('SELECT MAX(month) m, SUM(deaths) d FROM deaths_month').get(); return `${r.m}|${r.d}`; };
