// Acuerdos de paz y treguas de cada conflicto → data/peace.json
// Fuente: PA-X Peace Agreements Database, Universidad de Edimburgo. Licencia CC BY-NC-SA 4.0, que también rige el archivo generado.
// Sale una versión por año: al aparecer otra, cambiar FILE y THROUGH. No se cuentan los acuerdos locales, entre comunidades.
// Uso: node scripts/build-peace.mjs
import { writeFileSync } from 'node:fs';
import { csv } from '../server/ucdp.mjs';

const FILE = 'https://www.peaceagreements.org/cms/documents/4482/pax_data_2257_agreements_20-07-26.csv', VERSION = '10', THROUGH = '2025-12-31', FROM = '2000', KEEP = 3;
// Procesos de PA-X (columna PP) que corresponden a cada ficha.
const PROCESSES = {
  ucrania: [121, 170], yemen: [123, 145], gaza: [63], libano: [64], siria: [115], sudan: [21, 156], etiopia: [37, 39, 172], congo: [31, 169, 173, 182], sahel: [74],
  nigeria: [136, 152], somalia: [87], sursudan: [107], mozambique: [79], afpak: [86, 189], indopak: [53], myanmar: [80, 164], tailandia: [181], corea: [84],
  colombia: [101, 144, 176, 177, 183, 184, 185, 186], haiti: [179],
};

const res = await fetch(FILE, { headers: { 'user-agent': 'conflict-dashboard/1.0' }, signal: AbortSignal.timeout(60000) });
if (!res.ok) throw new Error(`PA-X: HTTP ${res.status}`);
const [head, ...rows] = [...csv((await res.text()).replace(/^\uFEFF/, ''))], col = (n) => { const i = head.indexOf(n); if (i < 0) throw new Error(`PA-X: falta la columna ${n}`); return i; };
const [PP, ID, TITLE, DATE, STAGE, TYPE, STATUS] = ['PP', 'AgtId', 'Agt', 'Dat', 'Stage', 'Agtp', 'Status'].map(col);
const all = rows.filter((r) => r.length === head.length && r[DATE] >= FROM && r[TYPE] !== 'IntraLocal');
const conflicts = {};
for (const [id, pp] of Object.entries(PROCESSES)) {
  const l = all.filter((r) => pp.includes(+r[PP])).sort((a, b) => b[DATE].localeCompare(a[DATE]) || b[ID] - a[ID]);
  if (!l.length) throw new Error(`PA-X: ${id} sin acuerdos`);
  conflicts[id] = { n: l.length, truces: l.filter((r) => r[STAGE] === 'Cea').length, first: l.at(-1)[DATE].slice(0, 4),
    list: l.slice(0, KEEP).map((r) => ({ t: r[DATE], id: +r[ID], k: r[STAGE], ...(r[STATUS].startsWith('Unilateral') && { one: true }), title: r[TITLE].replace(/\s+/g, ' ').trim() })) };
}
const body = Object.entries(conflicts).map(([id, { list, ...c }]) => `    ${JSON.stringify(id)}: {${JSON.stringify(c).slice(1, -1)},"list":[\n${list.map((x) => `      ${JSON.stringify(x)}`).join(',\n')}\n    ]}`).join(',\n');
writeFileSync(new URL('../data/peace.json', import.meta.url), `{\n  "source": "PA-X Peace Agreements Database", "version": "${VERSION}", "license": "CC BY-NC-SA 4.0", "from": "${FROM}", "through": "${THROUGH}",\n  "conflicts": {\n${body}\n  }\n}\n`);
console.log(Object.entries(conflicts).map(([k, v]) => `${k} ${v.n} (${v.truces}) ${v.list[0].t}`).join('\n'));
