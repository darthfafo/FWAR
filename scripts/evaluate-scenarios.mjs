// Comprueba los escenarios año por año: para cada año se buscan parecidos solo entre casos cuyo
// desenlace ya se conocía antes de ese año. Guarda el resultado en data/scenarios.json.
import { writeFileSync } from 'node:fs';
import { openDb } from '../server/db.mjs';
import { LAG, loadPanel } from '../server/forecast.mjs';
import { K, SPANS, cases, odds } from '../server/scenarios.mjs';
const P = loadPanel(openDb()), f = (x) => +x.toFixed(4), FROM = 2010, LAST = Math.floor(P.end / 12), out = { k: K, from: FROM, to: LAST, spans: {} };
for (const [key, H] of Object.entries(SPANS)) {
  const C = cases(P, H), bins = [0, 0.2, 0.4, 0.6, 0.8, 1.001], R = [], far = []; let model = 0, base = 0, hit = 0, usual = 0, qm = 0, qb = 0, n = 0;
  for (let Y = FROM; Y <= LAST; Y++) {
    const past = C.filter((c) => c.t + LAG + H - 1 < Y * 12), clim = [0, 1, 2].map((j) => past.filter((c) => c.y === j).length / past.length), calm = past.filter((c) => c.quiet).length / past.length, top = clim.indexOf(Math.max(...clim));
    // Un mes de cada trimestre: los meses seguidos repiten casi la misma situación.
    for (const c of C.filter((x) => Math.floor(x.t / 12) === Y && x.t % 3 === 2)) {
      const o = odds(past, c.z); n++; far.push(o.far);
      for (const j of [0, 1, 2]) { const y = +(c.y === j); model += (o.p[j] - y) ** 2; base += (clim[j] - y) ** 2; R.push([o.p[j], y]); }
      hit += +(o.p.indexOf(Math.max(...o.p)) === c.y); usual += +(top === c.y); qm += (o.quiet - +c.quiet) ** 2; qb += (calm - +c.quiet) ** 2;
    }
  }
  const mean = (l, i) => l.reduce((a, r) => a + r[i], 0) / l.length;
  out.spans[key] = { months: H, n, skill: f(1 - model / base), hit: f(hit / n), usual: f(usual / n), quietSkill: f(1 - qm / qb), far95: f(far.sort((a, b) => a - b)[Math.floor(0.95 * far.length)]),
    calibration: bins.slice(1).map((hi, i) => R.filter(([p]) => p >= bins[i] && p < hi)).filter((l) => l.length >= 30).map((l) => ({ n: l.length, predicted: f(mean(l, 0)), observed: f(mean(l, 1)) })) };
}
writeFileSync(new URL('../data/scenarios.json', import.meta.url), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1));
