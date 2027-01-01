// Construye la historia mensual del trato entre países desde 2015 (dos archivos de GDELT por día).
// Solo hace falta una vez: el resultado se distribuye en data/seed.json.gz.
import { openDb, json } from '../server/db.mjs';
import { unzipSingle, parseExport, stamp } from '../server/gdelt.mjs';
const db = openDb();
db.exec('CREATE TABLE IF NOT EXISTS hist_files (ts TEXT PRIMARY KEY)');
const conflicts = json('data/conflicts.json').conflicts, A = json('data/alliances.json').actors;
const keep = new Set(conflicts.flatMap((c) => (c.measure.dyads ?? []).map((d) => [...d].sort().join('|'))));
for (const a of A) for (const b of A) if (a < b) keep.add(`${a}|${b}`);
const done = new Set(db.prepare('SELECT ts FROM hist_files').all().map((r) => r.ts)), list = [];
const first = Date.UTC(2015, 2, 1), now = new Date(), end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
for (let t = first; t < end; t += 12 * 36e5) { const s = stamp(new Date(t + 6 * 36e5)); if (!done.has(s)) list.push(s); }
const up = 'n=n+excluded.n, armed=armed+excluded.armed, verbal=verbal+excluded.verbal, gold=gold+excluded.gold';
const qd = db.prepare(`INSERT INTO dyad_month VALUES (?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET ${up}`), qf = db.prepare('INSERT OR IGNORE INTO hist_files VALUES (?)');
let i = 0, ok = 0, miss = 0, fail = 0; const t0 = Date.now();
console.log('archivos:', list.length);
await Promise.all(Array.from({ length: 10 }, async () => {
  while (i < list.length) {
    const ts = list[i++];
    try {
      const r = await fetch(`https://data.gdeltproject.org/gdeltv2/${ts}.export.CSV.zip`, { signal: AbortSignal.timeout(30000) });
      if (r.status === 404) { miss++; continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rows = parseExport(unzipSingle(Buffer.from(await r.arrayBuffer())).toString('utf8')), D = new Map();
      const add = (m, k, x, mat) => { const v = m.get(k) ?? m.set(k, [0, 0, 0, 0]).get(k); v[0]++; v[1] += mat; v[2] += x.quad === 3 ? 1 : 0; v[3] += x.gold; };
      for (const x of rows) {
        if (x.c1 && x.c2 && x.c1 !== x.c2) { const k = [x.c1, x.c2].sort().join('|'); if (keep.has(k)) add(D, k, x, x.quad === 4 ? 1 : 0); }
      }
      const m = ts.slice(0, 6);
      db.exec('BEGIN');
      for (const [k, v] of D) qd.run(m, ...k.split('|'), ...v);
      qf.run(ts); db.exec('COMMIT');
      if (++ok % 1000 === 0) console.log(ok, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    } catch (e) { fail++; if (fail < 5) console.warn(ts, e.message); }
  }
}));
console.log({ ok, miss, fail }, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
