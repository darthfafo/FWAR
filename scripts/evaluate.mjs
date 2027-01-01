import { openDb } from '../server/db.mjs';
import { loadSeries } from '../server/series.mjs';
import { trainAndValidate, HIGH } from '../server/model.mjs';
const S = loadSeries(openDb());
console.log('días:', S.days.length, 'países:', S.countries.size, 'pares:', S.dyads.size);
for (const [n, l, f, h] of [['países', S.countries, S.neighboursOf, HIGH.country], ['pares', S.dyads, null, HIGH.dyad]]) {
  const r = trainAndValidate([...l.values()], f, h);
  console.log('\n' + n, 'utilizable:', r.usable, r.reason ?? '');
  if (r.score) { const { bins, onset, ...s } = r.score; console.table([Object.fromEntries(Object.entries(s).map(([k, v]) => [k, +v.toFixed(3)]))]); console.table(bins); console.log('inicio', onset); console.log(Object.fromEntries(r.model.names.map((k, j) => [k, +r.model.b[j + 1].toFixed(2)]))); }
}
