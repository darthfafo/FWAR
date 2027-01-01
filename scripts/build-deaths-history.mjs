// Resume la base anual UCDP GED por país y mes. Uso: node scripts/build-deaths-history.mjs ruta/ged261-csv.zip
import { readFileSync } from 'node:fs';
import { openDb } from '../server/db.mjs';
import { unzipSingle } from '../server/gdelt.mjs';
import { parseEvents, isGroup, GED_END } from '../server/ucdp.mjs';
// Los grupos no estatales se guardan desde 2023: alcanza para comparar dos años y dibujar tres.
const GROUPS_FROM = '202301';
const db = openDb(), M = new Map(), G = new Map(), names = new Map(); let n = 0;
for (const e of parseEvents(unzipSingle(readFileSync(process.argv[2]), 400e6).toString('utf8'))) {
  if (e.month > GED_END) continue;
  const k = `${e.month}|${e.iso}`, v = M.get(k) ?? M.set(k, [0, 0, 0]).get(k); v[0]++; v[1] += e.deaths; v[2] += e.civilians; n++;
  if (e.month < GROUPS_FROM) continue;
  const ids = e.sides.map(([id, name]) => { if (!isGroup(id, name)) return 0; names.set(id, name); return id; });
  if (ids.some(Boolean)) { const g = `${k}|${ids.join('|')}`; G.set(g, (G.get(g) ?? 0) + e.deaths); }
}
db.exec('BEGIN'); db.prepare('DELETE FROM deaths_month WHERE month <= ?').run(GED_END);
const q = db.prepare('INSERT INTO deaths_month VALUES (?,?,?,?,?)');
for (const [k, v] of M) q.run(...k.split('|'), ...v);
db.exec('DELETE FROM group_month');
const qg = db.prepare('INSERT INTO group_month VALUES (?,?,?,?,?)'), qn = db.prepare('INSERT OR REPLACE INTO group_name VALUES (?,?)');
for (const [k, d] of G) if (d) qg.run(...k.split('|'), d);
for (const x of names) qn.run(...x);
db.exec('COMMIT'); console.log(n, 'hechos,', M.size, 'filas;', G.size, 'filas de', names.size, 'grupos');
