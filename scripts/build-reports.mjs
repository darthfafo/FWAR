// Genera un PDF por informe en site/informes/ con Chrome, a partir de la web ya armada por build-site.mjs.
// Las hojas miden lo que una pantalla de celular (ver @page en public/style.css).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { json } from '../server/db.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), SITE = join(ROOT, 'site'), OUT = join(SITE, 'informes');
const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!CHROME) throw new Error('No se encontró Chrome. Se puede indicar con CHROME_PATH.');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), file = normalize(join(SITE, path === '/' ? 'index.html' : path));
  if (!file.startsWith(SITE + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const profile = mkdtempSync(join(tmpdir(), 'fwar-pdf-')), chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const gone = new Promise((ok) => chrome.once('exit', ok));
const limit = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what}: tardó demasiado`)), ms); })]).finally(() => clearTimeout(t)); };

try {
  const address = await limit(new Promise((ok, no) => { let out = ''; chrome.stderr.on('data', (d) => { out += d; const m = /DevTools listening on (ws:\S+)/.exec(out); if (m) ok(m[1]); }); chrome.once('exit', () => no(new Error(`Chrome se cerró: ${out.slice(-400)}`))); }), 30e3, 'Abrir Chrome');
  const ws = new WebSocket(address), waiting = new Map(); let id = 0, session;
  await limit(new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('No se pudo conectar con Chrome')); }), 10e3, 'Conectar con Chrome');
  ws.onmessage = ({ data }) => { const m = JSON.parse(data), w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); };
  const send = (method, params = {}) => limit(new Promise((ok, no) => { const n = ++id; waiting.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, ...(session && { sessionId: session }) })); }), 60e3, method);
  const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Page.enable');
  await send('Emulation.setTimezoneOverride', { timezoneId: 'America/Argentina/Buenos_Aires' });
  // La página dibuja en tamaño de celular y con enlaces que apuntan a la web publicada.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.fwarPaper = ${JSON.stringify({ site: json('package.json').homepage })}; try { localStorage.setItem('fwar-tema', 'dark'); } catch {}` });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/#informes` });
  for (let i = 0; !(await run('typeof fwarReport === "function" && !!document.querySelector(".cover")').catch(() => false)); i++) { if (i > 150) throw new Error('La página de informes no cargó'); await new Promise((ok) => setTimeout(ok, 200)); }

  const state = JSON.parse(readFileSync(join(SITE, 'api/state.json'), 'utf8')), ids = ['', ...state.conflicts.map((c) => c.id)], done = []; let bytes = 0;
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  for (const c of ids) {
    if (!(await run(`fwarReport(${JSON.stringify(c)})`))) throw new Error(`El informe ${c || 'mundial'} salió vacío`);
    const over = await run(`(() => { const s = document.createElement('style'); s.textContent = '.cover{width:390px;height:844px;display:flex;flex-direction:column}.cbody{flex:1;padding:24px 24px 26px}.cmap{margin:0;flex:none}'; document.head.append(s); const e = document.querySelector('.cover'), n = e.scrollHeight - e.clientHeight; s.remove(); return n; })()`);
    if (over > 1) console.warn(`La portada de ${c || 'mundial'} se pasa ${over} px de la hoja`);
    const { data } = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, generateDocumentOutline: true, generateTaggedPDF: true }), file = Buffer.from(data, 'base64');
    writeFileSync(join(OUT, `${c || 'mundial'}.pdf`), file); done.push(c || 'mundial'); bytes += file.length;
  }
  // Solo si salieron todos: la página ofrece descargar los que figuran acá.
  writeFileSync(join(SITE, 'api/state.json'), JSON.stringify({ ...state, pdf: done }));
  console.log(`${done.length} informes en PDF, ${(bytes / 1e6).toFixed(1)} MB`);
  ws.close();
} finally {
  chrome.kill(); await Promise.race([gone, new Promise((ok) => setTimeout(ok, 5000))]); server.close(); server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
