// Esferas de influencia de EE. UU., China y Rusia, a partir de señales que se pueden comprobar.
// Cada señal vale un punto. Con empate en la punta, el país figura como disputado.
import { json } from './db.mjs';
import { country } from './series.mjs';
const alliances = json('data/alliances.json'), { troops, trade, control, regional, asOf } = json('data/spheres.json'), data = json('data/influence.json'), { votes, debt } = json('data/leverage.json'), bases = json('data/bases.json');
const POWERS = data.powers;
// Casi todos los países coinciden mucho con China y poco con Estados Unidos: votar como China no dice nada por sí solo.
// Por eso cuenta cuánto se aparta cada uno del país típico (la mediana), y solo si son 10 puntos o más.
const APART = 10;

export function spheres() {
  const allied = (p, iso) => alliances.blocs.find((b) => b.kind === 'defensa' && b.mutual !== false && b.members.includes(p) && b.members.includes(iso))?.name
    ?? alliances.pacts.find((x) => x.pair.includes(p) && x.pair.includes(iso))?.name;
  const isos = new Set([...Object.keys(data.countries), ...POWERS.flatMap((p) => troops[p]), ...Object.keys(votes.countries), ...Object.keys(debt.countries)]), out = [];
  for (const iso of isos) {
    if (POWERS.includes(iso)) continue;
    const d = data.countries[iso] ?? {}, signs = POWERS.map(() => []);
    POWERS.forEach((p, i) => { const a = allied(p, iso); if (a) signs[i].push(['pacto', a]); if (troops[p].includes(iso)) signs[i].push(['tropas', null]); });
    if (control[iso]) signs[POWERS.indexOf(control[iso].power)].push(['control', control[iso].note]);
    // Proveedor principal entre los tres, si cubre al menos un cuarto de lo que el país importa.
    if (d.arms) { const m = Math.max(...d.arms); if (m >= 25) signs[d.arms.indexOf(m)].push(['armas', m]); }
    if (trade[iso]) signs[POWERS.indexOf(trade[iso])].push(['comercio', null]);
    else if (d.trade) { const m = Math.max(...d.trade.map((x) => x ?? 0)); if (m >= 0.1) signs[d.trade.indexOf(m)].push(['comercio', m]); }
    const v = votes.countries[iso], owed = debt.countries[iso];
    if (v) { const e = v.map((x, i) => x - votes.median[i]), m = Math.max(...e); if (m >= APART) signs[e.indexOf(m)].push(['votos', v[e.indexOf(m)]]); }
    if (owed) { const m = Math.max(...owed.p); if (m >= 25) signs[owed.p.indexOf(m)].push(['deuda', m]); }
    const pts = signs.map((s) => s.length), max = Math.max(...pts); if (!max) continue;
    const lead = pts.filter((p) => p === max).length > 1 ? null : POWERS[pts.indexOf(max)];
    out.push({ iso, name: country.get(iso)?.name ?? iso, lead, pts, signs: Object.fromEntries(POWERS.map((p, i) => [p, signs[i]]).filter(([, s]) => s.length)) });
  }
  const named = (x) => ({ ...x, name: country.get(x.iso)?.name ?? x.iso });
  return { asOf, powers: POWERS, arms: data.arms, trade: data.trade, votes, debt, src: troops.src, bases, countries: out, regional: regional.map((r) => ({ ...named(r), ties: r.ties.map(named) })) };
}
