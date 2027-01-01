// Genera data/countries.json a partir de la tabla de GeoNames (CC BY 4.0).
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const es = new Intl.DisplayNames('es-419', { type: 'region' });
const rows = readFileSync(new URL('data/geonames-countryInfo.txt', root), 'utf8')
  .split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
const iso2to3 = Object.fromEntries(rows.map((r) => [r[0], r[1]]));
const out = rows.filter((r) => r[1] && !['CS', 'AN'].includes(r[0])).map((r) => ({
  iso3: r[1], iso2: r[0], num: r[2].padStart(3, '0'), fips: r[3], pop: +r[7] || 0, name: es.of(r[0]) ?? r[4], en: r[4],
  neighbours: (r[17] || '').split(',').map((c) => iso2to3[c.trim()]).filter(Boolean),
}));
writeFileSync(new URL('data/countries.json', root), JSON.stringify(out));
console.log(out.length, 'países');
