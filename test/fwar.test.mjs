import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { unzipSingle, parseExport, storeFile, pending, stamp } from '../server/gdelt.mjs';
import { parseFeed, classify, severity } from '../server/news.mjs';
import { auc, fit, predict, makeSeries, label, features, win, trainAndValidate } from '../server/model.mjs';
import { openDb, loadSeed } from '../server/db.mjs';
import { csv, parseEvents, storeCandidate } from '../server/ucdp.mjs';
import { trainGbm, predictGbm, explainGbm } from '../server/gbm.mjs';
import * as F from '../server/forecast.mjs';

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
const ucdp = (...rows) => [UCDP_HEAD, ...rows].join('\r\n');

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
