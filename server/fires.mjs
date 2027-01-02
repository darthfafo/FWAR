// Focos de calor de la NASA (FIRMS, satélite NOAA-20) de la última semana, sin clave.
// La mayoría son quemas de campo o llamas de gas. Para quedarse con los que pueden tener que ver con una guerra:
//  1. Se apartan los puntos que arden 4 días o más de la semana: quemadores de gas, acerías, volcanes.
//  2. Se miran solo los que están cerca de un sitio estratégico o de un lugar con un hecho violento reciente.
//  3. Se comparan con los alrededores: si en 60 km se quema todo, un foco más no dice nada y no se cuenta.
const KM = 111.2, K = Math.PI / 180, RING = 60, ALWAYS = 4, MIN_FRP = 3;
const near = { recurso: 5, base: 5, hecho: 10 };

export function parseFires(text) {
  const rows = []; let i = text.indexOf('\n') + 1;
  if (!text.startsWith('latitude,longitude,') || !/^[^\n]*acq_date,acq_time,satellite,confidence,version,bright_ti5,frp/.test(text)) throw new Error('FIRMS: formato desconocido');
  while (i < text.length) {
    let j = text.indexOf('\n', i); if (j < 0) j = text.length;
    const p = text.slice(i, j).split(','); i = j + 1;
    if (p.length >= 12 && p[8] !== 'low') rows.push({ y: +p[0], x: +p[1], d: p[5], t: p[6], f: +p[11] || 0 });
  }
  return rows;
}
// Marca con `fix` los puntos donde hubo fuego en 4 días distintos o más, a unos 2 km a la redonda.
function markFixed(rows) {
  const at = (y, x) => Math.round(y * 50) * 1e5 + Math.round(x * 50), days = new Map(), no = new Map([...new Set(rows.map((r) => r.d))].sort().map((d, n) => [d, 1 << n]));
  for (const r of rows) { const k = at(r.y, r.x); days.set(k, (days.get(k) ?? 0) | no.get(r.d)); }
  const bits = (n) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
  for (const r of rows) { const k = at(r.y, r.x); let m = 0; for (const a of [-1e5, 0, 1e5]) for (const b of [-1, 0, 1]) m |= days.get(k + a + b) ?? 0; r.fix = bits(m) >= ALWAYS; }
}
// Probabilidad de ver n grupos de focos o más si se esperan `mean` (distribución de Poisson).
const chance = (n, mean) => { let p = Math.exp(-mean), s = 0; for (let k = 0; k < n; k++) { s += p; p *= mean / (k + 1); } return 1 - s; };

// sites: [{ id, name, at, iso, why, ... }]. Devuelve los que tuvieron fuego que no se explica por el entorno, y los que arden siempre.
export function analyse(rows, sites) {
  markFixed(rows);
  const grid = new Map(); for (const r of rows) { const k = `${Math.floor(r.y)}_${Math.floor(r.x)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(r); }
  const last = rows.reduce((a, r) => (r.d + r.t > a ? r.d + r.t : a), ''), back = (n) => new Date(Date.parse(last.slice(0, 10)) - n * 864e5).toISOString().slice(0, 10);
  // Un mismo fuego da varios puntos: se cuentan grupos de unos 5 km por día. Cada grupo cae adentro o afuera según su centro, para no contar de más en el borde.
  const groups = (l, x, y, c, R) => { const seen = new Map(); for (const r of l) { const a = Math.round(r.y * 20), b = Math.round(r.x * 20); seen.set(`${r.d}_${a}_${b}`, KM * Math.hypot(a / 20 - y, (b / 20 - x) * c) < R); } const inn = [...seen.values()].filter(Boolean).length; return [Math.max(1, inn), seen.size - inn]; };
  const spots = [], always = [];
  for (const s of sites) {
    const [x, y] = s.at, c = Math.cos(y * K), dy = RING / KM, dx = dy / c, R = near[s.why], since = s.why === 'hecho' ? back(2) : '', inside = [], ring = [];
    for (let i = Math.floor(y - dy); i <= Math.floor(y + dy); i++) for (let j = Math.floor(x - dx); j <= Math.floor(x + dx); j++) for (const r of grid.get(`${i}_${j}`) ?? []) {
      const d = KM * Math.hypot(r.y - y, (r.x - x) * c); if (d < RING && r.d >= since) (d < R ? inside : ring).push(r);
    }
    const fresh = inside.filter((r) => !r.fix), frp = fresh.reduce((a, r) => a + r.f, 0);
    if (inside.some((r) => r.fix)) { if (s.why !== 'hecho') always.push(s); continue; }
    if (!fresh.length || frp < MIN_FRP) continue;
    const [here, around] = groups([...fresh, ...ring.filter((r) => !r.fix)], x, y, c, R); if (chance(here, around * R * R / (RING * RING - R * R)) >= 0.05) continue;
    // Un mismo fuego puede estar cerca de un puerto y de una base: se cuenta una vez.
    if (spots.some((o) => KM * Math.hypot(o.at[1] - y, (o.at[0] - x) * c) < R)) continue;
    spots.push({ ...s, n: fresh.length, frp: Math.round(frp), days: [...new Set(fresh.map((r) => r.d))].sort() });
  }
  // Para el mapa: focos de los últimos dos días, sin los fijos, agrupados cada cuarto de grado en su posición media.
  const cells = new Map(), from = back(1); let fixed = 0, recent = 0;
  for (const r of rows) { if (r.d < from) continue; recent++; if (r.fix) { fixed++; continue; } const k = `${Math.floor(r.y * 4)}_${Math.floor(r.x * 4)}`, c = cells.get(k) ?? [0, 0, 0]; c[0] += r.x; c[1] += r.y; c[2]++; cells.set(k, c); }
  spots.sort((a, b) => b.days.at(-1).localeCompare(a.days.at(-1)) || b.frp - a.frp);
  return { spots, always, cells: [...cells.values()].map(([a, b, n]) => [+(a / n).toFixed(2), +(b / n).toFixed(2), n]), at: `${last.slice(0, 10)}T${last.slice(10, 12)}:${last.slice(12)}Z`, from, week: back(6), recent, fixed };
}
