// Señales medibles de influencia de EE. UU., China y Rusia en cada país → data/influence.json
//  - Armas: parte de las importaciones de armamento pesado de 2021 a 2025 (SIPRI, Arms Transfers Database).
//  - Comercio: exportaciones más importaciones de bienes en 2024 (ONU, Comtrade). Rusia no informa,
//    así que su comercio se toma de lo que declaran los demás países.
// Comtrade usa códigos propios para algunos países.
// Se guardan solo las proporciones y totales derivados. Uso: node scripts/build-influence.mjs
import { writeFileSync } from 'node:fs';
import { json } from '../server/db.mjs';
const countries = json('data/countries.json'), POWERS = ['USA', 'CHN', 'RUS'];
const NUM = { 842: 840, 699: 356, 251: 250, 579: 578, 757: 756, 490: 158 };
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\*+$/, '').replace(/[^a-z]/g, '');
const byName = new Map(countries.map((c) => [norm(c.en), c.iso3])), byNum = new Map(countries.map((c) => [+c.num, c.iso3]));
const ALIAS = { turkiye: 'TUR', drcongo: 'COD', congo: 'COG', uae: 'ARE', coted39ivoire: 'CIV', cotedivoire: 'CIV', bosniaherzegovina: 'BIH', czechia: 'CZE', viet39nam: 'VNM', vietnam: 'VNM', capeverde: 'CPV', caboverde: 'CPV', eswatini: 'SWZ', netherlands: 'NLD', gambia: 'GMB', bahamas: 'BHS', timorleste: 'TLS', brunei: 'BRN', myanmar: 'MMR', laos: 'LAO', palestine: 'PSE', macedonia: 'MKD', northmacedonia: 'MKD', kyrgyzstan: 'KGZ', saintvincent: 'VCT' };
const iso = (n) => byName.get(norm(n)) ?? ALIAS[norm(n)];

const SIPRI = 'https://atbackend.sipri.org/api/p', f = (field, value1 = '', value2 = '', listData = [], condition = '') => ({ field, oldField: '', condition, value1, value2, listData });
const ids = new Map((await (await fetch(`${SIPRI}/countries/getAllCountriesTrimmed`)).json()).map((c) => [c.Name, c.EntityId]));
async function arms(supplier) {
  const filters = [f('Year range 1', 2021, 2025, [], 'contains'), f('DeliveryType', 'delivered'), f('Status', '0')];
  if (supplier) filters.push(f('Supplier', '', '', [ids.get(supplier)], 'contains'));
  const r = await fetch(`${SIPRI}/trades/import-export-csv-str/`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ filters, logic: 'AND' }) });
  const text = (await r.json()).result, lines = text.slice(text.indexOf('\nRecipient,') + 1).split('\n').slice(1), out = new Map();
  for (const l of lines) { const c = l.split(','); if (c.length < 7 || /^Total/.test(c[0])) continue; const k = iso(c[0]); if (k) out.set(k, +c[6] || 0); else if (!supplier) console.warn('SIPRI sin país:', c[0], c[6]); }
  return out;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function trade(params, tries = 4) {
  await wait(6000); // el servicio abierto admite pocas consultas por minuto
  const r = await fetch(`https://comtradeapi.un.org/public/v1/preview/C/A/HS?${new URLSearchParams({ period: 2024, cmdCode: 'TOTAL', customsCode: 'C00', motCode: 0, partner2Code: 0, ...params })}`);
  if (r.status === 429 && tries) { await wait((Number(r.headers.get('retry-after')) || 15) * 1000); return trade(params, tries - 1); }
  if (!r.ok) throw new Error(`Comtrade ${r.status}`);
  const d = (await r.json()).data; if (d.length >= 500) throw new Error('Comtrade: respuesta cortada');
  return d;
}
const total = await arms(), part = [await arms('United States'), await arms('China'), await arms('Russia')];
const T = new Map(), add = (k, i, v) => { if (k) { const t = T.get(k) ?? T.set(k, [0, 0, null]).get(k); t[i] = (t[i] ?? 0) + v; } };
for (const [i, code] of [[0, 842], [1, 156]]) for (const flowCode of ['X', 'M']) { for (const x of await trade({ reporterCode: code, flowCode })) add(byNum.get(NUM[x.partnerCode] ?? x.partnerCode), i, x.primaryValue); }
for (const flowCode of ['X', 'M']) { for (const x of await trade({ partnerCode: 643, flowCode })) add(byNum.get(NUM[x.reporterCode] ?? x.reporterCode), 2, x.primaryValue); }

const out = {};
for (const c of countries) {
  const t = total.get(c.iso3), v = {};
  // Con menos de 20 millones de TIV en cinco años, una sola compra pequeña decidiría el resultado.
  if (t >= 20) v.arms = part.map((m) => Math.round(100 * (m.get(c.iso3) ?? 0) / t));
  const tr = T.get(c.iso3); if (tr && !POWERS.includes(c.iso3)) v.trade = tr.map((x) => x === null ? null : Math.round(x / 1e8) / 10);
  if (Object.keys(v).length) out[c.iso3] = v;
}
writeFileSync(new URL('../data/influence.json', import.meta.url), JSON.stringify({ powers: POWERS, arms: '2021-2025', trade: 2024, countries: out }));
console.log(Object.keys(out).length, 'países;', Object.values(out).filter((v) => v.arms).length, 'con armas;', Object.values(out).filter((v) => v.trade).length, 'con comercio');
