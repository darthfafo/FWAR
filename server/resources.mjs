// Recursos estratégicos: qué parte de la producción mundial está en países en conflicto.
// Los yacimientos y los porcentajes se cargan a mano (data/resources.json); las muertes, el pronóstico y los barcos se actualizan solos.
import { json } from './db.mjs';
import { country } from './series.mjs';

const { types, sites, asOf } = json('data/resources.json');
export const GRAVE = 1000; // muertes en 12 meses desde las que un país cuenta como violencia grave
export const HIT = ['afectado', 'parado', 'armado'];
const r1 = (x) => Math.round(x * 10) / 10;

// Cada país cuenta una sola vez, en la situación más seria que le corresponde.
export function level(iso, { exits = {}, conflicts, deaths, straits }) {
  const files = conflicts.filter((c) => c.theatre.includes(iso));
  if (files.some((c) => c.type === 'guerra') || (deaths.get(iso)?.last12 ?? 0) >= GRAVE) return 'grave';
  if (Object.entries(exits).some(([id, l]) => l.includes(iso) && (straits.get(+id)?.change ?? 0) <= -0.25)) return 'paso';
  return files.length ? 'menor' : null;
}

export function resources({ conflicts, deaths, straits }) {
  const ids = new Set(conflicts.map((c) => c.id));
  const list = Object.entries(types).map(([id, t]) => {
    const here = sites.filter((s) => s.type === id || s.also?.includes(id)), sum = { grave: 0, paso: 0, menor: 0 };
    const producers = Object.entries(t.share ?? {}).map(([iso, pct]) => {
      const l = level(iso, { exits: t.exits, conflicts, deaths, straits }), d = deaths.get(iso);
      if (l) sum[l] += pct;
      return { iso, name: country.get(iso)?.name ?? iso, pct, level: l, last12: d?.last12 ?? 0, mid: d?.mid ?? 0, conflicts: conflicts.filter((c) => c.theatre.includes(iso)).map((c) => c.id) };
    }).sort((a, b) => b.pct - a.pct);
    return { id, name: t.name, code: t.code, year: t.year ?? null, src: t.src ?? null, note: t.note ?? null, straits: Object.keys(t.exits ?? {}).map(Number), producers,
      exposed: t.share ? { grave: r1(sum.grave), paso: r1(sum.paso), menor: r1(sum.menor) } : null, sites: here.length, hit: here.filter((s) => HIT.includes(s.status)).length };
  });
  const risk = (t) => (t.exposed ? t.exposed.grave + t.exposed.paso : -1);
  return { asOf, grave: GRAVE, types: list.sort((a, b) => risk(b) - risk(a)), sites: sites.map((s) => ({ ...s, country: country.get(s.iso)?.name ?? s.iso, conflicts: s.conflicts.filter((c) => ids.has(c)) })) };
}
