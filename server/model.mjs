// Predictor de violencia alta: regresión logística sobre series diarias de GDELT.
//
// Pregunta que responde: ¿en los próximos 7 días, la proporción de eventos violentos
// estará por encima del umbral de violencia alta?
// Se evalúa con un corte temporal: se entrena con el pasado y se prueba en el período
// posterior, dejando 7 días de separación para que las etiquetas no se filtren.
//
// Nota de diseño: antes se probó predecir "escaladas" (subas relativas del 30 %).
// Con una suba mínima de 2 puntos el AUC por país fue de 0,62, apenas sobre el 0,61 de
// mirar solo el nivel actual; sin esa suba mínima el
// resultado era ruido de series chicas. Por eso se predice el nivel y se informa aparte
// el acierto en los casos que hoy están por debajo del umbral ("inicio").
export const HORIZON = 7, WARMUP = 35;
export const HIGH = { country: 0.08, dyad: 0.25 };
const MIN_BASE = 120, MIN_FUTURE = 20, K = 20;
const log = Math.log, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const FEATURES = {
  level: 'Violencia en la última semana',
  base: 'Violencia en el último mes',
  accel: 'Violencia: últimos 3 días frente a la semana',
  verbal: 'Amenazas y acusaciones en alza',
  tone: 'Deterioro del tono de las relaciones',
  attention: 'Aumento de la cobertura',
  contagion: 'Violencia en alza en países vecinos',
};

// Serie densa con sumas acumuladas: days[] comunes y valores n/armed/verbal/gold.
export function makeSeries(key, days, rows) {
  const at = new Map(days.map((d, i) => [d, i]));
  const s = { key, N: days.length };
  for (const f of ['n', 'armed', 'verbal', 'gold']) s[f] = new Float64Array(days.length + 1);
  for (const r of rows) { const i = at.get(r.day); if (i !== undefined) for (const f of ['n', 'armed', 'verbal', 'gold']) s[f][i + 1] += r[f]; }
  for (const f of ['n', 'armed', 'verbal', 'gold']) for (let i = 1; i <= days.length; i++) s[f][i] += s[f][i - 1];
  return s;
}
// Suma de los w días que terminan en t (inclusive).
export const win = (s, f, t, w) => s[f][t + 1] - s[f][Math.max(0, t + 1 - w)];

function shares(s, t) {
  const n28 = win(s, 'n', t, 28), prior = (win(s, 'armed', t, 28) + 0.5) / (n28 + 5);
  const vprior = (win(s, 'verbal', t, 28) + 0.5) / (n28 + 5);
  // Suavizado: con pocos datos, cada ventana corta se acerca a la media mensual.
  const sh = (f, w, p) => (win(s, f, t, w) + K * p) / (win(s, 'n', t, w) + K);
  return { n28, s28: prior, s7: sh('armed', 7, prior), s3: sh('armed', 3, prior), v28: vprior, v7: sh('verbal', 7, vprior) };
}

export function features(s, t, neighbours = null) {
  const x = shares(s, t);
  if (x.n28 < MIN_BASE) return null;
  const n7 = win(s, 'n', t, 7);
  const g = (w) => win(s, 'gold', t, w) / Math.max(1, win(s, 'n', t, w));
  const f = {
    level: log(x.s7 / (1 - Math.min(x.s7, 0.99))),
    base: log(x.s28 / (1 - Math.min(x.s28, 0.99))),
    accel: log(x.s3 / x.s7),
    verbal: log(x.v7 / x.v28),
    tone: clamp(n7 < 10 ? 0 : g(28) - g(7), -4, 4),
    attention: clamp(log((n7 + 5) / (x.n28 / 4 + 5)), -2, 2),
  };
  if (neighbours) {
    let sum = 0, c = 0;
    for (const o of neighbours) { const y = shares(o, t); if (y.n28 >= MIN_BASE) { sum += log(y.s7 / y.s28); c++; } }
    f.contagion = c ? sum / c : 0;
  }
  return f;
}

export function label(s, t, high) {
  const end = t + HORIZON;
  if (end >= s.N) return null;
  const n = win(s, 'n', end, HORIZON);
  if (n < MIN_FUTURE) return null;
  const { s28 } = shares(s, t);
  return (win(s, 'armed', end, HORIZON) + K * s28) / (n + K) >= high ? 1 : 0;
}

const sig = (z) => 1 / (1 + Math.exp(-z));
export function fit(X, y, { l2 = 1, iters = 25 } = {}) {
  // Newton-Raphson con regularización L2 sobre variables estandarizadas.
  const names = Object.keys(X[0]), p = names.length, m = X.length;
  const mean = names.map((k) => X.reduce((a, r) => a + r[k], 0) / m);
  const sd = names.map((k, j) => Math.sqrt(X.reduce((a, r) => a + (r[k] - mean[j]) ** 2, 0) / m) || 1);
  const Z = X.map((r) => [1, ...names.map((k, j) => (r[k] - mean[j]) / sd[j])]);
  let b = new Array(p + 1).fill(0);
  for (let it = 0; it < iters; it++) {
    const g = b.map((v, j) => (j ? -l2 * v : 0)), H = b.map((_, i) => b.map((__, j) => (i === j ? (i ? l2 : 1e-6) : 0)));
    for (let i = 0; i < m; i++) {
      const z = Z[i], q = sig(z.reduce((a, v, j) => a + v * b[j], 0)), w = q * (1 - q);
      for (let j = 0; j <= p; j++) { g[j] += (y[i] - q) * z[j]; for (let k = 0; k <= p; k++) H[j][k] += w * z[j] * z[k]; }
    }
    const d = solve(H, g);
    b = b.map((v, j) => v + d[j]);
    if (Math.max(...d.map(Math.abs)) < 1e-6) break;
  }
  return { names, mean, sd, b };
}
function solve(A, v) {
  const n = v.length, M = A.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
export function predict(m, x) {
  const parts = m.names.map((k, j) => ({ key: k, value: m.b[j + 1] * (x[k] - m.mean[j]) / m.sd[j] }));
  return { p: sig(m.b[0] + parts.reduce((a, c) => a + c.value, 0)), parts };
}

export function auc(scores, y) {
  const o = scores.map((s, i) => [s, y[i]]).sort((a, b) => a[0] - b[0]);
  let rank = 0, pos = 0;
  for (let i = 0; i < o.length;) {
    let j = i; while (j < o.length && o[j][0] === o[i][0]) j++;
    for (let k = i; k < j; k++) if (o[k][1]) { rank += (i + j + 1) / 2; pos++; }
    i = j;
  }
  const neg = o.length - pos;
  return pos && neg ? (rank - pos * (pos + 1) / 2) / (pos * neg) : NaN;
}

// Panel de ejemplos (serie × día). Cada ejemplo guarda su día para poder cortar por tiempo.
export function panel(list, neighboursOf, high) {
  const out = [];
  for (const s of list) for (let t = WARMUP; t < s.N; t++) {
    const y = label(s, t, high); if (y === null) continue;
    const x = features(s, t, neighboursOf?.(s.key)); if (x) out.push({ key: s.key, t, x, y, now: shares(s, t).s7 >= high });
  }
  return out;
}

export function trainAndValidate(list, neighboursOf, high) {
  const P = panel(list, neighboursOf, high), ts = P.map((e) => e.t);
  if (P.length < 500) return { usable: false, reason: 'historia insuficiente', n: P.length };
  const lo = Math.min(...ts), hi = Math.max(...ts), cut = Math.floor(lo + (hi - lo) * 0.65);
  const tr = P.filter((e) => e.t <= cut - HORIZON), te = P.filter((e) => e.t > cut);
  const m = fit(tr.map((e) => e.x), tr.map((e) => e.y));
  const y = te.map((e) => e.y), q = te.map((e) => predict(m, e.x).p);
  const base = tr.reduce((a, e) => a + e.y, 0) / tr.length;
  const brier = (v) => v.reduce((a, p, i) => a + (p - y[i]) ** 2, 0) / y.length;
  const order = q.map((p, i) => [p, y[i]]).sort((a, b) => b[0] - a[0]), top = order.slice(0, Math.ceil(order.length / 10));
  const bins = Array.from({ length: 5 }, (_, i) => {
    const c = order.slice().reverse().slice(Math.floor(i * order.length / 5), Math.floor((i + 1) * order.length / 5));
    return { predicted: c.reduce((a, e) => a + e[0], 0) / c.length, observed: c.reduce((a, e) => a + e[1], 0) / c.length };
  });
  const simple = (k) => {
    const d = auc(tr.map((e) => e.x[k]), tr.map((e) => e.y)) >= 0.5 ? 1 : -1;
    return auc(te.map((e) => d * e.x[k]), y);
  };
  const score = {
    train: tr.length, test: te.length, testDays: hi - cut, testSeries: new Set(te.map((e) => e.key)).size,
    baseRate: y.reduce((a, v) => a + v, 0) / y.length, auc: auc(q, y),
    // Referencias simples que el modelo tiene que superar; el signo se elige con el entrenamiento.
    aucLevel: simple('level'), aucBase: simple('base'),
    brier: brier(q), brierBase: brier(q.map(() => base)),
    topDecile: top.reduce((a, e) => a + e[1], 0) / top.length, bins,
  };
  // Inicio: solo los casos que al momento de predecir estaban por debajo del umbral.
  const on = te.map((e, i) => [e, q[i]]).filter(([e]) => !e.now).sort((a, b) => b[1] - a[1]);
  const topOn = on.slice(0, Math.ceil(on.length / 20)), rate = (v) => v.reduce((a, [e]) => a + e.y, 0) / v.length;
  score.onset = { n: on.length, baseRate: rate(on), auc: auc(on.map((o) => o[1]), on.map(([e]) => e.y)),
    aucLevel: auc(on.map(([e]) => e.x.level), on.map(([e]) => e.y)), aucBase: auc(on.map(([e]) => e.x.base), on.map(([e]) => e.y)), top5: rate(topOn) };
  score.skill = 1 - score.brier / score.brierBase;
  // Solo se publican probabilidades si, fuera de muestra, mejoran a la tasa base y a las referencias.
  return { usable: score.auc >= 0.6 && score.skill > 0 && score.auc >= Math.max(score.aucLevel, score.aucBase), score, model: fit(P.map((e) => e.x), P.map((e) => e.y)) };
}
