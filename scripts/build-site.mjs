// Genera la versión web en site/: actualiza los datos y guarda cada consulta como archivo.
// La usa .github/workflows/web.yml para publicar en GitHub Pages.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { openDb, loadSeed, json } from '../server/db.mjs';
import { pending, ingest } from '../server/gdelt.mjs';
import { fetchNews } from '../server/news.mjs';
import { syncUcdp, getMeta, setMeta } from '../server/ucdp.mjs';
import { buildForecast, forecastKey, deathSeries } from '../server/forecast.mjs';
import { buildState, chart, toneSeries } from '../server/analysis.mjs';
import { countries } from '../server/series.mjs';
import { sea, syncSea } from '../server/maritime.mjs';
import { fireCells, indicators, netSeries, syncIndicators } from '../server/indicators.mjs';
import { FONTS, worldMap, news, events } from '../server/api.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = join(ROOT, 'site');
const db = openDb(); loadSeed(db);
const [feeds, gdelt] = await Promise.all([fetchNews(db), ingest(db, pending(db)), syncUcdp(db).catch((e) => console.warn('UCDP', e.message)), syncSea(db).catch((e) => console.warn('PortWatch', e.message)), syncIndicators(db).then((l) => l.forEach((e) => console.warn('Indicadores', e)))]);
console.log(`medios: ${feeds.filter((f) => f.ok).length} de ${feeds.length}; GDELT: ${gdelt.ok} archivos, ${gdelt.failed} sin descargar`);
// Sin noticias nuevas no se publica: queda en línea la versión anterior.
if (!feeds.some((f) => f.ok)) throw new Error('No respondió ningún medio');
const key = forecastKey(db), saved = getMeta(db, 'forecast');
if (!saved || JSON.parse(saved).key !== key) setMeta(db, 'forecast', JSON.stringify({ key, ...buildForecast(db, json('data/validation.json')) }));
const { series, ...state } = buildState(db);
if (!state.ready || !state.forecast) throw new Error('Faltan datos para armar el sitio');

rmSync(OUT, { recursive: true, force: true });
cpSync(join(ROOT, 'public'), OUT, { recursive: true });
for (const f of ['maplibre-gl.css', 'maplibre-gl.mjs', 'maplibre-gl-shared.mjs', 'maplibre-gl-worker.mjs']) cpSync(join(ROOT, 'node_modules/maplibre-gl/dist', f), join(OUT, 'vendor', f));
for (const c of countries) if (c.iso2) { const f = join(ROOT, 'node_modules/flag-icons/flags/4x3', `${c.iso2.toLowerCase()}.svg`); if (existsSync(f)) cpSync(f, join(OUT, 'flags', `${c.iso3}.svg`)); }
for (const f of FONTS) cpSync(join(ROOT, f), join(OUT, 'vendor/fonts', basename(f)));
// La versión va en la dirección de cada archivo, para que el navegador no mezcle una página nueva con código viejo.
const build = createHash('sha256').update(['index.html', 'app.js', 'style.css'].map((f) => readFileSync(join(OUT, f), 'utf8')).join('\0')).digest('hex').slice(0, 10);
writeFileSync(join(OUT, 'index.html'), readFileSync(join(OUT, 'index.html'), 'utf8').replace('<html lang="es">', `<html lang="es" data-web="${build}">`).replace('src="app.js"', `src="app.js?v=${build}"`).replace('href="style.css"', `href="style.css?v=${build}"`));
let files = 0;
const save = (name, data) => { const f = join(OUT, 'api', `${name}.json`); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(data)); files++; };
const now = Date.now(), name = (l) => l.join('_');
save('state', { ...state, build, status: { sync: { running: false, done: 0, total: 0 }, feeds, newsAt: now, gdeltAt: now, forecastAt: null, now } });
save('world', worldMap()); save('events', events(db)); save('sea', sea(db)); save('news', news(db, { limit: 2000 }));
save('log', json('data/log.json'));
const ind = indicators(db); save('indicators', ind); save('fires', fireCells(db));
for (const c of ind.net?.list ?? []) if (c.chart) save(`net/${c.iso}`, netSeries(db, c.iso));
save('deaths/WLD', deathSeries(db, ['WLD']));
for (const c of state.forecast.countries) save(`deaths/${c.iso}`, deathSeries(db, [c.iso]));
for (const p of state.alliances.pairs) save(`tone/${p.a}-${p.b}`, toneSeries(db, [[p.a, p.b]]));
for (const c of state.conflicts) {
  const d = c.measure.dyads, keys = d ? d.map((x) => x.join('-')) : c.measure.countries;
  save(`series/${name(keys)}`, chart(series, d ? 'dyad' : 'country', keys));
  if (d) save(`tone/${name(keys)}`, toneSeries(db, d));
  if (c.deaths) save(`deaths/${name(c.deaths.parts)}`, deathSeries(db, c.deaths.parts));
}
db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();
console.log(files, 'archivos de datos');
