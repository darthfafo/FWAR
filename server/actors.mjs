// Grupos armados no estatales: conteo de UCDP más las fichas de data/groups.json.
// Cada hecho se asigna a todos los grupos que participaron, así que las cifras no se suman entre sí.
import { json } from './db.mjs';
import { getMeta } from './ucdp.mjs';
import { country } from './series.mjs';
import { toIdx, toMonth } from './forecast.mjs';
const { groups: curated, state: STATE } = json('data/groups.json');
const EMBLEMS = json('data/emblems.json');
const MIN = 25; // sin ficha propia, aparecen desde este número de muertes en 12 meses

export function actors(db) {
  const names = new Map(db.prepare('SELECT id, name FROM group_name').all().map((r) => [r.id, r.name]));
  const byName = new Map([...names].map(([id, n]) => [n.toLowerCase(), id]));
  // "JNIM, FLA" es una acción conjunta: cuenta para cada uno.
  const split = new Map([...names].map(([id, n]) => [id, n.includes(',') ? n.split(',').map((x) => byName.get(x.trim().toLowerCase())).filter((x) => x && x !== id) : []]));
  const parts = (id) => (split.get(id)?.length ? split.get(id) : id ? [id] : []);
  // Los archivos traen algún hecho suelto fechado después del último mes completo: no se cuenta.
  const through = getMeta(db, 'ucdp_through');
  if (!through || !names.size) return { through: null, list: [] };
  const t = toIdx(through), from12 = toMonth(t - 11), from24 = toMonth(t - 23), G = new Map();
  const rows = db.prepare('SELECT month, iso, a, b, deaths FROM group_month WHERE month >= ? UNION ALL SELECT month, iso, a, b, deaths FROM group_candidate WHERE month >= ? AND month <= ?').all(from24, from24, through);
  for (const r of rows) for (const id of new Set([...parts(r.a), ...parts(r.b)])) {
    if (STATE[id]) continue;
    const g = G.get(id) ?? G.set(id, { last12: 0, prev12: 0, iso: new Map(), foes: new Map() }).get(id);
    if (r.month < from12) { g.prev12 += r.deaths; continue; }
    g.last12 += r.deaths; g.iso.set(r.iso, (g.iso.get(r.iso) ?? 0) + r.deaths);
    for (const o of parts(r.a).includes(id) ? parts(r.b) : parts(r.a)) if (o !== id) g.foes.set(o, (g.foes.get(o) ?? 0) + r.deaths);
  }
  const top = (m, n) => [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const label = new Map(curated.map((c) => [c.id, c.name]));
  const where = (g) => top(g.iso, 6).map((iso) => ({ iso, name: country.get(iso)?.name ?? iso }));
  const seen = new Set(curated.map((c) => c.id));
  const list = curated.map((c) => {
    const g = G.get(c.id);
    return { ...c, emblem: EMBLEMS[c.id], backers: c.backers.map((b) => ({ ...b, name: country.get(b.iso)?.name ?? b.iso })), last12: g?.last12 ?? null, prev12: g?.prev12 ?? null, countries: g ? where(g) : [] };
  });
  for (const [id, g] of G) if (!seen.has(id) && g.last12 >= MIN)
    list.push({ id, name: names.get(id), auto: true, last12: g.last12, prev12: g.prev12, countries: where(g), against: top(g.foes, 3).map((i) => label.get(i) ?? STATE[i] ?? names.get(i)) });
  return { through, total: [...G.values()].filter((g) => g.last12 > 0).length, list: list.sort((a, b) => (b.last12 ?? -1) - (a.last12 ?? -1)) };
}
