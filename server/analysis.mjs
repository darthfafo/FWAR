import { json } from './db.mjs';
import { getMeta } from './ucdp.mjs';
import { toIdx, toMonth } from './forecast.mjs';
import { loadSeries, country } from './series.mjs';
import { actors } from './actors.mjs';
import { spheres } from './spheres.mjs';
import { resources } from './resources.mjs';
import { sea } from './maritime.mjs';
import { buildScenarios, scenarioKey } from './scenarios.mjs';
import { trainAndValidate, features, predict, win, FEATURES, HIGH, HORIZON } from './model.mjs';

const { conflicts, asOf } = json('data/conflicts.json');
const alliances = json('data/alliances.json'), context = json('data/context.json').conflicts, peace = json('data/peace.json'), arms = json('data/arms.json'), outlook = json('data/outlook.json');
// Los escenarios solo cambian cuando llegan muertes nuevas o empieza otro mes.
let scen = { key: '' };
const scenarios = (db, list) => { const key = `${scenarioKey(db)}|${new Date().toISOString().slice(0, 7)}`; if (scen.key !== key) scen = { key, data: buildScenarios(db, Object.fromEntries(list.filter((c) => c.deaths).map((c) => [c.id, c.deaths.parts]))) }; return scen.data; };
// Receptores de armas de cada ficha: las partes y los países de la zona, más los grupos armados con entregas registradas.
const armsOf = (c) => {
  const x = context[c.id], isos = (l) => l.filter((i) => arms.to[i]), side = (l, k) => [...new Set([...isos(l), ...x[k].filter((f) => f.g && arms.to[f.g]).map((f) => String(f.g)), ...(ARMED_BACKER[c.id] && k === 'b' ? [ARMED_BACKER[c.id]] : [])])];
  const a = side(c.a, 'a'), b = side(c.b, 'b'), rest = isos(c.theatre).filter((i) => !a.includes(i) && !b.includes(i)), big = (l) => new Set(l.flatMap((i) => arms.to[i].total >= 20 ? arms.to[i].from.filter((f) => f.iso && f.p >= 10).map((f) => f.iso) : []));
  const named = (i) => x.a.concat(x.b, x.others).find((f) => String(f.g) === i)?.n, B = big(b);
  return { to: [...a, ...b, ...rest].map((i) => ({ ...(/^\d+$/.test(i) ? { g: i, name: named(i) } : { iso: i }), ...arms.to[i] })), both: [...big(a)].filter((i) => B.has(i)), usa: [...c.a, ...c.b].includes('USA') };
};
// Ruanda respalda al M23: lo que recibe cuenta para ese lado.
const ARMED_BACKER = { congo: 'RWA' };
export const pairKey = (a, b) => [a, b].sort().join('|');
const name = (i) => country.get(i)?.name ?? i;
const round = (x, d = 3) => (Number.isFinite(x) ? +x.toFixed(d) : null);

function union(list) {
  if (list.length < 2) return list[0];
  const s = { key: list.map((l) => l.key).join('+'), N: list[0].N };
  for (const f of ['n', 'armed', 'verbal', 'gold']) s[f] = list[0][f].map((_, i) => list.reduce((a, l) => a + l[f][i], 0));
  return s;
}

// ¿La violencia ocupa más o menos lugar en las noticias que la semana anterior? Solo cuenta un cambio de
// un tercio o más que no se explique por el azar de la muestra (diferencia de proporciones, 99 %).
export function weekChange(n, a, n0, a0) {
  if (n < 60 || n0 < 60) return null;
  const p = a / n, q = a0 / n0, m = (a + a0) / (n + n0), z = m ? (p - q) / Math.sqrt(m * (1 - m) * (1 / n + 1 / n0)) : 0;
  return Math.abs(z) < 2.58 || Math.abs(p - q) < 0.015 ? 'same' : p >= q * 4 / 3 ? 'up' : p <= q * 3 / 4 ? 'down' : 'same';
}

function measure(s, kind, trained, max, neighbours) {
  if (!s) return null;
  const t = s.N - 1, n7 = win(s, 'n', t, 7), n28 = win(s, 'n', t, 28), a7 = win(s, 'armed', t, 7);
  const n0 = win(s, 'n', t - 7, 7), a0 = win(s, 'armed', t - 7, 7);
  const s7 = n7 ? a7 / n7 : 0, s28 = n28 ? win(s, 'armed', t, 28) / n28 : 0;
  const high = HIGH[kind];
  const out = {
    kind, n7, a7, share7: round(s7), share28: round(s28), before7: n0 ? round(a0 / n0) : null, week: weekChange(n7, a7, n0, a0),
    // Intensidad: media geométrica entre volumen de violencia y su peso en lo que se informa.
    intensity: Math.round(100 * Math.sqrt(Math.min(1, Math.log1p(a7) / Math.log1p(max)) * Math.min(1, s7 / (high * 4)))),
    highNow: s7 >= high, enough: n28 >= 240 && n7 >= 60,
  };
  // Con muy pocos eventos no se publica ningún número: la falta de noticias no es calma.
  if (!out.enough) return { kind, n7, a7, enough: false };
  const x = trained.usable ? features(s, t, neighbours) : null;
  if (x) {
    const r = predict(trained.model, x);
    out.p = round(r.p);
    out.drivers = r.parts.filter((d) => Math.abs(d.value) > 0.15).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 4)
      .map((d) => ({ label: FEATURES[d.key], value: round(d.value, 2) }));
  }
  return out;
}

const gold = (s, t, w) => { const n = win(s, 'n', t, w); return n ? win(s, 'gold', t, w) / n : null; };

function structure(a, b) {
  const both = alliances.blocs.filter((x) => x.members.includes(a) && x.members.includes(b));
  const at = (l) => l.find((p) => pairKey(...p.pair) === pairKey(a, b));
  const rival = at(alliances.rivals), pact = at(alliances.pacts), partner = at(alliances.partners);
  const defence = both.find((x) => x.kind === 'defensa' && x.mutual !== false);
  const ties = [...both.map((x) => x.name), pact?.name, partner?.name].filter(Boolean);
  const type = rival ? rival.level : defence || pact ? 'alianza' : partner || both.length ? 'socios' : 'ninguno';
  return { type, ties };
}

// Muertes registradas y pronóstico para las zonas de una ficha.
function toll(isos, F) {
  const parts = isos.map((i) => F.get(i)).filter(Boolean);
  if (!parts.length) return null;
  const add = (k) => parts.reduce((a, p) => a + p[k], 0);
  return { last3: add('last3'), last12: add('last12'), prev12: add('prev12'), mid: add('mid'), parts: parts.map((p) => p.iso) };
}

// Trato entre dos países desde 2015, en ventanas de 3 meses.
export function toneSeries(db, pairs) {
  // La historia larga sale de una muestra (dos archivos por día). En los meses que FWAR siguió hora por hora
  // se usan esos datos, que son muchos más, y así la serie sigue creciendo.
  const M = new Map(), full = db.prepare('SELECT substr(day,1,6) m FROM (SELECT DISTINCT day FROM dyad_day) GROUP BY m HAVING COUNT(*) >= 25 ORDER BY m').all().map((r) => r.m), isFull = new Set(full);
  const long = db.prepare('SELECT month, n, gold FROM dyad_month WHERE a = ? AND b = ?'), recent = db.prepare('SELECT substr(day,1,6) month, SUM(n) n, SUM(gold) gold FROM dyad_day WHERE a = ? AND b = ? GROUP BY 1');
  for (const p of pairs) for (const r of [...long.all(...[...p].sort()).filter((r) => !isFull.has(r.month)), ...recent.all(...[...p].sort()).filter((r) => isFull.has(r.month))]) {
    const x = M.get(r.month) ?? M.set(r.month, { n: 0, g: 0 }).get(r.month); x.n += r.n; x.g += r.gold;
  }
  const { a, m } = db.prepare('SELECT MIN(month) a, MAX(month) m FROM dyad_month').get(), out = [], b = [m ?? '', full.at(-1) ?? ''].sort().at(-1);
  if (!a) return out;
  for (let t = toIdx(a) + 2; t <= toIdx(b); t++) {
    let n = 0, g = 0; for (let k = 0; k < 3; k++) { const x = M.get(toMonth(t - k)); if (x) { n += x.n; g += x.g; } }
    out.push({ m: toMonth(t), v: n >= 15 ? round(g / n, 2) : null, n });
  }
  return out;
}

export function buildState(db) {
  const S = loadSeries(db);
  if (S.days.length < 60) return { ready: false, days: S.days.length };
  const t = S.days.length - 1;
  const mc = trainAndValidate([...S.countries.values()], S.neighboursOf, HIGH.country);
  const md = trainAndValidate([...S.dyads.values()], null, HIGH.dyad);
  const top = (m) => Math.max(1, ...[...m.values()].map((s) => win(s, 'armed', t, 7)));
  const maxC = top(S.countries), maxD = top(S.dyads);

  const inFile = new Set(conflicts.flatMap((c) => c.theatre));
  const countries = [...S.countries].map(([iso, s]) => ({ iso, name: name(iso), tracked: inFile.has(iso), ...measure(s, 'country', mc, maxC, S.neighboursOf(iso)) })).filter((c) => c.enough);

  const since = Date.now() - 48 * 36e5;
  const counts = new Map();
  for (const r of db.prepare('SELECT conflicts FROM news WHERE ts > ?').all(since)) for (const id of JSON.parse(r.conflicts)) counts.set(id, (counts.get(id) ?? 0) + 1);
  // Avalancha de noticias: 20 o más titulares de violencia en un día, y al menos cuatro veces el promedio de los días previos.
  const rush = new Map(), DAY = 864e5, now = Date.now(), from = db.prepare('SELECT MIN(ts) t FROM news WHERE ts > ?').get(now - 10 * DAY)?.t ?? now;
  for (const r of db.prepare('SELECT ts, conflicts FROM news WHERE ts > ? AND severity >= 3').all(now - 10 * DAY)) for (const id of JSON.parse(r.conflicts)) { const x = rush.get(id) ?? rush.set(id, [0, 0]).get(id); x[r.ts > now - DAY ? 0 : 1]++; }
  const hot = (id) => { const [n, before] = rush.get(id) ?? [0, 0]; return n >= 20 && n >= 4 * before / Math.max(1, (now - from) / DAY - 1) ? n : 0; };
  const stored = getMeta(db, 'forecast'), fc = stored ? JSON.parse(stored) : null;
  const F = new Map((fc?.countries ?? []).map((c) => [c.iso, c]));
  const named = (l) => l.map((iso) => ({ iso, name: name(iso) }));
  const list = conflicts.map(({ match, ...c }) => {
    const d = c.measure.dyads;
    const parts = (d ? d.map((k) => S.dyads.get(pairKey(...k))) : c.measure.countries.map((i) => S.countries.get(i))).filter(Boolean);
    const s = union(parts);
    const neigh = d ? null : [...new Set(c.measure.countries.flatMap((i) => S.neighboursOf(i)))].filter((n) => !parts.includes(n));
    const x = context[c.id], full = (l) => l.map((f) => ({ ...f, flag: f.iso ? 'estado' : 'grupo' }));
    return { ...c, outlook: outlook.conflicts[c.id], peace: peace.conflicts[c.id] ?? null, arms: armsOf(c), context: { ...x, a: full(x.a), b: full(x.b), others: full(x.others) }, a: named(c.a), b: named(c.b), backA: named(c.backA), backB: named(c.backB), news48: counts.get(c.id) ?? 0, hot: hot(c.id), deaths: d ? null : toll(c.measure.countries, F),
      metrics: measure(s, d ? 'dyad' : 'country', d ? md : mc, d ? maxD : maxC, neigh) };
  });

  const A = alliances.actors, pairs = [];
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
    const s = S.dyads.get(pairKey(A[i], A[j])), n = s ? win(s, 'n', t, 28) : 0;
    const prevN = s ? win(s, 'n', t - 28, 56) : 0;
    const now = n >= 20 ? gold(s, t, 28) : null, before = prevN >= 40 ? gold(s, t - 28, 56) : null;
    pairs.push({ a: A[i], b: A[j], n, ...structure(A[i], A[j]), tone: round(now, 2), change: now !== null && before !== null ? round(now - before, 2) : null });
  }
  const friendly = (p) => p.type === 'alianza' || p.type === 'socios';
  const hostile = (p) => p.type === 'guerra' || p.type === 'rivalidad';
  const moved = pairs.filter((p) => p.change !== null && p.n >= 40);
  const shifts = {
    cracks: moved.filter((p) => friendly(p) && p.change <= -0.5).sort((x, y) => x.change - y.change).slice(0, 6),
    thaws: moved.filter((p) => hostile(p) && p.change >= 0.5).sort((x, y) => y.change - x.change).slice(0, 6),
    worsening: moved.filter((p) => hostile(p) && p.change <= -0.5).sort((x, y) => x.change - y.change).slice(0, 6),
  };
  const blocs = alliances.blocs.map((b) => {
    const inside = [], m = new Set(b.members);
    for (const [k, s] of S.dyads) { const [x, y] = k.split('|'); if (m.has(x) && m.has(y)) inside.push(s); }
    const u = inside.length ? union(inside) : null, n = u ? win(u, 'n', t, 28) : 0;
    return { ...b, memberNames: b.members.map(name), n, tone: n >= 40 ? round(gold(u, t, 28), 2) : null,
      change: n >= 40 && win(u, 'n', t - 28, 56) >= 80 ? round(gold(u, t, 28) - gold(u, t - 28, 56), 2) : null,
      inConflict: conflicts.filter((c) => c.type === 'guerra' && [...c.a, ...c.b].some((i) => m.has(i))).map((c) => c.id) };
  });
  const model = (m) => ({ usable: m.usable, reason: m.reason, score: m.score });
  return {
    ready: true, asOf, peaceThrough: peace.through, armsYears: [arms.years, arms.before], dataThrough: S.days[t], days: S.days.length, horizon: HORIZON, high: HIGH,
    conflicts: list, countries, alliances: { actors: A.map((iso) => ({ iso, name: name(iso) })), pairs, shifts, blocs, pacts: alliances.pacts, partners: alliances.partners, rivals: alliances.rivals },
    groups: actors(db), spheres: spheres(), resources: resources({ conflicts, deaths: F, straits: new Map(sea(db).points.map((p) => [p.id, p])) }),
    forecast: fc && { through: fc.through, from: fc.from, to: fc.to, trained: fc.trained, validation: json('data/validation.json'),
      countries: fc.countries.filter((c) => c.last12 > 0 || c.p25 >= 0.02).map((c) => ({ ...c, name: name(c.iso) })) },
    scenarios: { asOf: outlook.asOf, src: outlook.src, events: outlook.events, ...scenarios(db, list), test: json('data/scenarios.json') },
    models: { country: model(mc), dyad: model(md) }, series: S,
  };
}

// Serie para gráficos: proporción de violencia en ventanas móviles de 7 días.
export function chart(S, kind, keys, days = 120) {
  const s = union(keys.map((k) => (kind === 'dyad' ? S.dyads.get(pairKey(...k.split('-'))) : S.countries.get(k))).filter(Boolean));
  if (!s) return [];
  const out = [];
  for (let t = Math.max(6, s.N - days); t < s.N; t++) {
    const n = win(s, 'n', t, 7);
    out.push({ day: S.days[t], v: n ? round(win(s, 'armed', t, 7) / n, 4) : null, n });
  }
  return out;
}
