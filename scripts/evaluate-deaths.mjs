// Valida el pronóstico de víctimas año por año: se entrena con todo lo anterior y se prueba en
// el año siguiente. Guarda el resultado en data/validation.json, que la interfaz muestra.
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { openDb } from '../server/db.mjs';
import * as F from '../server/forecast.mjs';
import { predictGbm } from '../server/gbm.mjs';
import { auc } from '../server/model.mjs';

if (!isMainThread) {
  const E = F.examples(F.loadPanel(openDb())), out = [];
  for (const Y of workerData) {
    const tr = E.filter((e) => e.T + F.H - 1 < Y * 12), te = E.filter((e) => Math.floor(e.T / 12) === Y);
    const c = F.fitLevel(tr, 25), w = F.fitLevel(tr, 250), s = F.fitSize(tr);
    for (const e of te) out.push({ Y, known: e.known, s: e.s, p25: predictGbm(c, e.x), p250: predictGbm(w, e.x), m: F.predictSize(s, e.x), d3: e.x.d3 });
  }
  parentPort.postMessage(out);
} else {
  const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026], W = 3;
  const R = (await Promise.all(Array.from({ length: W }, (_, k) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: years.filter((_, i) => i % W === k) }); w.on('message', ok); w.on('error', no);
  })))).flat();
  const f = (x) => +x.toFixed(4), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const score = (rows, key, level) => {
    const y = rows.map((r) => (r.s >= level ? 1 : 0)), o = rows.map((r, i) => [r[key], y[i]]).sort((a, b) => b[0] - a[0]), top = o.slice(0, Math.ceil(o.length / 50));
    return { n: rows.length, cases: y.reduce((a, b) => a + b, 0), rate: f(mean(y)), auc: f(auc(rows.map((r) => r[key]), y)), aucSimple: f(auc(rows.map((r) => r.known), y)), top2: f(mean(top.map((t) => t[1]))) };
  };
  const bins = [0, 0.05, 0.2, 0.5, 0.8, 1.001], calib = bins.slice(1).map((hi, i) => R.filter((r) => r.p25 >= bins[i] && r.p25 < hi)).map((g, i) => ({ from: bins[i], to: Math.min(1, bins[i + 1]), n: g.length, predicted: f(mean(g.map((r) => r.p25))), observed: f(mean(g.map((r) => (r.s >= 25 ? 1 : 0)))) }));
  const resid = (rows) => F.BANDS.slice(1).map((_, b) => { const r = rows.filter((e) => F.band(e.m) === b).map((e) => Math.log1p(e.s) - e.m).sort((a, c) => a - c); return [f(r[Math.floor(0.1 * r.length)] ?? 0), f(r[Math.floor(0.9 * r.length)] ?? 0)]; });
  // Cobertura honesta del margen: se calcula con años anteriores a cada año de prueba.
  let inside = 0, total = 0;
  for (const Y of years.slice(3)) { const q = resid(R.filter((r) => r.Y < Y)); for (const r of R.filter((e) => e.Y === Y && e.m >= 1.5)) { const [a, b] = q[F.band(r.m)], v = Math.log1p(r.s); total++; if (v >= r.m + a && v <= r.m + b) inside++; } }
  // Error típico de la magnitud (en logaritmos) contra repetir los últimos 3 meses.
  const err = (g, lo) => f(Math.sqrt(mean(R.filter((r) => r.known >= lo).map((r) => (g(r) - Math.log1p(r.s)) ** 2))));
  const size = { model: err((r) => r.m, 25), repeat: err((r) => r.d3, 25), modelWar: err((r) => r.m, 1000), repeatWar: err((r) => r.d3, 1000) };
  const out = { years: [years[0], years.at(-1)], all25: score(R, 'p25', 25), all250: score(R, 'p250', 250), onset25: score(R.filter((r) => r.known < 25), 'p25', 25), onset250: score(R.filter((r) => r.known < 250), 'p250', 250), size, calibration: calib, coverage80: f(inside / total), residuals: resid(R) };
  writeFileSync(new URL('../data/validation.json', import.meta.url), JSON.stringify(out, null, 1));
  console.log(out.all25, out.all250, out.onset25, out.onset250, 'cobertura', out.coverage80, size); console.table(calib); console.log(JSON.stringify(out.residuals));
}
