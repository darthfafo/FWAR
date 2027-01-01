// Árboles de decisión potenciados (gradient boosting) por histogramas, sin dependencias.
// loss: 'log' para probabilidades, 'l2' para magnitudes.
const BINS = 32;
export function trainGbm(X, y, { names = Object.keys(X[0]), loss = 'log', trees = 120, depth = 3, rate = 0.07, minLeaf = 60, l2 = 5 } = {}) {
  const n = X.length, p = names.length;
  const cuts = names.map((k) => {
    const v = Float64Array.from(X, (r) => r[k]).sort(), c = [];
    for (let b = 1; b < BINS; b++) { const q = v[Math.floor((b * n) / BINS)]; if (!c.length || q > c[c.length - 1]) c.push(q); }
    return c;
  });
  const B = names.map((k, j) => Uint8Array.from(X, (r) => binOf(cuts[j], r[k])));
  const mean = y.reduce((a, v) => a + v, 0) / n, base = loss === 'log' ? Math.log((mean + 1e-6) / (1 - mean + 1e-6)) : mean;
  const F = new Float64Array(n).fill(base), g = new Float64Array(n), h = new Float64Array(n), out = [];
  for (let t = 0; t < trees; t++) {
    for (let i = 0; i < n; i++) { if (loss === 'log') { const q = 1 / (1 + Math.exp(-F[i])); g[i] = y[i] - q; h[i] = q * (1 - q); } else { g[i] = y[i] - F[i]; h[i] = 1; } }
    const grow = (idx, d) => {
      let G = 0, H = 0; for (const i of idx) { G += g[i]; H += h[i]; }
      const leaf = { v: (rate * G) / (H + l2) };
      if (d === 0 || idx.length < 2 * minLeaf) return leaf;
      let best = { gain: 1e-6 }; const par = (G * G) / (H + l2);
      for (let j = 0; j < p; j++) {
        const hg = new Float64Array(BINS), hh = new Float64Array(BINS), hc = new Int32Array(BINS), b = B[j];
        for (const i of idx) { hg[b[i]] += g[i]; hh[b[i]] += h[i]; hc[b[i]]++; }
        let gl = 0, hl = 0, cl = 0;
        for (let c = 0; c < cuts[j].length; c++) {
          gl += hg[c]; hl += hh[c]; cl += hc[c];
          if (cl < minLeaf || idx.length - cl < minLeaf) continue;
          const gain = (gl * gl) / (hl + l2) + ((G - gl) ** 2) / (H - hl + l2) - par;
          if (gain > best.gain) best = { gain, j, c };
        }
      }
      if (best.j === undefined) return leaf;
      const b = B[best.j];
      return { f: names[best.j], t: cuts[best.j][best.c], v: leaf.v, l: grow(idx.filter((i) => b[i] <= best.c), d - 1), r: grow(idx.filter((i) => b[i] > best.c), d - 1) };
    };
    const tree = grow(Uint32Array.from({ length: n }, (_, i) => i), depth);
    for (let i = 0; i < n; i++) F[i] += walk(tree, X[i]);
    out.push(tree);
  }
  return { base, loss, trees: out };
}
// Casillero 0: menor al primer corte. Un valor va a la izquierda si es menor que el corte elegido.
function binOf(c, v) { let lo = 0, hi = c.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v < c[m]) hi = m; else lo = m + 1; } return lo; }
const walk = (t, x) => { while (t.f) t = x[t.f] < t.t ? t.l : t.r; return t.v; };
export function predictGbm(m, x) {
  let s = m.base; for (const t of m.trees) s += walk(t, x);
  return m.loss === 'log' ? 1 / (1 + Math.exp(-s)) : s;
}
// Aporte de cada variable a una predicción: cuánto cambia el valor en cada división del camino.
export function explainGbm(m, x) {
  const c = {};
  for (let t of m.trees) while (t.f) { const k = x[t.f] < t.t ? t.l : t.r; c[t.f] = (c[t.f] ?? 0) + k.v - t.v; t = k; }
  return c;
}
