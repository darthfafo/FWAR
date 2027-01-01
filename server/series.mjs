import { json } from './db.mjs';
import { makeSeries } from './model.mjs';
export const countries = json('data/countries.json');
export const country = new Map(countries.map((c) => [c.iso3, c]));

export function loadSeries(db, now = new Date()) {
  // El día en curso está incompleto: las series terminan ayer (UTC).
  const today = now.toISOString().slice(0, 10).replace(/-/g, '');
  const span = db.prepare("SELECT MIN(substr(ts,1,8)) a FROM files WHERE sampled=1").get().a;
  const days = [];
  if (span) for (let t = Date.parse(`${span.slice(0, 4)}-${span.slice(4, 6)}-${span.slice(6)}T00:00Z`); ; t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
    if (d >= today) break; days.push(d);
  }
  const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); (m.get(k) ?? m.set(k, []).get(k)).push(r); } return m; };
  const C = group(db.prepare('SELECT * FROM country_day').all(), (r) => r.iso);
  const D = group(db.prepare('SELECT * FROM dyad_day').all(), (r) => `${r.a}|${r.b}`);
  const build = (m, min) => new Map([...m].filter(([, r]) => r.reduce((a, x) => a + x.n, 0) >= min).map(([k, r]) => [k, makeSeries(k, days, r)]));
  const cs = build(C, 1);
  const neighboursOf = (k) => (country.get(k)?.neighbours ?? []).map((n) => cs.get(n)).filter(Boolean);
  return { days, countries: cs, dyads: build(D, 60), countryRows: C, neighboursOf };
}
