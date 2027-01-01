import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { openDb, loadSeed } from './db.mjs';
import { pending, ingest } from './gdelt.mjs';
import { fetchNews } from './news.mjs';
import { syncUcdp, getMeta } from './ucdp.mjs';
import { deathSeries, forecastKey } from './forecast.mjs';
import { buildState, chart, toneSeries } from './analysis.mjs';
import { countries } from './series.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT) || 4173;
// Por defecto solo responde a esta computadora. Con HOST=0.0.0.0 también a otros equipos de la misma red.
const HOST = process.env.HOST || '127.0.0.1';
const db = openDb();
if (loadSeed(db)) console.log('Base histórica cargada');
let state = { ready: false }, sync = { running: false, done: 0, total: 0 }, feeds = [], newsAt = null, gdeltAt = null, forecastAt = null;

const rebuild = () => { try { state = buildState(db); } catch (e) { console.error('análisis', e); } };
async function syncGdelt() {
  if (sync.running) return;
  const list = pending(db);
  sync = { running: true, done: 0, total: list.length };
  try {
    const r = await ingest(db, list, { onProgress: (p) => Object.assign(sync, p) });
    if (r.ok) gdeltAt = Date.now();
    if (r.failed) console.warn(`GDELT: ${r.failed} archivos sin descargar; se reintenta en 15 min`);
  } finally { sync.running = false; }
  rebuild();
}
async function syncNews() { feeds = await fetchNews(db); if (feeds.some((f) => f.ok)) newsAt = Date.now(); rebuild(); }

// Muertes de UCDP: busca meses nuevos y vuelve a entrenar solo si algo cambió.
let training = false;
async function syncDeaths() {
  try { const n = await syncUcdp(db); if (n) console.log(`UCDP: ${n} meses nuevos`); } catch (e) { console.warn('UCDP', e.message); }
  const saved = getMeta(db, 'forecast');
  if (training || (saved && JSON.parse(saved).key === forecastKey(db))) return;
  training = true;
  try {
    await new Promise((ok, no) => { const w = new Worker(new URL('./forecast-worker.mjs', import.meta.url)); w.once('message', ok); w.once('error', no); });
    forecastAt = Date.now(); rebuild();
  } finally { training = false; }
}

// Mapa mundial con código ISO3 en cada país.
const require = createRequire(import.meta.url);
const { feature } = require('topojson-client');
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json')));
const byNum = new Map(countries.map((c) => [c.num, c]));
const world = feature(topo, topo.objects.countries);
// Los polígonos que cruzan el antimeridiano se desenrollan (longitudes mayores a 180) para que
// no dibujen franjas de lado a lado. La Antártida rodea el polo y se omite.
const unroll = (ring) => {
  let shift = 0;
  return ring.map(([x, y], i) => {
    if (i) { const d = x - ring[i - 1][0]; if (d > 180) shift -= 360; else if (d < -180) shift += 360; }
    return [x + shift, y];
  });
};
for (const { geometry: g } of world.features) g.coordinates = g.type === 'Polygon' ? g.coordinates.map(unroll) : g.coordinates.map((p) => p.map(unroll));
// Natural Earth dibuja el control de hecho; aquí Crimea figura como ucraniana, según la
// resolución 68/262 de la Asamblea General de la ONU.
{
  const ru = world.features.find((f) => f.id === '643').geometry, ua = world.features.find((f) => f.id === '804').geometry;
  const isCrimea = ([r]) => r.every(([x, y]) => x > 32 && x < 37 && y > 44 && y < 46.5);
  const moved = ru.coordinates.filter(isCrimea);
  ru.coordinates = ru.coordinates.filter((p) => !isCrimea(p));
  ua.coordinates = [...(ua.type === 'Polygon' ? [ua.coordinates] : ua.coordinates), ...moved]; ua.type = 'MultiPolygon';
  if (!moved.length) console.warn('mapa: no se encontró el polígono de Crimea');
}
world.features = world.features.filter((f) => f.id !== '010').map((f) => {
  const c = f.properties.name === 'Kosovo' ? countries.find((x) => x.iso3 === 'XKX') : byNum.get(f.id);
  return { type: 'Feature', geometry: f.geometry, properties: { iso: c?.iso3 ?? '', name: c?.name ?? f.properties.name } };
});
const worldBody = gzipSync(JSON.stringify(world));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const api = {
  '/api/state': () => {
    const { series, ...s } = state;
    return { ...s, status: { sync, feeds, newsAt, gdeltAt, forecastAt, now: Date.now() } };
  },
  '/api/news': (q) => {
    const id = q.get('conflict'), sev = Number(q.get('severity')) || 1, lim = Math.min(Number(q.get('limit')) || 80, 200);
    const rows = id ? db.prepare(`SELECT * FROM news WHERE severity >= ? AND EXISTS (SELECT 1 FROM json_each(conflicts) WHERE value = ?) ORDER BY ts DESC LIMIT ?`).all(sev, id, lim)
      : db.prepare('SELECT * FROM news WHERE severity >= ? ORDER BY ts DESC LIMIT ?').all(sev, lim);
    return rows.map((r) => ({ ...r, conflicts: JSON.parse(r.conflicts) }));
  },
  '/api/events': () => ({ type: 'FeatureCollection', features: db.prepare(`SELECT lat, lon, place, code, a1, a2, url, ts, MAX(mentions) mentions FROM events WHERE ts > strftime('%Y%m%d%H%M%S','now','-48 hours') GROUP BY url, place`).all()
    .map(({ lat, lon, ...p }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: p })) }),
  '/api/deaths': (q) => deathSeries(db, (q.get('isos') ?? '').split(',').slice(0, 6)),
  '/api/tone': (q) => toneSeries(db, (q.get('pairs') ?? '').split(',').slice(0, 6).map((p) => p.split('-')).filter((p) => p.length === 2)),
  '/api/series': (q) => (state.series ? chart(state.series, q.get('kind') === 'dyad' ? 'dyad' : 'country', (q.get('keys') ?? '').split(',').slice(0, 6)) : []),
};

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.writeHead(405).end();
  try {
    if (url.pathname === '/api/world') return res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'max-age=86400' }).end(worldBody);
    if (Object.hasOwn(api, url.pathname)) return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(api[url.pathname](url.searchParams)));
    const vendor = url.pathname.startsWith('/vendor/');
    const base = vendor ? join(ROOT, 'node_modules/maplibre-gl/dist') : join(ROOT, 'public');
    const rel = decodeURIComponent(vendor ? url.pathname.slice(8) : url.pathname === '/' ? 'index.html' : url.pathname);
    const file = normalize(join(base, rel));
    if (!file.startsWith(base + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end('No encontrado');
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': vendor ? 'max-age=86400' : 'no-cache' });
    createReadStream(file).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
});
server.listen(PORT, HOST, () => console.log(`FWAR en http://localhost:${PORT}`));

rebuild();
const safe = (f) => () => f().catch((e) => console.error(f.name, e.message));
safe(syncNews)(); safe(syncGdelt)(); safe(syncDeaths)();
setInterval(safe(syncNews), 10 * 6e4); setInterval(safe(syncGdelt), 15 * 6e4); setInterval(safe(syncDeaths), 12 * 36e5);
