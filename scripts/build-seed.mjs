// Guarda la base histórica en data/seed.json.gz, para que quien clone el proyecto no tenga
// que descargarla ni calcularla de nuevo.
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { openDb, SEED_TABLES } from '../server/db.mjs';
const db = openDb(), out = {};
// Los dos últimos días quedan afuera: quien clone los descarga, y con ellos los hechos del mapa.
const cut = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10).replaceAll('-', '');
const recent = { files: 'ts', country_day: 'day', dyad_day: 'day' };
for (const t of SEED_TABLES) {
  const rows = db.prepare(`SELECT * FROM ${t}${recent[t] ? ` WHERE ${recent[t]} < '${cut}'` : ''}`).all(), cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  out[t] = { cols, data: cols.map((c) => rows.map((r) => (c === 'gold' ? Math.round(r[c] * 10) / 10 : r[c]))) };
  console.log(t, rows.length, 'filas', (gzipSync(JSON.stringify(out[t])).length / 1e3).toFixed(0), 'KB');
}
const z = gzipSync(JSON.stringify(out), { level: 9 });
writeFileSync(new URL('../data/seed.json.gz', import.meta.url), z);
console.log('total', (z.length / 1e6).toFixed(2), 'MB');
