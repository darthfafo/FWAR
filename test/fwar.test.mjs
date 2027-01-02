import test from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { latLngToCell } from 'h3-js';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { unzipSingle, parseExport, storeFile, pending, stamp } from '../server/gdelt.mjs';
import { parseFeed, classify, severity } from '../server/news.mjs';
import { auc, fit, predict, makeSeries, label, features, win, trainAndValidate } from '../server/model.mjs';
import { openDb, loadSeed, json } from '../server/db.mjs';
import { csv, parseEvents, storeCandidate, isGroup, setMeta } from '../server/ucdp.mjs';
import { actors } from '../server/actors.mjs';
import { toneSeries, weekChange } from '../server/analysis.mjs';
import { resources, supply, level, HIT } from '../server/resources.mjs';
import { spheres } from '../server/spheres.mjs';
import { sea } from '../server/maritime.mjs';
import { trainGbm, predictGbm, explainGbm } from '../server/gbm.mjs';
import * as F from '../server/forecast.mjs';
import { displaced, indicators, outages, parseCyber, parseFood, parseGps, parseMil, parseNukes, parseOil, parsePeople, parseSanctions, parseVotes, zoneOf, parseImf, parseFao, mergePrices, parseHazards, deathsIn, parseOutbreaks, parseCoups, violentPlaces } from '../server/indicators.mjs';
import { analyse, parseFires } from '../server/fires.mjs';
import { FONTS } from '../server/api.mjs';
import { buildScenarios, cases, odds, outcome } from '../server/scenarios.mjs';

function zip(text) {
  const data = deflateRawSync(Buffer.from(text)), name = Buffer.from('a.csv');
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(data.length, 20); cd.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([lh, name, data, cd, name, end]);
}
const row = (o) => { const f = Array(61).fill(''); Object.entries({ 0: '1', 26: '190', 28: '19', 29: '4', 30: '-10', 31: '3', 51: '4', 52: 'Kyiv, Ukraine', 53: 'UP', 56: '50.4', 57: '30.5', 60: 'https://x.test/a', ...o }).forEach(([k, v]) => { f[k] = v; }); return f.join('\t'); };

test('descomprime un zip de GDELT', () => assert.equal(unzipSingle(zip('hola\tmundo')).toString(), 'hola\tmundo'));

test('cuenta como violencia armada solo con actor armado o de otro país', () => {
  const [a, b, c] = parseExport([row({ 12: 'MIL' }), row({ 60: 'https://x.test/b' }), row({ 7: 'RUS', 17: 'UKR', 60: 'https://x.test/c' })].join('\n'));
  assert.deepEqual([a.armed, b.armed, c.armed], [true, false, true]);
  assert.equal(a.iso, 'UKR');
});
test('descarta filas repetidas de la misma nota', () => assert.equal(parseExport([row({}), row({ 0: '2' })].join('\n')).length, 1));

test('guarda eventos y no vuelve a pedir archivos ya procesados', () => {
  const db = openDb(':memory:'), now = new Date(), first = pending(db, now, 3)[0];
  storeFile(db, first.ts, parseExport(row({ 7: 'RUS', 17: 'UKR' })), { sampled: true });
  assert.equal(db.prepare('SELECT armed FROM dyad_day WHERE a=? AND b=?').get('RUS', 'UKR').armed, 1);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM events').get().c, 1);
  assert.ok(!pending(db, now, 3).some((p) => p.ts === first.ts));
  assert.match(stamp(now), /^\d{14}$/);
});

test('lee RSS con CDATA, entidades y enlaces no válidos', () => {
  const x = parseFeed('<rss><item><title><![CDATA[A &amp; B <b>x</b>]]></title><link>https://a.test/1</link><pubDate>Fri, 01 Jan 2027 12:00:00 GMT</pubDate></item><item><title>mal</title><link>javascript:alert(1)</link><pubDate>Fri, 01 Jan 2027 12:00:00 GMT</pubDate></item></rss>');
  assert.equal(x.length, 1); assert.equal(x[0].title, 'A & B x');
});
test('asigna titulares a conflictos', () => {
  const has = (t, id) => assert.ok(classify(t).includes(id), `${t} → ${classify(t)}`);
  has('La localidad etíope de Metema queda desierta', 'etiopia'); has('Israeli strikes kill 18 in Gaza', 'gaza');
  has('Putin says missile crossed into Finland', 'otan'); has('Cuba denuncia el ataque', 'cuba');
  assert.ok(!classify('South Sudan delays elections').includes('sudan'));
  assert.ok(!classify('La inflación baja en Perú').length);
});
test('los desastres naturales no cuentan como conflicto', () => { assert.equal(severity('Avalanche kills 70 in Kashmir'), 0); assert.equal(severity('Airstrike kills 7'), 3); });

test('AUC y regresión logística', () => {
  assert.equal(auc([1, 2, 3, 4], [0, 0, 1, 1]), 1); assert.equal(auc([1, 1, 1, 1], [0, 1, 0, 1]), 0.5);
  const X = Array.from({ length: 400 }, (_, i) => ({ a: (i % 20) - 10 })), m = fit(X, X.map((r, i) => (r.a + (i % 7) - 3 > 0 ? 1 : 0)));
  assert.ok(predict(m, { a: 8 }).p > 0.9 && predict(m, { a: -8 }).p < 0.1);
});

const days = Array.from({ length: 150 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10).replace(/-/g, ''));
const flat = (k, f) => makeSeries(k, days, days.map((day, i) => ({ day, n: 50, armed: f(i), verbal: 5, gold: 10 })));
test('las variables no usan información futura', () => {
  const a = flat('a', () => 2), b = flat('b', (i) => (i > 80 ? 40 : 2));
  assert.deepEqual(features(a, 80), features(b, 80));
  assert.equal(label(a, 80, 0.08), 0); assert.equal(label(b, 80, 0.08), 1); assert.equal(win(a, 'n', 80, 7), 350);
});
test('no publica probabilidades cuando no hay señal', () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const r = trainAndValidate(Array.from({ length: 30 }, (_, k) => flat(`r${k}`, () => Math.round(rnd() * 8))), null, 0.085);
  assert.ok(r.score.auc < 0.65, `AUC ${r.score.auc}`);
});

/* ---------- Base histórica y pronóstico de víctimas ---------- */
const UCDP_HEAD = 'id,year,adm_1,country_id,date_start,date_end,deaths_civilians,best,source_headline';
const SIDES = ',side_a,side_a_new_id,side_b,side_b_new_id';
// Cada fila lleva los dos bandos al final; si no se indican, son dos gobiernos.
const ucdp = (...rows) => [UCDP_HEAD + SIDES, ...rows.map((r) => (r.includes('|') ? r.replace('|', ',') : `${r},Government of A,1,Government of B,2`))].join('\r\n');

test('lee CSV con comas, comillas y saltos de línea dentro de un campo', () =>
  assert.deepEqual([...csv('a,b\n"x, ""y""\nz",2\n')], [['a', 'b'], ['x, "y"\nz', '2']]));

test('asigna las muertes al país y al mes en que terminó el hecho', () => {
  const [a, b] = [...parseEvents(ucdp('1,2026,Gaza Strip,666,2026-01-30 00:00:00.000,2026-02-02 00:00:00.000,3,5,"Uno, dos"', '2,2026,,369,2026-03-01,2026-03-01,0,7,x'))];
  assert.deepEqual([a.iso, a.month, a.deaths, a.civilians], ['PSE', '202602', 5, 3]);
  assert.deepEqual([b.iso, b.month], ['UKR', '202603']);
  assert.throws(() => [...parseEvents('id,otra\n1,2')], /falta la columna/);
});

test('un archivo mensual nuevo corrige al anterior sin duplicar', () => {
  const db = openDb(':memory:'), sum = (m) => db.prepare('SELECT SUM(deaths) d FROM deaths_month WHERE month=?').get(m).d;
  storeCandidate(db, ucdp('1,2026,,369,2026-01-05,2026-01-05,0,10,x'), '202601');
  storeCandidate(db, ucdp('1,2026,,369,2026-01-05,2026-01-05,0,4,x', '2,2026,,369,2026-02-01,2026-02-01,0,6,x', '3,2026,,369,2026-03-01,2026-03-01,0,9,x'), '202602');
  assert.equal(sum('202601'), 4); assert.equal(sum('202602'), 6);
  assert.equal(sum('202603'), null); // mes todavía incompleto
});

test('la base distribuida carga, está completa y no se carga dos veces', () => {
  const db = openDb(':memory:'); assert.equal(loadSeed(db), true); assert.equal(loadSeed(db), false);
  const year = (y) => db.prepare('SELECT SUM(deaths) d FROM deaths_month WHERE substr(month,1,4)=?').get(y).d;
  assert.ok(year('1994') > 500000, 'genocidio de Ruanda'); assert.ok(year('2022') > 250000);
  assert.ok(db.prepare('SELECT COUNT(*) c FROM files').get().c > 4000);
  // Lo descargado y lo sumado deben terminar el mismo día, o faltarían hechos en el mapa.
  const last = db.prepare('SELECT MAX(substr(ts,1,8)) d FROM files').get().d;
  assert.equal(db.prepare('SELECT MAX(day) d FROM country_day').get().d, last);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM files WHERE substr(ts,1,8)=?').get(last).c, 24);
});

test('el pronóstico de víctimas no usa datos posteriores al mes de origen', () => {
  const db = openDb(':memory:'), q = db.prepare('INSERT INTO deaths_month VALUES (?,?,1,?,0)');
  for (let t = F.toIdx('201001'); t <= F.toIdx('201212'); t++) q.run(F.toMonth(t), 'UKR', 10);
  const T = F.toIdx('201201'), before = F.row(F.loadPanel(db), 'UKR', T);
  db.exec("UPDATE deaths_month SET deaths = 5000 WHERE month > '201111'");
  const P = F.loadPanel(db); assert.deepEqual(F.row(P, 'UKR', T), before);
  assert.equal(F.target(P, 'UKR', T), 15000); assert.equal(F.target(P, 'UKR', F.toIdx('201211')), null);
});

test('los árboles aprenden una interacción que una regla lineal no ve', () => {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const X = Array.from({ length: 3000 }, () => ({ a: rnd(), b: rnd() })), y = X.map((r) => (r.a > 0.5 !== r.b > 0.5 ? 1 : 0));
  const m = trainGbm(X, y, { trees: 80 }); assert.ok(predictGbm(m, { a: 0.9, b: 0.1 }) > 0.85 && predictGbm(m, { a: 0.9, b: 0.9 }) < 0.15);
  const ex = explainGbm(m, { a: 0.9, b: 0.1 }), raw = m.base + Object.values(ex).reduce((p, v) => p + v, 0);
  assert.ok(Number.isFinite(raw));
});

/* ---------- Grupos armados, esferas de influencia y mar ---------- */
test('cuenta a los grupos armados y separa las acciones conjuntas', () => {
  const db = openDb(':memory:');
  storeCandidate(db, ucdp(
    '1,2026,,432,2026-01-05,2026-01-05,0,10,x|Government of Mali,72,JNIM,6716',
    '2,2026,,432,2026-01-06,2026-01-06,0,4,x|FLA,8822,Civilians,9999',
    '3,2026,,432,2026-01-07,2026-01-07,0,30,x|Government of Mali,72,"JNIM, FLA",9001',
    '4,2026,,432,2026-02-07,2026-02-07,0,500,x|Government of Mali,72,JNIM,6716'), '202601');
  setMeta(db, 'ucdp_through', '202601');
  const A = actors(db), n = (id) => A.list.find((g) => g.id === id)?.last12;
  assert.equal(n(6716), 40); assert.equal(n(8822), 34); // el mes incompleto no cuenta
  assert.equal(A.list.some((g) => g.id === 9001 || g.id === 72 || g.id === 9999), false);
});

test('los hutíes son un grupo armado; los gobiernos y los civiles, no', () => {
  assert.equal(isGroup(123, 'Government of Yemen (North Yemen)'), true);
  assert.equal(isGroup(72, 'Government of Mali'), false); assert.equal(isGroup(1, 'Civilians'), false); assert.equal(isGroup(366, 'Hezbollah'), true);
});

test('las esferas dan un líder solo cuando una potencia suma más señales', () => {
  const S = spheres(), of = (i) => S.countries.find((c) => c.iso === i);
  for (const c of S.countries) { const m = Math.max(...c.pts), t = c.pts.filter((p) => p === m).length; assert.equal(c.lead, t > 1 ? null : S.powers[c.pts.indexOf(m)], c.iso); }
  assert.equal(of('JPN').lead, 'USA'); assert.equal(of('BLR').lead, 'RUS'); assert.equal(of('KHM').lead, 'CHN');
  assert.equal(S.countries.some((c) => S.powers.includes(c.iso)), false);
});

test('las fichas son completas y todas sus referencias existen', () => {
  const con = json('data/conflicts.json').conflicts, ctx = json('data/context.json').conflicts, { groups } = json('data/groups.json'), A = json('data/alliances.json');
  const iso = new Set(json('data/countries.json').map((c) => c.iso3)), ids = new Set(con.map((c) => c.id)), gid = new Set(groups.map((g) => g.id)), sea = json('data/maritime.json'), pts = new Set(sea.points.map((p) => p.id));
  assert.deepEqual(Object.keys(ctx).sort(), [...ids].sort());
  assert.deepEqual(Object.values(ctx).flatMap((x) => (x.top ? [x.top.n] : [])).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const [k, x] of Object.entries(ctx)) {
    assert.ok(x.context && x.a.length && x.b.length && x.resources.length, k);
    for (const f of [...x.a, ...x.b, ...x.others]) { assert.ok(!f.iso || iso.has(f.iso), `${k}: ${f.iso}`); assert.ok(!f.g || gid.has(f.g), `${k}: ${f.g}`); }
    for (const s of x.straits ?? []) assert.ok(pts.has(s), `${k}: paso ${s}`);
  }
  for (const g of groups) { for (const c of g.conflicts) assert.ok(ids.has(c), `${g.name}: ${c}`); for (const b of g.backers) assert.ok(iso.has(b.iso), g.name); }
  for (const l of [A.pacts, A.partners, A.rivals]) for (const { pair } of l) for (const i of pair) assert.ok(iso.has(i), i);
  // Un mismo par no puede figurar como aliado y como rival.
  const key = (p) => [...p.pair].sort().join(); const riv = new Set(A.rivals.map(key));
  for (const p of [...A.pacts, ...A.partners]) assert.ok(!riv.has(key(p)), key(p));
  for (const i of sea.incidents) { assert.match(i.src, /^https:/); assert.ok(Math.abs(i.at[0]) <= 180 && Math.abs(i.at[1]) <= 90); }
});

test('el tráfico de un paso se compara con su promedio de 2023', () => {
  const db = openDb(':memory:'), m = db.prepare('INSERT INTO sea_month VALUES (6,?,30,?,?)'), d = db.prepare('INSERT INTO sea_day VALUES (6,?,?,?)');
  for (let i = 1; i <= 12; i++) m.run(`2023${String(i).padStart(2, '0')}`, 100, 50);
  for (let i = 1; i <= 28; i++) d.run(`202612${String(i).padStart(2, '0')}`, 25, 10);
  const p = sea(db).points.find((x) => x.id === 6);
  assert.equal(p.base, 100); assert.equal(p.now, 25); assert.ok(Math.abs(p.change + 0.75) < 1e-9);
});

test('el trato usa los datos completos donde existen y sigue después de la muestra', () => {
  const db = openDb(':memory:'), m = db.prepare("INSERT INTO dyad_month VALUES (?,'JPN','PRK',20,0,0,?)"), d = db.prepare("INSERT INTO dyad_day VALUES (?,'JPN','PRK',2,0,0,?)");
  for (const k of ['202609', '202610', '202611', '202612']) m.run(k, 100); // muestra: trato 5
  for (const k of ['202612', '202701']) for (let i = 1; i <= 28; i++) d.run(`${k}${String(i).padStart(2, '0')}`, -6); // completos: trato -3
  d.run('20270201', 20); // mes recién empezado: no cuenta
  const t = toneSeries(db, [['PRK', 'JPN']]);
  assert.deepEqual(t.map((x) => x.m), ['202611', '202612', '202701']);
  assert.equal(t[0].v, 5); assert.equal(t[1].n, 20 + 20 + 56); assert.equal(t[2].n, 20 + 56 + 56);
});

/* ---------- Recursos estratégicos ---------- */
test('los recursos tienen referencias, lugares y porcentajes válidos', () => {
  const { types, sites } = json('data/resources.json'), iso = new Set(json('data/countries.json').map((c) => c.iso3)), ids = new Set(json('data/conflicts.json').conflicts.map((c) => c.id)), sea = new Set(json('data/maritime.json').points.map((p) => p.id));
  assert.equal(new Set(sites.map((s) => s.id)).size, sites.length);
  for (const [k, t] of Object.entries(types)) {
    const v = Object.values(t.share ?? {}); assert.ok(v.every((x) => x > 0) && v.reduce((a, x) => a + x, 0) <= 100.5, k);
    for (const i of [...Object.keys(t.share ?? {}), ...Object.values(t.exits ?? {}).flat()]) assert.ok(iso.has(i), `${k}: ${i}`);
    for (const s of Object.keys(t.exits ?? {})) assert.ok(sea.has(+s), `${k}: paso ${s}`);
    if (t.share) assert.match(t.src, /^https:/, k);
  }
  for (const s of sites) {
    for (const k of [s.type, ...(s.also ?? [])]) assert.ok(types[k], `${s.id}: ${k}`);
    assert.ok(iso.has(s.iso) && s.note, s.id); assert.match(s.src, /^https:/, s.id); assert.ok(s.conflicts.length && s.conflicts.every((c) => ids.has(c)), s.id);
    assert.ok(['activo', 'proyecto', ...HIT].includes(s.status), s.id); assert.ok(Math.abs(s.at[0]) <= 180 && Math.abs(s.at[1]) <= 90, s.id);
  }
});

test('cada país cuenta una sola vez, en su situación más seria', () => {
  const conflicts = [{ id: 'g', type: 'guerra', theatre: ['IRN'] }, { id: 't', type: 'tension', theatre: ['CHN', 'NGA', 'IRN'] }], deaths = new Map([['NGA', { last12: 1000, mid: 5 }], ['USA', { last12: 999 }]]), exits = { 6: ['QAT', 'IRN'] };
  const at = (iso, change = -0.9) => level(iso, { exits, conflicts, deaths, straits: new Map([[6, { change }]]) });
  assert.equal(at('IRN'), 'grave'); assert.equal(at('NGA'), 'grave'); assert.equal(at('CHN'), 'menor'); assert.equal(at('USA'), null);
  assert.equal(at('QAT'), 'paso'); assert.equal(at('QAT', -0.1), null); // si el paso se normaliza, deja de contar
  const R = resources({ conflicts, deaths, straits: new Map([[6, { change: -0.9 }]]) }), oil = R.types.find((t) => t.id === 'petroleo'), { share, exits: out } = json('data/resources.json').types.petroleo;
  assert.equal(oil.exposed.grave, Math.round((share.IRN + share.NGA) * 10) / 10); assert.equal(oil.exposed.paso, Math.round(out[6].reduce((a, i) => a + (share[i] ?? 0), 0) * 10) / 10);
  for (const t of R.types) if (t.exposed) assert.ok(t.exposed.grave + t.exposed.paso + t.exposed.menor <= 100.5, t.id);
});

test('cada recurso explica por qué es estratégico, con fuentes', () => {
  const { types } = json('data/resources.json'), { types: guide } = json('data/guide.json');
  assert.deepEqual(Object.keys(guide).sort(), Object.keys(types).sort());
  for (const [k, g] of Object.entries(guide)) { assert.ok(g.why && g.facts.length >= 2, k); for (const f of g.facts) { assert.ok(f.t && f.d, k); assert.match(f.src, /^https:/, k); } }
});

test('la producción en riesgo pesa a cada país por su probabilidad', () => {
  const deaths = new Map([['COD', { last3: 900, p250: 0.9 }], ['IDN', { last3: 20, p250: 0.1 }]]);
  assert.deepEqual(supply({ COD: 70, IDN: 20, USA: 10 }, deaths), { now: 70, next: 65 });
  assert.deepEqual(json('data/validation.json').supply.map((v) => [v.from, v.to]), [[2011, 2018], [2019, 2026]]);
});

test('trenes, ductos y cables tienen referencias y trazados válidos', () => {
  const { kinds, lines } = json('data/infra.json'), ids = new Set(json('data/conflicts.json').conflicts.map((c) => c.id)), { types } = json('data/resources.json');
  assert.equal(new Set(lines.map((r) => r.id)).size, lines.length);
  assert.deepEqual([...new Set(lines.map((r) => r.kind))].sort(), Object.keys(kinds).sort());
  for (const k of Object.values(kinds)) { assert.ok(k.title && k.head && k.text); for (const x of k.scale) assert.match(x.src, /^https:/); }
  for (const r of lines) {
    assert.ok(r.name && r.short && r.volume && r.why && r.note && r.src.length, r.id); assert.ok(['activo', 'riesgo', 'parado', 'incompleto'].includes(r.status), r.id);
    for (const u of r.src) assert.match(u, /^https:/); for (const c of r.conflicts) assert.ok(ids.has(c), `${r.id}: ${c}`); for (const t of r.resources) assert.ok(types[t], `${r.id}: ${t}`);
    for (const l of r.lines) {
      assert.ok(l.length > 1 && l.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90), r.id);
      // Un salto enorme entre dos puntos delata coordenadas cruzadas o un paso mal hecho por el meridiano 180.
      for (let i = 1; i < l.length; i++) assert.ok(Math.abs(l[i][0] - l[i - 1][0]) <= 45, `${r.id}: ${l[i]}`);
    }
  }
});

test('los cortes de internet se distinguen del ruido, de los escalones y de los datos que faltan', () => {
  const S = (values) => ({ from: 0, step: 3600, values }), flat = (n, v = 1000) => Array(n).fill(v);
  assert.deepEqual(outages(S([...flat(100), 940, 950, ...flat(20)])).list, []);
  assert.deepEqual(outages(S([...flat(100), 800, 800, ...flat(20)])).list, []); // dos horas no alcanzan
  assert.deepEqual(outages(S([...flat(100), ...flat(4, 700), ...flat(20)])).list, [{ from: 100 * 36e5, hours: 4, drop: 0.3, open: false }]);
  assert.equal(outages(S([...flat(100), 200, ...flat(20)])).list.length, 1); // una caída a menos de la mitad cuenta desde la primera hora
  assert.equal(outages(S([...flat(100), ...flat(5, 100), null, null])).list[0].open, true); // los huecos del final no cierran el corte
  assert.deepEqual(outages(S([...flat(100), ...flat(300, 640)])).list, []); // escalón parcial de dos semanas: cambio de medición
  assert.equal(outages(S([...flat(100), ...flat(300, 40)])).list[0].hours, 300); // apagón de dos semanas
  assert.equal(outages(S(flat(50, 20))).base, null); // muy pocas redes
  const s = S([...flat(100), 100]); assert.deepEqual(outages(s, 0.15, 100 * 36e5 + 18e5).list, []); // media hora todavía no
});

test('desplazados: se elige un conteo interno coherente y no se repite el año en curso', () => {
  const num = (o) => ({ refugees: '-', asylum_seekers: 0, oip: 0, idps: 0, ...o });
  const rows = parsePeople([num({ coo_iso: 'SDN', year: 2026, refugees: '10', asylum_seekers: 5, oip: 1, idps: 90 }), num({ coo_iso: 'XXA', year: 2026, refugees: 9 })], [{ coo_iso: 'SDN', year: 2025, total: 95 }]);
  assert.deepEqual(rows, [['out', 'SDN', '2026', 16], ['idp', 'SDN', '2026', 90], ['idmc', 'SDN', '2025', 95]]);
  const A = displaced({ out: { 2025: 10, 2026: 20 }, idp: { 2025: 95, 2026: 90 }, idmc: { 2025: 100, 2026: 100 } });
  assert.deepEqual([A.src, A.in, A.total, A.prev], ['ACNUR', 90, 110, 105]);
  const B = displaced({ out: { 2025: 10, 2026: 20 }, idp: { 2025: 50, 2026: 60 }, idmc: { 2025: 100, 2026: 100 } });
  assert.deepEqual([B.src, B.inYear, B.in, B.total, B.prev], ['IDMC', 2025, 100, 120, 110]);
  const C = displaced({ out: { 2026: 7 }, idp: {}, idmc: {} }); assert.deepEqual([C.in, C.src, C.total], [null, null, 7]);
});

test('petróleo y gasto militar: se descartan huecos, regiones y años que la licencia no permite', () => {
  assert.deepEqual(parseOil('Date,Price\r\n2018-12-31,50\r\n2026-12-24,90.11\r\n2026-12-25,\r\n'), [['oil', '', '2026-12-24', 90.11]]);
  const r = (countryiso3code, date, value) => ({ countryiso3code, date, value }), M = parseMil([r('USA', '2025', 9), r('USA', '2022', 7), r('USA', '2020', 8), r('WLD', '2025', 99), r('IRN', '2025', null)], [r('USA', '2025', 3.1)]);
  assert.deepEqual(M, [['mil', 'USA', '2025', 9], ['mil', 'USA', '2020', 8], ['milgdp', 'USA', '2025', 3.1]]);
  const e = indicators(openDb(':memory:')); assert.deepEqual([e.oil, e.people, e.mil, e.net, e.food, e.gps, e.nuke, e.sanc, e.vote, e.cyber], [[], null, null, null, null, null, null, null, null, null]); // sin datos, la página lo dice
});

test('cada versión tiene su entrada en la bitácora', () => {
  const { entries, next } = json('data/log.json'), ids = json('data/conflicts.json').conflicts.map((c) => c.id), types = Object.keys(json('data/resources.json').types), kinds = Object.keys(json('data/infra.json').kinds);
  assert.equal(entries[0].v, json('package.json').version, 'Falta sumar esta versión a data/log.json');
  const n = (v) => v.split('.').reduce((a, x) => a * 1000 + +x, 0), routes = new Set(['conflictos', 'predictor', 'alianzas', 'mar', 'informes', 'noticias', 'bitacora', ...ids.map((x) => `informes/${x}`), ...['todos', 'recursos', 'actores', 'indicadores', ...ids].map((x) => `conflictos/${x}`), ...types.map((x) => `conflictos/recursos/${x}`), ...['inflacion', 'desastres', 'golpes', 'focos', 'internet', 'petroleo', 'militar', 'hambre', 'gps', 'nuclear', 'sanciones', 'elecciones', 'ciberataques'].map((x) => `conflictos/indicadores/${x}`), ...kinds.map((x) => `mar/${x}`)]);
  entries.forEach((e, i) => {
    assert.ok(e.title && /^\d{4}-\d\d-\d\d$/.test(e.date) && Array.isArray(e.strategic) && e.technical.length, e.v); if (i) assert.ok(n(e.v) < n(entries[i - 1].v) && e.date <= entries[i - 1].date, e.v);
    for (const x of [...e.strategic, ...e.technical, ...(e.tried ?? [])]) { assert.ok(x.t && x.d, e.v); if (x.go) assert.ok(routes.has(x.go), `${e.v}: ${x.go}`); }
  });
  for (const x of next) assert.ok(x.t && x.d);
});

test('hambre: se usa el período que cubre más población, no el total que declara el archivo', () => {
  const P = ['current', 'first projection', 'second projection'], head = ['Country', 'Total country population', ...P.flatMap((k) => [`${k[0].toUpperCase()}${k.slice(1)} from`, `${k[0].toUpperCase()}${k.slice(1)} to`, `Phase 3+ number ${k}`, ...[1, 2, 3, 4, 5].map((i) => `Phase ${i} number ${k}`)])];
  const csv = (...rows) => [head, ...rows].map((r) => r.join()).join('\n'), now = Date.parse('2027-01-02');
  const none = ['', '', '', '', '', '', '', ''];
  const sdn = ['SDN', 100, '2026-02-01', '2026-05-31', 41, 30, 29, 30, 10, 1, '2026-06-01', '2026-09-30', 12, 1, 4, 7, 4, 1, ...none]; // la proyección cubre 17 de 100
  const afg = ['AFG', 100, '2026-09-01', '2026-10-31', 32, 29, 39, 25, 7, 0, '2026-11-01', '2027-04-30', 38, 28, 34, 28, 10, 0, '2027-05-01', '2027-09-30', 30, 30, 40, 24, 6, 0];
  const eth = ['ETH', 100, '2021-05-01', '2021-06-30', 30, 40, 30, 20, 9, 1, ...none, ...none];
  const l = parseFood(csv(sdn, afg, eth), now);
  assert.deepEqual(l.map((x) => [x.iso, x.n, x.share, x.part, x.from, x.worst]), [['SDN', 41, 0.41, 1, '2026-02-01', 1], ['AFG', 38, 0.38, 1, '2026-11-01', 0]]); // ni períodos futuros ni de hace años
});

test('GPS: las celdas se juntan y se asignan a un país o a un mar', () => {
  const m = parseGps('hex,count_good_aircraft,count_bad_aircraft\n8400ce3ffffffff,1,1\n8400ce1ffffffff,2,3\nbasura,9,9\n');
  assert.equal(m.size, 1); assert.deepEqual([...m.values()], [[3, 4]]);
  const at = (lat, lng) => zoneOf(latLngToCell(lat, lng, 3));
  assert.equal(at(49.4, 31), 'UKR'); assert.equal(at(-34.6, -60), 'ARG'); assert.equal(at(43.3, 34.5), 'mar:negro'); assert.equal(at(66, -175), 'RUS'); assert.equal(at(-40, -30), '');
  assert.deepEqual(parseNukes('entity,code,year,number_of_warheads\nWorld,OWID_WRL,2026,12187\nChina,CHN,2026,620\n'), [['nuke', 'CHN', '2026', 620]]);
});

test('sanciones: las de la ocupación de Ucrania son contra Rusia y las de ex funcionarios no cuentan', () => {
  const r = (code, by, specification, kinds, has_lists = true) => ({ specification, has_lists, country: { data: code && { code } }, adopted_by: { data: { title: by } }, measures: { data: kinds.map((title) => ({ suspend: false, type: { data: { title } } })) } });
  const l = parseSanctions([
    r('UA', 'EU', 'Restrictive measures in response to the illegal annexation of Crimea', ['Investments'], false), r('UA', 'EU', 'Misappropriation of state funds of Ukraine', ['Asset freeze and prohibition to make funds available']),
    r('SD', 'UN and EU', 'Situation in Sudan', ['Arms export', 'Restrictions on admission']), r('BA', 'EU', 'Situation in Bosnia', ['Restrictions on admission'], false), r(null, 'EU', 'Terrorism', ['Asset freeze'])],
  '1,"A","-0- ","RUSSIA-EO14024] [IRAN"\n2,"B","-0- ","SOUTH SUDAN"\n3,"C","-0- ","SUDAN-EO14098"\n4,"D","-0- ","SDGT"\n');
  const m = Object.fromEntries(l.map((x) => [x.iso, [x.un, x.eu, x.us, x.m.join()]]));
  assert.deepEqual(m, { SDN: [true, true, 1, 'armas,viajes'], RUS: [false, true, 1, 'economia'], IRN: [false, false, 1, 'economia'], SSD: [false, false, 1, ''] });
});

test('elecciones: fechas, países con varias votaciones y sin contar las indirectas', () => {
  const text = `==January==
* 16 January: [[Elections in Nigeria|Nigeria]], [[2027 Nigerian presidential election|President]], [[2027 Nigerian general election|Senate and House of Representatives]]<ref>{{Cite web|title=[[Kenya]]}}</ref>
==February==
* 28 February: 
** [[Elections in El Salvador|El Salvador]], [[2027 Salvadoran presidential election|President]]
** [[Elections in Switzerland|Switzerland]], Referendums
==June==
* 19 June-2 July: [[Elections in Papua New Guinea|Papua New Guinea]], [[Next Papua New Guinean general election|Parliament]]
==December==
* December: [[Elections in Tunisia|Tunisia]], [[2027 Tunisian parliamentary election|Parliament]]
==Unknown date==
* [[Elections in Libya|Libya]], [[Next Libyan presidential election|President]]
== Indirect elections ==
* 30 January: [[Elections in Germany|Germany]], [[2027 German presidential election|President]]`;
  assert.deepEqual(parseVotes(text, 2027).map((x) => [x.t, x.iso, x.what]), [['2027-01-16', 'NGA', 'PL'], ['2027-02-28', 'SLV', 'P'], ['2027-02-28', 'CHE', 'R'], ['2027-06-19', 'PNG', 'L'], ['2027-12', 'TUN', 'L'], ['2027', 'LBY', 'P']]);
});

test('ciberataques: solo se atribuyen a un Estado los que la fuente vincula con uno', () => {
  const r = (start_date, initiator_country, receiver_country, initiator_category, initiator_category_subcode = null) => ({ start_date, initiator_country, receiver_country, initiator_category, initiator_category_subcode, receiver_category_subcode: 'Energy; Water', incident_type: 'Data theft; Disruption' });
  const x = parseCyber([r('2026-12-01', 'Iran, Islamic Republic of', 'Israel; United States', 'Non-state actor, state-affiliation suggested'), r('2026-11-01', 'Russia', 'France', 'Non-state-group', 'Hacktivist(s)'), r('2026-10-01', 'China', 'Korea, Republic of', 'State'), r('2026-09-01', 'Not available', 'France', 'Not available'), r('2024-01-01', 'China', 'France', 'State')], Date.parse('2027-01-01'));
  assert.deepEqual([x.n, x.known, x.list.map((e) => `${e.from}>${e.to}`)], [4, 3, ['IRN>ISR,USA', 'CHN>KOR']]);
  assert.deepEqual(x.list[0].s, ['energia', 'agua']); assert.deepEqual(x.origin.map((o) => o.iso), ['IRN', 'CHN']);
  assert.deepEqual(x.to[0], { iso: 'FRA', n: 2, state: 0 });
});

test('cada insignia tiene imagen, licencia libre y un grupo que la usa', () => {
  const E = json('data/emblems.json'), ids = new Set(json('data/groups.json').groups.map((g) => String(g.id)));
  for (const [id, e] of Object.entries(E)) { assert.ok(id === 'taliban' || ids.has(id), id); assert.ok(existsSync(new URL(`../public/emblems/${id}.webp`, import.meta.url)), id); assert.match(e.license, /^(Dominio público|CC0|CC BY)/); assert.ok(e.what && e.file); }
  assert.equal(readdirSync(new URL('../public/emblems/', import.meta.url)).length, Object.keys(E).length);
});

test('treguas: cada acuerdo es de una ficha que existe, está fechado dentro del período y va del más nuevo al más viejo', () => {
  const P = json('data/peace.json'), ids = new Set(json('data/conflicts.json').conflicts.map((c) => c.id));
  for (const [id, c] of Object.entries(P.conflicts)) {
    assert.ok(ids.has(id), id); assert.ok(c.n >= c.list.length && c.n >= c.truces && c.list.length, id);
    for (const x of c.list) { assert.ok(x.t >= P.from && x.t <= P.through && x.id > 0 && x.title, `${id} ${x.id}`); assert.ok(['Cea', 'Pre', 'SubPar', 'SubComp', 'Imp', 'Ren', 'Oth'].includes(x.k), x.k); }
    assert.deepEqual(c.list.map((x) => x.t), c.list.map((x) => x.t).sort().reverse(), id);
  }
});

test('armas: todas las partes tienen su resumen y los porcentajes cierran', () => {
  const { to } = json('data/arms.json'), iso = new Set(json('data/countries.json').map((c) => c.iso3)), kinds = ['aviones', 'drones', 'misiles', 'antiaerea', 'radares', 'motores', 'barcos', 'artilleria', 'blindados', 'otros'];
  for (const c of json('data/conflicts.json').conflicts) for (const i of [...c.a, ...c.b, ...c.theatre]) assert.ok(i === 'USA' || to[i], `${c.id} ${i}`);
  for (const [k, x] of Object.entries(to)) {
    assert.ok(x.total >= 0 && x.before >= 0 && x.from.length <= 3, k); assert.ok(x.from.reduce((a, f) => a + f.p, 0) <= 101, k);
    for (const f of x.from) { assert.ok(f.iso ? iso.has(f.iso) && f.iso !== k : f.name, k); assert.ok(f.k.length && f.k.every((y) => kinds.includes(y)), k); }
  }
});

test('votos y deuda: porcentajes válidos y señales según la regla', () => {
  const { votes, debt } = json('data/leverage.json'), iso = new Set(json('data/countries.json').map((c) => c.iso3)), S = spheres(), ok = (x) => Number.isInteger(x) && x >= 0 && x <= 100;
  assert.ok(votes.count > 100 && Object.keys(votes.countries).length > 170 && Object.keys(debt.countries).length > 100);
  for (const [k, v] of Object.entries(votes.countries)) { assert.ok(iso.has(k) && v.length === 3, k); v.forEach((x, i) => assert.ok(x === null ? k === S.powers[i] : ok(x), k)); }
  for (const [k, d] of Object.entries(debt.countries)) { assert.ok(iso.has(k) && d.p.every(ok) && d.top.length && d.top.reduce((a, [, p]) => a + p, 0) <= 101, k); for (const [n] of d.top) assert.ok(!/^[A-Z]{3}$/.test(n) || iso.has(n), n); }
  for (const c of S.countries) {
    const sign = (t) => S.powers.filter((p) => c.signs[p]?.some(([k]) => k === t)), v = votes.countries[c.iso], d = debt.countries[c.iso];
    assert.equal(sign('votos').length, v && Math.max(...v.map((x, i) => x - votes.median[i])) >= 10 ? 1 : 0, c.iso);
    assert.equal(sign('deuda').length, d && Math.max(...d.p) >= 25 ? 1 : 0, c.iso);
  }
  assert.equal(votes.countries.MMR, undefined);
});

test('bases: lugares, países y conflictos válidos, y los puertos aparte', () => {
  const { bases, string, asOf } = json('data/bases.json'), iso = new Set(json('data/countries.json').map((c) => c.iso3)), ids = new Set(json('data/conflicts.json').conflicts.map((c) => c.id)), { troops } = json('data/spheres.json');
  assert.match(asOf, /^\d{4}-\d\d-\d\d$/); assert.equal(new Set(bases.map((b) => b.id)).size, bases.length);
  for (const b of bases) {
    assert.ok(Math.abs(b.at[0]) <= 180 && Math.abs(b.at[1]) <= 90 && b.name && b.note, b.id); assert.match(b.src, /^https:\/\//);
    assert.ok(b.iso === null || iso.has(b.iso), b.id); assert.ok(b.conflicts.every((c) => ids.has(c)), b.id);
    assert.ok(['USA', 'CHN', 'RUS'].includes(b.power) && ['mar', 'aire', 'tierra', 'radar'].includes(b.kind) && ['base', 'acceso', 'puerto'].includes(b.use) && ['activa', 'atacada', 'acordada', 'obra', 'cambio'].includes(b.status), b.id);
    if (b.use === 'puerto') assert.ok(b.power === 'CHN' && b.kind === 'mar' && !troops.CHN.includes(b.iso), b.id);
  }
  assert.ok(string.every(([x, y]) => x > 40 && x < 115 && y > 0 && y < 30));
  // Una base no agrega un punto: la señal de tropas sale solo de spheres.json.
  for (const c of spheres().countries) for (const p of ['USA', 'CHN', 'RUS']) assert.equal(!!c.signs[p]?.some(([k]) => k === 'tropas'), troops[p].includes(c.iso), c.iso);
});

test('precios: gana el dato más nuevo y se descarta una serie del FMI mal empalmada', () => {
  const serie = (iso, k, l) => `<Series COUNTRY="${iso}" COICOP_1999="${k}" FREQUENCY="M">${Object.entries(l).map(([m, v]) => `<Obs TIME_PERIOD="2026-M${m}" OBS_VALUE="${v}" X="1"/>`).join('')}</Series>`;
  const imf = parseImf(serie('ARG', 'CP01', { '06': 30, 10: 31.04 }) + serie('ARG', '_T', { 11: 32 }) + serie('LBY', 'CP01', { '06': -70, '07': -71 }) + serie('G163', 'CP01', { 10: 2 }) + serie('UKR', 'CP01', { 10: 'NaN' }));
  const row = (num, m, v, item = '23014') => `"1","'${num}","X","${item}","Food price inflation","6121","Value","70${m}","M","2026","2026","%","${v}","E",""`;
  const fao = parseFao([row('032', '06', '34'), row('434', '06', '2.5'), row('729', '06', '21.54'), row('729', '07', ''), row('729', '08', '9', '23013')].join('\n'), '2025-09');
  assert.deepEqual(mergePrices(imf, fao, Date.parse('2027-01-02')), [{ iso: 'ARG', food: 31, at: '2026-10', src: 'FMI', all: 32, allAt: '2026-11' }, { iso: 'SDN', food: 21.5, at: '2026-06', src: 'FAO' }, { iso: 'LBY', food: 2.5, at: '2026-06', src: 'FAO' }]);
  assert.deepEqual(mergePrices(imf, fao, Date.parse('2029-01-02')), []); // un dato viejo no se muestra
});

test('desastres: las alertas verdes duran menos y los partes repetidos no suman muertes', () => {
  const now = Date.parse('2027-01-02'), ev = (eventtype, eventid, alertlevel, todate, more = {}) => ({ geometry: { type: 'Point', coordinates: [10.123, 5] }, properties: { eventtype, eventid, episodeid: 1, alertlevel, fromdate: '2026-11-01T00:00:00', todate: `${todate}T00:00:00`, affectedcountries: [{ iso3: 'IDN' }, { iso3: 'XXX' }], severitydata: { severity: 157.42 }, ...more } });
  const l = parseHazards([ev('FL', 1, 'Green', '2026-12-30'), ev('FL', 2, 'Green', '2026-12-01'), ev('TC', 3, 'Red', '2026-12-01', { eventname: 'MURASU-26' }), ev('EQ', 4, 'Orange', '2026-12-19', { affectedcountries: [], iso3: 'TUR' }), ev('WF', 5, 'Green', '2027-01-01'), ev('ZZ', 6, 'Red', '2027-01-01'), ev('DR', 7, 'Orange', '2026-10-01')], now);
  assert.deepEqual(l.map((x) => [x.id, x.level, x.isos.join(), x.n]), [['FL1', 0, 'IDN', 157.4], ['TC3', 2, 'IDN', 157.4], ['EQ4', 1, 'TUR', 157.4]]); assert.equal(l[1].name, 'MURASU'); assert.deepEqual(l[0].at, [10.12, 5]);
  const r = (sendaivalue, description, sendainame = 'death') => ({ sendaivalue, description, sendainame, onset_date: '2026-12-01T01:00:00' });
  assert.equal(deathsIn([r('3', 'Bali'), r('3', 'Bali'), r('2', 'Java'), r('90', 'Java', 'displaced')]), 5); assert.equal(deathsIn(null), 0);
});

test('brotes: queda el aviso más nuevo de cada uno, con sus países', () => {
  const don = (d, Title) => ({ PublicationDate: `2026-${d}T10:00:00Z`, Title, ItemDefaultUrl: '/x' }), l = parseOutbreaks([
    don('11-20', 'Ebola disease caused by Bundibugyo virus- Democratic Republic of the Congo, Kenya and Nigeria'), don('12-18', 'Ebola disease caused by Bundibugyo virus- Democratic Republic of the Congo'), don('12-19', 'Nipah virus infection-India'),
    don('12-18', 'Yellow fever - WHO African Region'), don('12-15', 'WHO’s Global Public Health Intelligence Activities – 2025'), don('11-23', 'Circulating vaccine-derived poliovirus type 1 – Syrian Arab Republic'), don('09-01', 'Cholera - Sudan'), don('12-01', 'Influenza A(H5N1) - United States of America')], Date.parse('2027-01-02'));
  assert.deepEqual(l.map((x) => [x.name, x.isos.join(), x.where]), [['Virus Nipah', 'IND', undefined], ['Ébola', 'COD', undefined], ['Fiebre amarilla', '', 'África'], ['Gripe aviar o zoonótica', 'USA', undefined], ['Poliomielitis', 'SYR', undefined]]);
});

test('golpes: se ordenan, se asignan a su país y se rechaza un archivo cortado', () => {
  const head = 'country,ccode,ccode_gw,ccode_polity,year,month,day,coup,version', old = Array.from({ length: 400 }, (_, i) => `Bolivia,145,,,${1950 + (i % 50)},1,2,1,V2026.08.29`);
  const r = parseCoups([head, ...old, 'Niger,436,,,2026,8,29,1,V2026.08.29', 'Gabon,481,,,2023,8,30,2,V2026.08.29', 'Republic of Vietnam,817,,,1963,11,1,2,V2026.08.29', 'Yemen Arab Republic; N. Yemen,678,,,1962,9,26,2,V2026.08.29', 'Mali,432,,,2021,5,24,0,V2026.08.29'].join('\n'));
  assert.equal(r.asOf, '2026-08-29'); assert.deepEqual(r.list.slice(0, 2), [['2026-08-29', 'NER', 0], ['2023-08-30', 'GAB', 1]]); assert.equal(r.list.length, 404);
  assert.deepEqual(r.list.filter((x) => x[0] > '1962-02' && x[0] < '1964' && x[2]), [['1963-11-01', null, 1, 'Republic of Vietnam'], ['1962-09-26', 'YEM', 1]]);
  assert.throws(() => parseCoups(`${head}\nMali,432,,,2021,5,24,2,V1`), /incompleta/);
});

test('focos: quedan los que no se explican por quemas ni por llamas de gas', () => {
  const head = 'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight', l = [], add = (y, x, d, f = 5, c = 'nominal') => l.push(`${y},${x},330,0.4,0.4,2026-12-${d},1200,N20,${c},2.0NRT,300,${f},D`);
  add(13.3, 43.25, 30); // aislado, junto a un puerto
  for (const d of [26, 27, 28, 29, 31]) add(29.24, 50.32, d); // quemador de gas
  add(9, 30, 31); for (let i = 0; i < 900; i++) add(8.4 + (i % 30) * 0.04, 29.4 + Math.floor(i / 30) * 0.04, 31); // quemas por todos lados
  add(40, 10, 31, 1); add(45, 10, 31, 9, 'low'); add(20, 20, 27); // muy débil, dudoso, y viejo para un hecho
  const site = (id, x, y, why = 'recurso') => ({ id, name: id, at: [x, y], iso: 'YEM', why }), rows = parseFires([head, ...l].join('\n'));
  const r = analyse(rows, [site('puerto', 43.25, 13.3), site('base', 43.26, 13.31, 'base'), site('gas', 50.32, 29.24), site('sabana', 30, 9, 'hecho'), site('debil', 10, 40), site('dudoso', 10, 45), site('viejo', 20, 20, 'hecho')]);
  assert.deepEqual(r.spots.map((s) => [s.id, s.n, s.frp, s.days.join()]), [['puerto', 1, 5, '2026-12-30']]); assert.deepEqual(r.always.map((s) => s.id), ['gas']);
  assert.equal(r.at, '2026-12-31T12:00Z'); assert.deepEqual([r.from, r.week], ['2026-12-30', '2026-12-25']); assert.ok(r.cells.some(([x, y, n]) => x === 43.25 && y === 13.3 && n === 1)); assert.ok(!r.cells.some(([x]) => x === 50.32));
  assert.throws(() => parseFires('<html>'), /desconocido/);
});

test('focos: los hechos sin un lugar preciso no se usan', () => {
  const db = openDb(':memory:'), q = db.prepare('INSERT INTO events (id, ts, iso, lat, lon, place, code, mentions, url) VALUES (?,?,?,?,?,?,?,?,?)'), now = Date.parse('2027-01-02T00:00Z');
  [['1', '20270101000000', 'YEM', 13.3, 43.2, 'Mokha, Taizz, Yemen'], ['2', '20270101000000', 'NGA', 7, 6, 'Kogi State, Kogi, Nigeria'], ['3', '20270101000000', 'IND', 20, 78, 'India (general), India'], ['4', '20261220000000', 'YEM', 15, 44, 'Sanaa, Sanaa, Yemen'], ['5', '20270101000000', 'USA', 40, -74, 'New York, New York, United States'], ['6', '20270101000000', 'YEM', 31, 44, 'Lejos, Sadah, Yemen']].forEach((e) => q.run(...e, '190', 3, 'https://x.org/a'));
  assert.deepEqual(violentPlaces(db, now, [{ theatre: ['YEM', 'NGA', 'IND'], bbox: [0, 0, 90, 30] }, { theatre: ['IND'], bbox: [70, 30, 80, 37] }]).map((e) => e.name), ['Mokha']);
});

test('escenarios: cuentan cómo siguieron los casos parecidos', () => {
  assert.deepEqual([outcome(151, 100), outcome(150, 100), outcome(67, 100), outcome(66, 100)], [0, 1, 1, 2]);
  const C = [...Array.from({ length: 300 }, (_, i) => ({ z: [5, 0, 0], y: i < 240 ? 2 : 1, quiet: i < 30, iso: 'AAA' })), ...Array.from({ length: 300 }, () => ({ z: [9, 3, 3], y: 0, quiet: false, iso: 'BBB' }))], o = odds(C, [5, 0, 0]);
  assert.ok(o.p[2] > 0.75 && o.p[0] < 0.05 && Math.abs(o.p.reduce((a, b) => a + b) - 1) < 1e-9); assert.equal(o.far, 0); assert.equal(o.places, 1); assert.ok(Math.abs(o.quiet - 0.1) < 0.01);
  assert.ok(odds(C, [20, 0, 0]).far > 10, 'un caso sin antecedentes tiene que quedar lejos');
});

test('escenarios: un caso no usa meses que todavía no se conocían', () => {
  const db = openDb(':memory:'); loadSeed(db); const P = F.loadPanel(db), t = 2000 * 12 + 5, at = (H) => cases(P, H).filter((c) => c.t === t).map((c) => c.z);
  const before = at(12); assert.ok(before.length > 5);
  for (const d of P.D.values()) for (let i = t - 1989 * 12 + 1; i < d.length; i++) d[i] += 5000;
  assert.deepEqual(at(12), before); assert.ok(cases(P, 12).every((c) => c.t + 13 <= P.end));
  const r = buildScenarios(db, { a: ['UKR'], b: ['ISL'] }, new Date('2027-01-02')); assert.ok(r.list.a.q && r.list.a.y && !r.list.b); assert.ok(r.spans.y[0] <= '202701');
});

test('cada conflicto tiene sus escenarios escritos', () => {
  const o = json('data/outlook.json').conflicts, ids = json('data/conflicts.json').conflicts, T = json('data/scenarios.json').spans;
  assert.deepEqual(Object.keys(o).sort(), ids.map((c) => c.id).sort());
  for (const c of ids) { const x = o[c.id]; for (const k of ['worse', 'same', 'better']) assert.ok(x[k]?.length > 40 && x[k].endsWith('.'), `${c.id} ${k}`); assert.ok(x.signs.length >= 3, c.id); assert.equal(!!x.cfr, !!c.cfr, c.id); if (x.cfr?.[0]) assert.ok(['alta', 'moderada', 'baja'].includes(x.cfr[0]), c.id); }
  for (const s of Object.values(T)) { assert.ok(s.skill > 0.05 && s.hit > s.usual); for (const b of s.calibration) assert.ok(Math.abs(b.predicted - b.observed) < 0.1); }
});

test('informes: cada conflicto tiene nombre corto y están los archivos de letra que pide el estilo', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const short = new Set([.../const SHORT = \{(.*?)\};/s.exec(app)[1].matchAll(/(\w+): '/g)].map((m) => m[1]));
  for (const c of json('data/conflicts.json').conflicts) assert.ok(short.has(c.id), `Falta el nombre corto de ${c.id}`);
  const asked = [...css.matchAll(/vendor\/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]);
  assert.deepEqual(asked.sort(), FONTS.map((f) => f.split('/').at(-1)).sort());
  for (const f of FONTS) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
});

test('muertes en el mundo: la serie suma todos los países', () => {
  const db = openDb(':memory:'); loadSeed(db);
  const all = F.deathSeries(db, ['WLD']), a = F.deathSeries(db, ['UKR']), b = F.deathSeries(db, ['SDN']), at = (s, y) => s.years.find((x) => x.y === y).v;
  assert.ok(at(all, 2022) > at(a, 2022) + at(b, 2022)); assert.equal(all.years.length, a.years.length);
});

test('semana del informe: lunes a domingo, con el año de su jueves (ISO 8601)', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), isoWeek = new Function(`${/function isoWeek\(ms\) \{.*?\n\}/s.exec(app)[0]}; return isoWeek;`)();
  const w = (y, m, d) => { const x = isoWeek(new Date(y, m - 1, d, 12).getTime()); return [x.n, x.year]; };
  assert.deepEqual([w(2027, 1, 2), w(2027, 1, 3), w(2027, 1, 4), w(2026, 1, 1), w(2024, 12, 30), w(2027, 12, 31)], [[53, 2026], [53, 2026], [1, 2027], [1, 2026], [1, 2025], [52, 2027]]);
});

test('cambio semanal: distingue una suba clara de una casual', () => {
  assert.equal(weekChange(745, 99, 354, 18), 'up'); assert.equal(weekChange(237, 4, 148, 14), 'down');
  assert.equal(weekChange(296, 60, 229, 34), 'same'); assert.equal(weekChange(125, 8, 51, 0), null);
});

test('hechos de la semana: con fecha, conflicto y fuente', () => {
  const ids = new Set(json('data/conflicts.json').conflicts.map((c) => c.id));
  for (const e of json('data/outlook.json').events) { assert.match(e.d, /^\d{4}-\d\d-\d\d$/); assert.ok(ids.has(e.id), e.id); assert.ok(e.t && URL.canParse(e.src), e.t); }
});
