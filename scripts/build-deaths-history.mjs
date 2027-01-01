// Resume la base anual UCDP GED por país y mes. Uso: node scripts/build-deaths-history.mjs ruta/ged261-csv.zip
import { readFileSync } from 'node:fs';
import { openDb } from '../server/db.mjs';
import { unzipSingle } from '../server/gdelt.mjs';
import { parseEvents, GED_END } from '../server/ucdp.mjs';
const db = openDb(), M = new Map(); let n = 0;
for (const e of parseEvents(unzipSingle(readFileSync(process.argv[2]), 400e6).toString('utf8'))) {
  if (e.month > GED_END) continue;
  const k = `${e.month}|${e.iso}`, v = M.get(k) ?? M.set(k, [0, 0, 0]).get(k); v[0]++; v[1] += e.deaths; v[2] += e.civilians; n++;
}
db.exec('BEGIN'); db.prepare('DELETE FROM deaths_month WHERE month <= ?').run(GED_END);
const q = db.prepare('INSERT INTO deaths_month VALUES (?,?,?,?,?)');
for (const [k, v] of M) q.run(...k.split('|'), ...v);
db.exec('COMMIT'); console.log(n, 'hechos,', M.size, 'filas');
