// Con quién vota cada país en la ONU y a quién le debe → data/leverage.json
//  - Votos: Biblioteca Dag Hammarskjöld, datos de votación de la Asamblea General (uso no comercial, con cita).
//    Se usan solo las votaciones divididas: aquellas en las que al menos uno de cada cinco países no siguió a la mayoría.
//    En las demás casi todos votan igual y la coincidencia no distingue a nadie.
//    Coincidencia: 1 si votan igual, 0,5 si uno se abstiene, 0 si votan al revés. Las ausencias no cuentan.
//  - Deuda: Banco Mundial, International Debt Statistics. Deuda externa pública o con garantía pública, por acreedor.
// Se guardan solo porcentajes derivados. Uso: node scripts/build-leverage.mjs [votos.csv ya descargado]
// Cada año: cambiar FILE (está en https://digitallibrary.un.org/record/4060887), SESSIONS y YEAR.
import { createReadStream, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { json } from '../server/db.mjs';
import { csv } from '../server/ucdp.mjs';

const POWERS = ['USA', 'CHN', 'RUS'], SESSIONS = ['78', '79', '80'], FILE = '2026_10_15_votes_ga.csv', YEAR = 2024, SPLIT = 0.2, UA = { 'user-agent': 'conflict-dashboard/1.0' };
// El embajador de Myanmar responde al gobierno derrocado en 2021: sus votos no son los de la junta.
const SKIP = new Set(['MMR']);
// Siria cambió de gobierno: cuentan los votos posteriores a la caída de Asad.
const SINCE = { SYR: '2024-12-08' };
const countries = json('data/countries.json'), isos = new Set(countries.map((c) => c.iso3));

async function download() {
  // El archivo se entrega tras una redirección que exige conservar las cookies de la primera respuesta.
  let url = `https://digitallibrary.un.org/record/4060887/files/${FILE}`, cookie = '';
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: { ...UA, cookie }, redirect: 'manual' });
    cookie = [cookie, ...r.headers.getSetCookie().map((c) => c.split(';')[0])].filter(Boolean).join('; ');
    if (r.status >= 300 && r.status < 400) { url = new URL(r.headers.get('location'), url).href; if (new URL(url).hostname !== 'digitallibrary.un.org') throw new Error('ONU: redirección inesperada'); continue; }
    if (r.status !== 200) throw new Error(`ONU: ${r.status}`);
    return Readable.fromWeb(r.body);
  }
  throw new Error('ONU: demasiadas redirecciones');
}
const V = { Y: 1, A: 0, N: -1 }, rolls = new Map(); let head, col, held = '';
for await (const line of createInterface({ input: process.argv[2] ? createReadStream(process.argv[2]) : await download(), crlfDelay: Infinity })) {
  held = held ? `${held}\n${line}` : line; if ((held.split('"').length - 1) % 2) continue;
  const rec = held; held = '';
  if (!head) { head = [...csv(`${rec.replace(/^\ufeff/, '')}\n`)][0]; col = Object.fromEntries(['undl_id', 'ms_code', 'ms_vote', 'date', 'session'].map((k) => { const i = head.indexOf(k); if (i < 0) throw new Error(`ONU: falta ${k}`); return [k, i]; })); continue; }
  if (!/,202\d-/.test(rec)) continue;
  const r = [...csv(`${rec}\n`)][0]; if (!SESSIONS.includes(r[col.session])) continue;
  const x = rolls.get(r[col.undl_id]) ?? rolls.set(r[col.undl_id], { date: r[col.date], v: {} }).get(r[col.undl_id]); x.v[r[col.ms_code]] = V[r[col.ms_vote]];
}
const split = [...rolls.values()].filter(({ v }) => { const l = Object.values(v).filter((x) => x !== undefined), n = [1, 0, -1].map((k) => l.filter((x) => x === k).length); return l.length && 1 - Math.max(...n) / l.length >= SPLIT; });
const votes = {};
for (const iso of new Set(split.flatMap((x) => Object.keys(x.v)))) {
  if (!isos.has(iso)) { console.warn('ONU sin país:', iso); continue; }
  if (SKIP.has(iso)) continue;
  const own = split.filter((x) => x.v[iso] !== undefined && x.date >= (SINCE[iso] ?? ''));
  // Quien faltó a más de la mitad (por deudas con la ONU o por no tener representante) no se compara.
  if (own.length < (SINCE[iso] ? 30 : split.length / 2)) { console.log('pocos votos:', iso, own.length); continue; }
  votes[iso] = POWERS.map((p) => { if (p === iso) return null; const l = own.filter((x) => x.v[p] !== undefined); return Math.round(100 * l.reduce((a, x) => a + 1 - Math.abs(x.v[iso] - x.v[p]) / 2, 0) / l.length); });
}
const median = POWERS.map((_, i) => { const l = Object.values(votes).map((v) => v[i]).filter((x) => x !== null).sort((a, b) => a - b); return l[l.length >> 1]; });

const WB = async (serie, creditor, time) => { const r = await fetch(`https://api.worldbank.org/v2/sources/6/country/all/series/${serie}/counterpart-area/${creditor}/time/${time}?format=json&per_page=49000`, { headers: UA }); const d = await r.json(); if (d.pages !== 1) throw new Error('Banco Mundial: respuesta cortada'); return d.source.data.map((x) => ({ ...Object.fromEntries(x.variable.map((v) => [v.concept, v])), value: x.value })); };
const [stock, gni] = await Promise.all([WB('DT.DOD.DPPG.CD', 'all', `YR${YEAR}`), WB('NY.GNP.MKTP.CD', 'WLD', `YR${YEAR}`)]);
const GNI = new Map(gni.map((x) => [x.Country.id, x.value])), CODE = { 302: 'USA', 730: 'CHN', '087': 'RUS' };
const NAMES = { BND: 'bonos', 901: 'Banco Mundial', 905: 'Banco Mundial', 994: 'préstamos de varios bancos', FCW: 'préstamos de varios bancos' };
const byName = new Map(countries.map((c) => [c.en, c.iso3])), ALIAS = { 'Germany, Fed. Rep. of': 'DEU', 'Russian Federation': 'RUS', 'Korea, Republic of': 'KOR', 'Venezuela, Republic Bolivarian': 'VEN', 'European Union': 'Unión Europea', 'Asian Dev. Bank': 'Banco Asiático de Desarrollo', 'African Dev. Bank': 'Banco Africano de Desarrollo', 'Inter-American Dev. Bank': 'Banco Interamericano de Desarrollo', 'Islamic Dev. Bank': 'Banco Islámico de Desarrollo', 'Corporacion Andina de Fomento': 'Banco de Desarrollo de América Latina (CAF)', 'European Investment Bank': 'Banco Europeo de Inversiones', 'Arab Fund for Economic & Social Development': 'Fondo Árabe de Desarrollo', 'West African Development Bank - BOAD': 'Banco de Desarrollo de África Occidental', 'International Fund for Agricultural Dev.': 'Fondo Internacional de Desarrollo Agrícola', 'OPEC Fund for International Dev.': 'Fondo de la OPEP', 'Eurasian Development Bank': 'Banco Euroasiático de Desarrollo', 'European Bank for Reconstruction and Dev. (EBRD)': 'Banco Europeo de Reconstrucción', 'Caribbean Dev. Bank': 'Banco de Desarrollo del Caribe', Netherlands: 'NLD', 'Central American Bank for Econ. Integration (BCIE)': 'Banco Centroamericano (BCIE)', 'ECO Trade and Dev. Bank': 'Banco de la ECO', 'Dev. Bank of the Central African States (BDEAC)': 'Banco de los Estados de África Central', 'African Export-Import Bank': 'Afreximbank' };
const debt = {}, by = Map.groupBy(stock.filter((x) => isos.has(x.Country.id)), (x) => x.Country.id);
for (const [iso, l] of by) {
  const total = l.find((x) => x['Counterpart-Area'].id === 'WLD')?.value; if (!total) continue;
  const m = new Map(), p = [0, 0, 0];
  for (const { 'Counterpart-Area': c, value } of l) { if (c.id === 'WLD' || !value) continue; const name = c.value.trim(), k = NAMES[c.id] ?? ALIAS[name] ?? byName.get(name) ?? name, i = POWERS.indexOf(CODE[c.id]); if (i >= 0) p[i] = Math.round(100 * value / total); m.set(k, (m.get(k) ?? 0) + value); }
  const g = GNI.get(iso);
  debt[iso] = { p, ...(g && { gni: Math.round(100 * total / g) }), top: [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => [k, Math.round(100 * v / total)]).filter(([, v]) => v) };
}
const dates = split.map((x) => x.date).sort();
writeFileSync(new URL('../data/leverage.json', import.meta.url), `{\n  "powers": ${JSON.stringify(POWERS)},\n  "votes": { "from": "${dates[0]}", "to": "${dates.at(-1)}", "count": ${split.length}, "of": ${rolls.size}, "median": ${JSON.stringify(median)}, "countries": ${JSON.stringify(votes)} },\n  "debt": { "year": ${YEAR}, "countries": ${JSON.stringify(debt)} }\n}\n`);
console.log(split.length, 'de', rolls.size, 'votaciones;', Object.keys(votes).length, 'países; mediana', median, ';', Object.keys(debt).length, 'con deuda');
console.log('acreedores sin traducir:', [...new Set(Object.values(debt).flatMap((d) => d.top.map(([k]) => k)).filter((k) => !isos.has(k) && !Object.values(NAMES).includes(k) && !Object.values(ALIAS).includes(k)))].join(' | '));
