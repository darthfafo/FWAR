import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { openDb, loadSeed, json } from './db.mjs';
import { pending, ingest } from './gdelt.mjs';
import { fetchNews } from './news.mjs';
import { FONTS, worldMap, news, events } from './api.mjs';
import { syncUcdp, getMeta } from './ucdp.mjs';
import { sea, syncSea } from './maritime.mjs';
import { country } from './series.mjs';
import { fireCells, indicators, netSeries, syncIndicators } from './indicators.mjs';
import { deathSeries, forecastKey } from './forecast.mjs';
import { buildState, chart, toneSeries } from './analysis.mjs';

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
const syncShips = () => syncSea(db);
const syncContext = async () => { for (const e of await syncIndicators(db)) console.warn('Indicadores', e); };
async function syncNews() { feeds = await fetchNews(db); if (feeds.some((f) => f.ok)) newsAt = Date.now(); rebuild(); }

// Muertes de UCDP: busca meses nuevos y vuelve a entrenar solo si algo cambió.
let training = false;
async function syncDeaths() {
  try { const n = await syncUcdp(db); if (n) console.log(`UCDP: ${n} meses nuevos`); } catch (e) { console.warn('UCDP', e.message); }
  if (!state.groups?.list.length) rebuild();
  const saved = getMeta(db, 'forecast');
  if (training || (saved && JSON.parse(saved).key === forecastKey(db))) return;
  training = true;
  try {
    await new Promise((ok, no) => { const w = new Worker(new URL('./forecast-worker.mjs', import.meta.url)); w.once('message', ok); w.once('error', no); });
    forecastAt = Date.now(); rebuild();
  } finally { training = false; }
}

const worldBody = gzipSync(JSON.stringify(worldMap()));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const api = {
  '/api/state': () => {
    const { series, ...s } = state;
    return { ...s, status: { sync, feeds, newsAt, gdeltAt, forecastAt, now: Date.now() } };
  },
  '/api/news': (q) => news(db, { conflict: q.get('conflict'), severity: Number(q.get('severity')) || 1, limit: Math.min(Number(q.get('limit')) || 80, 200) }),
  '/api/events': () => events(db),
  '/api/sea': () => sea(db),
  '/api/log': () => json('data/log.json'),
  '/api/indicators': () => indicators(db),
  '/api/fires': () => fireCells(db),
  '/api/net': (q) => netSeries(db, q.get('isos') ?? ''),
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
    const font = FONTS.find((f) => `/vendor/fonts/${f.split('/').at(-1)}` === url.pathname);
    if (font) return res.writeHead(200, { 'content-type': MIME['.woff2'], 'cache-control': 'max-age=86400' }).end(readFileSync(join(ROOT, font)));
    const vendor = url.pathname.startsWith('/vendor/'), flag = /^\/flags\/([A-Z]{3})\.svg$/.exec(url.pathname);
    const base = flag ? join(ROOT, 'node_modules/flag-icons/flags/4x3') : vendor ? join(ROOT, 'node_modules/maplibre-gl/dist') : join(ROOT, 'public');
    const rel = flag ? `${country.get(flag[1])?.iso2?.toLowerCase()}.svg` : decodeURIComponent(vendor ? url.pathname.slice(8) : url.pathname === '/' ? 'index.html' : url.pathname);
    const file = normalize(join(base, rel));
    if (!file.startsWith(base + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end('No encontrado');
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': vendor ? 'max-age=86400' : 'no-cache' });
    createReadStream(file).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
});
server.listen(PORT, HOST, () => console.log(`FWAR en http://localhost:${PORT}`));

rebuild();
const safe = (f) => () => f().catch((e) => console.error(f.name, e.message));
safe(syncNews)(); safe(syncGdelt)(); safe(syncDeaths)(); safe(syncShips)(); safe(syncContext)();
setInterval(safe(syncNews), 10 * 6e4); setInterval(safe(syncGdelt), 15 * 6e4); setInterval(safe(syncDeaths), 12 * 36e5); setInterval(safe(syncShips), 12 * 36e5); setInterval(safe(syncContext), 36e5);
