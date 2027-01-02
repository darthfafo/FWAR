// Quién le entregó armas pesadas a cada parte de los conflictos → data/arms.json
// Fuente: SIPRI Arms Transfers Database. Permite reproducir menos del 10 % de la base y sin fines comerciales:
// se guarda un resumen por receptor (total, período anterior y tres proveedores), no las operaciones.
// Estados Unidos no se incluye como receptor: fabrica casi todo lo que usa.
// El volumen se mide en TIV, una unidad de SIPRI que representa capacidad militar y no dinero.
// Se actualiza en marzo de cada año: cambiar los años. Uso: node scripts/build-arms.mjs
import { writeFileSync } from 'node:fs';
import { json } from '../server/db.mjs';
import { csv } from '../server/ucdp.mjs';

const YEARS = [2021, 2025], BEFORE = [2016, 2020], API = 'https://atbackend.sipri.org/api/p';
// Grupos armados para los que SIPRI registra entregas, con el número que llevan en data/groups.json.
const GROUPS = { 123: 'Houthi rebels (Yemen)*', 9645: 'RSF (Sudan)*', 366: 'Hezbollah (Lebanon)*' };
const NAMES = { COD: 'DR Congo', TUR: 'Turkiye', CZE: 'Czechia', CIV: "Cote d'Ivoire", BIH: 'Bosnia-Herzegovina', VNM: 'Viet Nam', ARE: 'United Arab Emirates', MMR: 'Myanmar', PSE: 'Palestine', NLD: 'Netherlands' };
// Aclaraciones tomadas de los comentarios de SIPRI sobre cada entrega. Revisar al cambiar los años.
const NOTES = { AFG: 'Todo llegó en 2021 y era para el gobierno anterior a los talibanes', SYR: 'Lo de Rusia llegó en 2021, al gobierno de Asad; lo de Turquía, en 2025, al actual', YEM: 'Era para fuerzas separatistas del sur', 9645: 'SIPRI menciona a Chad o Emiratos como posible origen de la defensa antiaérea' };
// Del más específico al más general: gana la primera que coincide.
const KINDS = [
  ['drones', /drone|loitering/], ['antiaerea', /surface-to-air|anti-aircraft|air-defence|anti-ballistic/], ['misiles', /missile(?! boat)|bomb(?!er)|torpedo|guided|anti-submarine rocket/],
  ['radares', /radar|sonar|electro-optical|search system|reconnaissance system/], ['motores', /engine(?!er)|turbofan|turboprop|turbine/],
  ['barcos', /\bship\b|boat|frigate|corvette|^destroyer|^submarine|landing|minehunter|^tug|naval gun/], ['aviones', /aircraft|helicopter/],
  ['artilleria', /gun|mortar|rocket launcher|coastal/], ['blindados', /tank|armoured|vehicle/],
];
const kind = (d) => KINDS.find(([, re]) => re.test(d))?.[0] ?? 'otros';

const ask = async (path, body) => { const r = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(50000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); if (!r.ok) throw new Error(`SIPRI ${path}: ${r.status}`); return r.json(); };
const f = (field, value1 = '', value2 = '', listData = [], condition = '') => ({ field, oldField: '', condition, value1, value2, listData });
const ids = new Map((await ask('countries/getAllCountriesTrimmed')).map((c) => [c.Name, c.EntityId]));
const nameOf = new Map(json('data/countries.json').map((c) => [c.iso3, NAMES[c.iso3] ?? c.en])), isoOf = new Map([...nameOf].map(([k, v]) => [v, k]));

const { conflicts } = json('data/conflicts.json');
const to = new Map([...new Set(conflicts.flatMap((c) => [...c.a, ...c.b, ...c.theatre]).concat('RWA'))].filter((iso) => iso !== 'USA').map((iso) => [nameOf.get(iso), iso]));
for (const [id, name] of Object.entries(GROUPS)) to.set(name, id);
for (const n of to.keys()) if (!ids.has(n)) throw new Error(`SIPRI no tiene «${n}»`);

async function register([from, until]) {
  const { bytes } = await ask('trades/trade-register-csv/?output=csv', { logic: 'AND', filters: [f('Recipient', '', '', [...to.keys()].map((n) => ids.get(n)), 'contains'), f('Delivery year', from, until, [], 'contains'), f('Order year', 0, until, [], 'contains'), f('opendeals')] });
  const l = [...csv(Buffer.from(bytes, 'base64').toString('utf8'))], i = l.findIndex((r) => r[0] === 'Recipient'), col = (n) => { const k = l[i].indexOf(n); if (k < 0) throw new Error(`SIPRI: falta ${n}`); return k; };
  const [R, S, D, V] = ['Recipient', 'Supplier', 'Weapon description', 'SIPRI TIV of delivered weapons'].map(col);
  return l.slice(i + 1).filter((r) => r.length === l[i].length).map((r) => ({ to: to.get(r[R]), from: r[S], kind: kind(r[D]), what: r[D], v: +r[V] || 0 }));
}
const world = async () => { const t = (await ask('trades/import-export-csv-str/', { logic: 'AND', filters: [f('Year range 1', ...YEARS, [], 'contains'), f('DeliveryType', 'delivered'), f('Status', '0')] })).result; return +t.match(/^Total world import,(?:\d+,){5}(\d+)/m)[1]; };
const [now, old, all] = await Promise.all([register(YEARS), register(BEFORE), world()]);

const group = (l, k) => { const m = new Map(); for (const x of l) m.set(x[k], (m.get(x[k]) ?? 0) + x.v); return [...m].sort((a, b) => b[1] - a[1]); };
const sum = (l) => l.reduce((a, x) => a + x.v, 0), out = {};
for (const id of to.values()) {
  const l = now.filter((x) => x.to === id), total = sum(l);
  out[id] = { ...(NOTES[id] && { note: NOTES[id] }), total: Math.round(total), before: Math.round(sum(old.filter((x) => x.to === id))), world: Math.round(1000 * total / all) / 10,
    from: group(l, 'from').filter(([, v]) => v >= 0.5)
      .filter(([, v]) => v / total >= 0.01).slice(0, 3).map(([n, v]) => ({ ...(isoOf.has(n) ? { iso: isoOf.get(n) } : { name: /unknown|multiple/.test(n) ? 'origen desconocido' : n.replace(/\*+$/, '') }), p: Math.round(100 * v / total), k: group(l.filter((x) => x.from === n), 'kind').slice(0, 2).filter(([, w]) => w >= v * 0.15).map(([k]) => k) })) };
}
writeFileSync(new URL('../data/arms.json', import.meta.url), `{\n  "years": ${JSON.stringify(YEARS)}, "before": ${JSON.stringify(BEFORE)},\n  "to": {\n${Object.entries(out).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }\n}\n`);
const K = {}; for (const x of now) (K[x.kind] ??= new Set()).add(x.what);
for (const [k, v] of Object.entries(K)) console.log(k, '←', [...v].join(' | '));
console.log(all, Object.keys(out).length);
