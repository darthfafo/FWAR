import * as maplibregl from './vendor/maplibre-gl.mjs';

const $ = (s, r = document) => r.querySelector(s), TITLE = document.title;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const href = (u) => (/^https?:\/\//.test(u) ? esc(u) : '#');
// En la versión web no hay servidor: cada consulta es un archivo ya generado.
const WEB = document.documentElement.hasAttribute('data-web');
const fileFor = (u) => { const [path, q] = u.split('?'), p = new URLSearchParams(q), key = p.get('isos') ?? p.get('pairs') ?? p.get('keys'); return `${path}${key ? `/${key.replaceAll(',', '_')}` : ''}.json`; };
const get = async (u) => {
  if (!WEB) return load(u);
  const l = await load(fileFor(u)); if (!u.startsWith('api/news')) return l;
  const p = new URLSearchParams(u.split('?')[1]), id = p.get('conflict');
  return l.filter((n) => n.severity >= (+p.get('severity') || 1) && (!id || n.conflicts.includes(id))).slice(0, +p.get('limit') || 80);
};
// Siempre se pregunta al servidor si hay algo más nuevo: así no se mezclan datos y código de versiones distintas.
const load = (u) => fetch(u, u.startsWith('api/') ? { cache: 'no-cache' } : undefined).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
const nf = (d = 0) => new Intl.NumberFormat('es', { useGrouping: 'always', maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (x, d = 0) => `${nf(d).format(x * 100)}\u00a0%`;
const signed = (x) => `${x > 0 ? '+' : '−'}${nf(1).format(Math.abs(x))}`;
const ago = (ts) => {
  const m = Math.round((Date.now() - ts) / 6e4);
  return m < 2 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};
const day = (d) => new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T12:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'short' });
const month = (m, o = { month: 'short', year: 'numeric' }) => new Date(`${m.slice(0, 4)}-${m.slice(4, 6)}-15T12:00Z`).toLocaleDateString('es', o).replace(' de ', ' ');
// Redondea lo que es una estimación, para no aparentar una precisión que no tiene.
const about = (x) => { const k = x < 100 ? 5 : 10 ** (Math.floor(Math.log10(x)) - 1); return nf().format(x < 10 ? Math.round(x) : Math.round(x / k) * k); };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
let dark = document.documentElement.dataset.theme === 'dark';

const KINDS = {
  guerra: { label: 'Guerra', plural: 'Guerras', short: 'Guerra', color: 'var(--war)', shape: '<circle cx="6" cy="6" r="5"/>' },
  insurgencia: { label: 'Insurgencia o violencia armada', plural: 'Insurgencias y violencia armada', short: 'Insurgencia', color: 'var(--insurgency)', shape: '<path d="M6 .8 11.6 11H.4z"/>' },
  tension: { label: 'Crisis o tensión', plural: 'Crisis y tensiones', short: 'Tensión', color: 'var(--tension)', shape: '<path d="M6 .2 11.8 6 6 11.8.2 6z"/>' },
};
const kindOf = (c) => KINDS[c.type] ?? KINDS.tension;
const mark = (c, size = 12) => `<span class="mark" style="width:${size}px;height:${size}px"><svg viewBox="0 0 12 12" width="${size}" height="${size}" aria-hidden="true" style="fill:${c.color};stroke:var(--surface);stroke-width:.8">${c.shape}</svg></span>`;

const GROUPS = {
  yihadista: { label: 'Yihadista', plural: 'Yihadistas', color: '--sideB' },
  rebelde: { label: 'Rebelde o separatista', plural: 'Rebeldes y separatistas', color: '--sideA' },
  milicia: { label: 'Milicia o fuerza aliada', plural: 'Milicias y fuerzas aliadas', color: '--c3' },
  criminal: { label: 'Crimen organizado', plural: 'Crimen organizado', color: '--ink2' },
};
const POWER = { USA: { name: 'Estados Unidos', color: '--sideA' }, CHN: { name: 'China', color: '--sideB' }, RUS: { name: 'Rusia', color: '--c3' } };
const VIA = { grupo: 'Grupo armado aliado', tropas: 'Tropas', pacto: 'Pacto de defensa', armas: 'Armas' };
const ROLE = { combate: 'Combate', tropas: 'Aporta tropas', armas: 'Da armas', apoyo: 'Apoya', blanco: 'Es atacado', mediación: 'Media' };
const INCIDENT = { proyectil: 'Proyectil', dron: 'Dron', ataque: 'Otro ataque', militar: 'Intervención militar', pirateria: 'Piratería', robo: 'Robo', sabotaje: 'Sospecha de sabotaje' };
// Recursos estratégicos. El mismo cuadrito se usa en el mapa y en el texto.
const STATUS = {
  activo: { label: 'En actividad', cls: 'ok' }, proyecto: { label: 'Sin explotar o en obra', cls: 'idle' },
  afectado: { label: 'Atacado, dañado o con menos producción', cls: 'hit' }, parado: { label: 'Parado o sin poder exportar', cls: 'hit' }, armado: { label: 'Ocupado o en manos de un grupo armado', cls: 'hit' },
};
const LEVEL = { grave: { label: 'En países con guerra o violencia grave', color: '--war' }, paso: { label: 'Sale por un paso marítimo con mucho menos tráfico', color: '--sideA' }, menor: { label: 'En países con tensión o violencia menor', color: '--mid' } };
// Trenes, ductos y cables. En su propia vista, el color dice cómo están; en los otros mapas, qué son.
const RAIL = { riesgo: { label: 'Funciona, atacado o amenazado', color: '--war', dash: false }, parado: { label: 'Parado', color: '--war', dash: true }, activo: { label: 'Funciona', color: '--sideA', dash: false }, incompleto: { label: 'En proyecto, incompleto o con poco uso', color: '--ink2', dash: true } };
const LINES = { petroleo: { label: 'Oleoducto', plural: 'Oleoductos', color: '--ink' }, gas: { label: 'Gasoducto', plural: 'Gasoductos', color: '--res' }, cables: { label: 'Cable submarino', plural: 'Cables submarinos', color: '--c3' }, trenes: { label: 'Tren de carga', plural: 'Trenes de carga', color: '--ink2' } };
const GLYPH = {
  gota: '<path d="M12 4.2c3 3.7 5 6.3 5 9a5 5 0 0 1-10 0c0-2.7 2-5.3 5-9z"/>', llama: '<path d="M12.6 3.8c.6 3.2 4.7 5 4.7 9.5a5.3 5.3 0 0 1-10.6 0c0-2.2 1.1-3.7 2.4-5 .2 1.3.8 2 1.6 2.4-.2-2.6.3-5 1.9-6.9z"/>',
  chip: '<path d="M8 8h8v8H8z"/><path d="M9.5 4.5V8M14.5 4.5V8M9.5 16v3.5M14.5 16v3.5M4.5 9.5H8M4.5 14.5H8M16 9.5h3.5M16 14.5h3.5" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  espiga: '<path d="M12 20V9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3.5c1.7 1.5 1.7 3.5 0 5-1.7-1.5-1.7-3.5 0-5zM11.4 12.5c-2.5.2-4-1.1-4.2-3.6 2.5-.2 4 1.1 4.2 3.6zM12.6 12.5c2.5.2 4-1.1 4.2-3.6-2.5-.2-4 1.1-4.2 3.6zM11.4 17.3c-2.5.2-4-1.1-4.2-3.6 2.5-.2 4 1.1 4.2 3.6zM12.6 17.3c2.5.2 4-1.1 4.2-3.6-2.5-.2-4 1.1-4.2 3.6z"/>',
  onda: '<path d="M4.5 9.5c2.5-2.5 5 2.5 7.5 0s5 2.5 7.5 0M4.5 14.5c2.5-2.5 5 2.5 7.5 0s5 2.5 7.5 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>', rayo: '<path d="M13.5 3.5 6.5 13.5h4.8l-.8 7 7-10h-4.8z"/>',
};
// Violeta: es un recurso. Punto rojo: tiene problemas. Hueco: todavía no produce.
function tileSvg(code, cls, v, size = 24) {
  const res = v('--res'), idle = cls === 'idle', ink = idle ? res : v('--onres');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26" width="${size}" height="${size}" aria-hidden="true" color="${ink}"><g transform="translate(0 2)"><rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="${idle ? v('--surface') : res}" stroke="${idle ? res : v('--surface')}" stroke-width="${idle ? 2 : 1.5}"/>${GLYPH[code] ? `<g fill="${ink}">${GLYPH[code]}</g>` : `<text x="12" y="16.4" text-anchor="middle" font-family="Avenir Next, Segoe UI, system-ui, sans-serif" font-size="12" font-weight="700" fill="${ink}">${code}</text>`}</g>${cls === 'hit' ? `<circle cx="20" cy="6" r="5.2" fill="${v('--war')}" stroke="${v('--surface')}" stroke-width="1.6"/>` : ''}</svg>`;
}
const tile = (code, cls = 'ok', size = 24) => `<span class="tile">${tileSvg(code, cls, (n) => `var(${n})`, size)}</span>`;
// Desastres y brotes: redondos, para distinguirlos de los recursos. El color es el nivel de alerta.
const HAZ = {
  EQ: { name: 'Terremoto', many: 'Terremotos', svg: '<path d="M3.5 12.5h3.2l2-5.5 3 10.5 2.6-9 1.8 4h4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' },
  TC: { name: 'Ciclón', many: 'Ciclones', svg: '<circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M6 13.5C5.3 8.5 9 5.3 15.5 5M18 10.5c.7 5-3 8.2-9.5 8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
  FL: { name: 'Inundación', many: 'Inundaciones', svg: '<path d="M6.5 11.5V9L12 5l5.5 4v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4.5 15c2.5-2 5 2 7.5 0s5 2 7.5 0M6.5 18.7c1.8-1.5 3.7 1.5 5.5 0s3.7 1.5 5.5 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
  DR: { name: 'Sequía', many: 'Sequías', svg: '<circle cx="12" cy="12" r="3.6" fill="currentColor"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.5 1.5M16.2 16.2l1.5 1.5M17.7 6.3l-1.5 1.5M7.8 16.2l-1.5 1.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },
  VO: { name: 'Erupción volcánica', many: 'Volcanes', svg: '<path d="M4.5 18.5 9.5 10h5l5 8.5z" fill="currentColor"/><path d="M12 7.5V4.5M8.5 7.5 7 5.5M15.5 7.5 17 5.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' },
  WF: { name: 'Incendio', many: 'Incendios', svg: '<path d="M12.5 3.8c.3 3.4 4.5 5 4.5 9.7a5 5 0 0 1-10 0c0-2.2 1.2-3.4 2-4.7.5 1 .9 1.7 1.7 2 0-3 .3-5 1.8-7z" fill="currentColor"/>' },
  ill: { name: 'Brote', many: 'Brotes', svg: '<path d="M12 5.5v13M5.5 12h13" stroke="currentColor" stroke-width="4.4"/>' },
};
const ALERTS = [['--ink2', '--surface', 'alerta verde o sin graduar'], ['--insurgency', '', 'alerta naranja'], ['--war', '', 'alerta roja']];
const hazSvg = (k, level, v, size = 24) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" color="${level === 0 ? v('--surface') : level === 1 ? '#191919' : '#ffffff'}"><circle cx="12" cy="12" r="11" fill="${v(ALERTS[level][0])}" stroke="${v('--surface')}" stroke-width="1.5"/><g transform="translate(2.2 2.2) scale(.82)">${HAZ[k].svg}</g></svg>`;
const hazMark = (k, level, size = 24) => `<span class="tile">${hazSvg(k, level, (n) => `var(${n})`, size)}</span>`;
const fireSvg = (v, size = 24) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="M13 1.6c.9 4.6 7 7.2 7 13.3a8 8 0 0 1-16 0c0-3.2 1.7-5.4 3.6-7.3.3 1.9 1.1 2.9 2.3 3.5-.2-3.9.5-7.1 3.1-9.5z" fill="${v('--war')}" stroke="${v('--surface')}" stroke-width="1.5" stroke-linejoin="round"/><path d="M12.2 12.4c.4 1.9 2.8 2.7 2.8 5a3 3 0 0 1-6 0c0-2.2 1.9-3 3.2-5z" fill="#ffd9a0"/></svg>`;
const fireMark = (size = 24) => `<span class="tile">${fireSvg((n) => `var(${n})`, size)}</span>`;
const hazList = () => [...(IND?.haz ?? []), ...(IND?.ill ?? []).map((x, i) => ({ ...x, id: `ill${i}`, k: 'ill', level: 0, to: x.t }))];
const namesOf = (isos, max = 2) => { const l = isos.map(countryName); return l.length <= max + 1 ? l.join(', ').replace(/, ([^,]*)$/, ' y $1') : `${l.slice(0, max).join(', ')} y ${l.length - max} países más`; };
const hazName = (h, short) => `${h.k === 'ill' ? h.name : h.k === 'TC' && h.name ? `Ciclón ${h.name[0]}${h.name.slice(1).toLowerCase()}` : HAZ[h.k].name}${short ? '' : h.isos.length ? `: ${namesOf(h.isos)}` : h.where ? `: ${h.where}` : ' en alta mar'}`;
const hazInfo = (h) => [h.level ? `Alerta ${h.level === 2 ? 'roja' : 'naranja'}` : '', h.dead ? `al menos ${nf().format(h.dead)} ${h.dead === 1 ? 'muerte informada' : 'muertes informadas'}` : '', h.k === 'EQ' ? `magnitud ${nf(1).format(h.n)}` : h.k === 'TC' ? `vientos de hasta ${nf().format(h.n)} km/h` : h.k === 'DR' ? `unos ${big(h.n)} ${h.n >= 1e6 ? 'de ' : ''}km² de campo afectados` : h.k === 'WF' ? `${nf().format(h.n)} hectáreas` : '', h.k === 'ill' ? `aviso de la OMS del ${isoDay(h.t)}` : h.from === h.to || h.k === 'EQ' ? isoDay(h.to) : h.k === 'DR' ? `desde ${new Date(`${h.from}T12:00Z`).toLocaleDateString('es', { month: 'long', year: 'numeric' })}` : `del ${isoDay(h.from)} al ${isoDay(h.to)}`].filter(Boolean).join(' · ').replace(/^./, (c) => c.toUpperCase());
const hazAt = (h) => h.at ?? (h.isos[0] && center(h.isos[0]));
// Bases militares: el color dice de quién es, la forma de qué tipo y el relleno cuánto control hay.
const BKIND = { mar: 'Naval', aire: 'Aérea', tierra: 'Terrestre', radar: 'Radar o comunicaciones' };
const BUSE = { base: 'presencia permanente', acceso: 'acceso o rotación', puerto: 'Puerto construido u operado por empresas chinas' };
const BSTATE = { activa: '', atacada: 'Atacada en 2026', acordada: 'Acordada, todavía sin abrir', obra: 'En obra', cambio: 'Su futuro se negocia' };
const BSHAPE = { mar: '<circle cx="12" cy="12" r="7"/>', aire: '<path d="M12 4 20 18.5H4z"/>', tierra: '<path d="M5.5 5.5h13v13h-13z"/>', radar: '<path d="m12 3.5 8.5 8.5-8.5 8.5L3.5 12z"/>' };
function baseSvg(col, kind, use, hit, v, size = 24) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><g stroke="${v('--surface')}" stroke-width="5.4" stroke-linejoin="round">${BSHAPE[kind]}</g><g fill="${use === 'base' ? col : v('--surface')}" stroke="${col}" stroke-width="2.4" stroke-linejoin="round">${BSHAPE[kind]}</g>${use === 'puerto' ? `<circle cx="12" cy="12" r="3" fill="${col}"/>` : ''}${hit ? `<circle cx="19" cy="5" r="4" fill="${v('--war')}" stroke="${v('--surface')}" stroke-width="1.4"/>` : ''}</svg>`;
}
// En la ficha de un conflicto las bases llevan el color del bando de su dueño, como el resto del mapa; gris si no toma partido.
const sideOf = (iso, c) => { const on = (...l) => l.flat().some((x) => x.iso === iso); return on(c.a) ? '--sideA' : on(c.b) ? '--sideB' : on(c.backA, c.context.a) ? '--sideA' : on(c.backB, c.context.b) ? '--sideB' : '--ink2'; };
const baseTint = (power) => { const c = view.tab === 'conflictos' && S.conflicts.find((x) => x.id === view.id); return c ? sideOf(power, c) : POWER[power].color; };
const baseKey = (b, tint = baseTint(b.power)) => `base-${tint}-${b.kind}-${b.use}-${b.status === 'atacada' ? 1 : 0}`;
const baseMark = (power, kind, use, hit = false, size = 24) => `<span class="tile">${baseSvg(`var(${power ? baseTint(power) : '--ink2'})`, kind, use, hit, (n) => `var(${n})`, size)}</span>`;
const base = (id) => S?.spheres?.bases.bases.find((b) => b.id === id);
const resType = (id) => S.resources.types.find((t) => t.id === id);
const site = (id) => S?.resources?.sites.find((s) => s.id === id);
const ofType = (s, id) => s.type === id || !!s.also?.includes(id);
const clsOf = (s) => STATUS[s.status].cls;
const signText = ([k, x]) => ({ pacto: `pacto de defensa (${esc(x)})`, tropas: 'tropas o bases', armas: `${x} % de sus armas importadas`, comercio: x ? `mayor comercio (${nf(x < 10 ? 1 : 0).format(x)} mil millones de dólares)` : 'mayor comercio', votos: `coincide en el ${x} % de las votaciones divididas de la ONU, bastante más que el país típico`, deuda: `acreedores de ese país tienen el ${x} % de su deuda pública externa`, control: esc(x) })[k];
// Nombres de acreedores: un código de país o el nombre de un organismo.
const lender = (k) => (/^[A-Z]{3}$/.test(k) ? countryName(k) : k);
const lenders = (d) => d.top.map(([k, p]) => `${esc(lender(k))}\u00a0${p}\u00a0%`).join(', ');
const sameVote = (v) => S.spheres.powers.map((p, i) => [p, v[i]]).filter(([, x]) => x !== null).sort((a, b) => b[1] - a[1]).map(([p, x]) => `${esc(POWER[p].name)}\u00a0${x}\u00a0%`).join(', ');
const isoDay = (d) => new Date(`${d}T12:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'short' });
const ext = (u, t) => `<a href="${href(u)}" target="_blank" rel="noopener noreferrer">${t}</a>`;

const CAMEO = { 18: 'Agresión', 180: 'Uso de la fuerza', 181: 'Secuestro o toma de rehenes', 182: 'Agresión física', 183: 'Atentado con explosivos', 184: 'Uso de escudos humanos', 185: 'Intento de asesinato', 186: 'Asesinato',
  19: 'Combate', 190: 'Uso de fuerza militar', 191: 'Bloqueo o restricción de movimiento', 192: 'Ocupación de territorio', 193: 'Combate con armas ligeras', 194: 'Artillería o tanques', 195: 'Ataque aéreo', 196: 'Violación de un alto el fuego',
  20: 'Violencia masiva', 200: 'Violencia masiva', 201: 'Expulsión masiva', 202: 'Matanza', 203: 'Limpieza étnica', 204: 'Armas de destrucción masiva' };
const cameo = (c) => CAMEO[c.slice(0, 3)] ?? CAMEO[c.slice(0, 2)] ?? 'Hecho violento';

let S = null, SEA = null, IND = null, LOG = null, map = null, mapReady = false, view = { tab: 'conflictos', id: null, sub: null };
const ui = { kind: '', sort: 'deaths', below: false, calm: '', span: 'meses', country: null, actor: 'USA', newsConflict: '', newsSev: '1', pair: null, bloc: null, list: '', gkind: '', amode: 'vinculos', sphere: '', strait: null, rail: null, supply: null, ikind: '', site: null, base: null, bpow: '', bkind: '', rstate: '', ind: null, netc: 'IRN', mil: '', food: '', infl: '', hkind: '', haz: null, fire: null, ground: '' };
try { ui.ground = localStorage.getItem('fondo') ?? ''; } catch { /* sin permiso para guardar */ }
const small = matchMedia('(max-width: 860px)');
const pins = new Map();
let world = null;

/* ---------- Mapa ---------- */
// Con el mapa alejado (menos de FAR) se dibuja menos: recursos como puntos, círculos chicos y solo los carteles que importan.
const FAR = 2.6;
// La NASA tarda unas horas en completar la vuelta al mundo: se pide el día que seguro está entero.
const SATDAY = new Date(Date.now() - 30 * 36e5).toISOString().slice(0, 10);
// Donde el sol está muy bajo la NASA no publica imagen y deja negro puro: se pinta de gris para que no parezca un error.
// Se mira de a bloques de 8 × 8 (los del JPEG) y lejos del trópico, así el mar oscuro no se confunde con la falta de luz.
const noLight = () => (dark ? '#414746' : '#a3aaa7');
async function dayTile({ url }, { signal }) {
  const r = await fetch(url.replace('dia://', 'https://'), { signal }); if (!r.ok) throw new Error(`NASA GIBS: HTTP ${r.status}`);
  const img = await createImageBitmap(await r.blob()), [z, y] = url.match(/(\d+)\/(\d+)\/\d+\.jpeg$/).slice(1).map(Number);
  const N = img.width, lat = (t) => Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + t)) / 2 ** z))) * 180 / Math.PI;
  if (Math.max(Math.abs(lat(0)), Math.abs(lat(1))) < 45) return { data: img };
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, N, N), d = px.data, B = N / 8, top = (x, yy) => { const i = (yy * N + x) * 4; return Math.max(d[i], d[i + 1], d[i + 2]); }, empty = new Uint8Array(B * B);
  for (let b = 0; b < B * B; b++) {
    const bx = (b % B) * 8, by = Math.floor(b / B) * 8; if (Math.abs(lat((by + 4) / N)) < 45) continue;
    empty[b] = 1; for (let k = 0; k < 64 && empty[b]; k++) if (top(bx + (k % 8), by + (k >> 3)) > 10) empty[b] = 0;
  }
  if (!empty.includes(1)) return { data: img };
  const near = (bx, by) => { for (let j = Math.max(0, by - 1); j <= Math.min(B - 1, by + 1); j++) for (let i = Math.max(0, bx - 1); i <= Math.min(B - 1, bx + 1); i++) if (empty[j * B + i]) return true; return false; };
  const [R, G, L] = noLight().match(/\w\w/g).map((h) => parseInt(h, 16));
  for (let b = 0; b < B * B; b++) { const bx = b % B, by = Math.floor(b / B); if (!near(bx, by)) continue;
    for (let k = 0; k < 64; k++) { const x = bx * 8 + (k % 8), yy = by * 8 + (k >> 3); if (top(x, yy) <= 40) { const i = (yy * N + x) * 4; d[i] = R; d[i + 1] = G; d[i + 2] = L; } } }
  g.putImageData(px, 0, 0); return { data: await createImageBitmap(cv) };
}
// Dónde va el cartel: la imagen se corta cuando el sol queda a unos 10° del horizonte, y eso cambia con la época del año.
const darkSpots = () => {
  const t = new Date(SATDAY), sun = -23.44 * Math.cos((2 * Math.PI * ((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 11)) / 365.25), out = [];
  for (const [side, from] of [[1, 80 + sun], [-1, 77 - sun]]) for (let l = from + 4; l < 82; l += 5) for (let x = -170; x < 180; x += 20) out.push(point([x, side * l], { rank: Math.abs(l - 70) }));
  return out;
};
const grow = (near, k = 0.5) => ['interpolate', ['linear'], ['zoom'], 1, ['*', near, k], 4, near];
const HOT = ['rail-hit', 'haz', 'fire', 'bases', 'res-dot', 'res', 'ev-cluster', 'ev-point', 'incidents', 'straits', 'armed'];
async function initMap(camera) {
  const id = dark ? 'dark' : 'positron';
  let style = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#0f1111' : '#e6e9e8' } }] };
  try { style = await load(`https://tiles.openfreemap.org/styles/${id}`); } catch { /* sin conexión al mapa base: quedan los países */ }
  for (const l of style.layers) if (l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name'))
    l.layout['text-field'] = ['coalesce', ['get', 'name:es'], ['get', 'name:latin'], ['get', 'name']];
  if (dark) for (const l of style.layers) {
    if (l.type === 'background') l.paint = { 'background-color': '#232625' };
    if (l.id === 'water') l.paint = { ...l.paint, 'fill-color': '#121517' };
    if (l.type === 'symbol' && /place|country|state|city/.test(l.id)) l.paint = { ...l.paint, 'text-color': '#b4b9b7', 'text-halo-color': '#191919', 'text-halo-width': 1 };
  }
  for (const l of style.layers) if (/state|region|province/.test(l.id) && l.type === 'symbol') l.minzoom = Math.max(l.minzoom ?? 0, 5.5);
  map = new maplibregl.Map({ container: 'map', style, ...(camera ?? (small.matches ? { center: [30, 22], zoom: 0.7 } : { bounds: WORLD, fitBoundsOptions: { padding: { top: 54, bottom: 8, left: 8, right: 8 } } })), minZoom: 0.4, attributionControl: { compact: true }, locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar', 'Map.Title': 'Mapa', 'Popup.Close': 'Cerrar', 'AttributionControl.ToggleAttribution': 'Ver atribución' } });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.dragRotate.disable(); map.touchZoomRotate.disableRotation();
  await new Promise((r) => map.once('style.load', r));
  map.once('idle', () => $('#map .maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  const firstLabel = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  // Dos vistas satelitales: un mosaico anual sin nubes, nítido, y la imagen de ayer, con nubes y humo pero mucho más gruesa.
  maplibregl.addProtocol('dia', dayTile);
  const sat = { clear: { tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg'], maxzoom: 14, attribution: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> de EOX IT Services GmbH (contiene datos Copernicus Sentinel modificados de 2025)' },
    day: { tiles: [`dia://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${SATDAY}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg`], maxzoom: 9, attribution: '<a href="https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api" target="_blank" rel="noopener">NASA GIBS</a>' } };
  for (const [k, s] of Object.entries(sat)) { map.addSource(`sat-${k}`, { type: 'raster', tileSize: 256, ...s }); map.addLayer({ id: `sat-${k}`, type: 'raster', source: `sat-${k}`, layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } }, firstLabel); }
  map.addSource('dark', { type: 'geojson', data: fc(darkSpots()) });
  if (style.glyphs) map.addLayer({ id: 'dark', type: 'symbol', source: 'dark', layout: { visibility: 'none', 'text-field': 'Sin luz suficiente', 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 0, 11, 4, 14], 'text-padding': small.matches ? 24 : 60, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': dark ? '#efefef' : '#191919', 'text-halo-color': noLight(), 'text-halo-width': 2 } }, firstLabel);
  world ??= await get('api/world');
  map.addSource('world', { type: 'geojson', data: world });
  map.addLayer({ id: 'heat', type: 'fill', source: 'world', paint: { 'fill-color': 'transparent', 'fill-opacity': 0 } }, firstLabel);
  map.addLayer({ id: 'borders', type: 'line', source: 'world', paint: { 'line-color': dark ? '#4a4e4d' : '#b3b8b6', 'line-width': 0.6 } }, firstLabel);
  map.addSource('events', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 34, clusterMaxZoom: 8 });
  const ink = dark ? '#efefef' : '#191919', bg = dark ? '#191919' : '#ffffff', empty = { type: 'FeatureCollection', features: [] };
  for (const id of ['room', 'gps', 'routes', 'rail', 'rail-names', 'links', 'straits', 'incidents', 'armed', 'res', 'bases', 'haz', 'fire', 'fire-cells', 'pearls']) map.addSource(id, { type: 'geojson', data: empty });
  map.addLayer({ id: 'gps', type: 'fill', source: 'gps', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'o'] } }, firstLabel);
  map.addLayer({ id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ink, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.22, 3, 0.5], 'line-width': 1.5, 'line-dasharray': [1, 2.2] } });
  // Trenes, ductos y cables: línea llena si funciona, cortada si está parado o incompleto. La capa invisible da lugar para tocarlas.
  map.addLayer({ id: 'rail-case', type: 'line', source: 'rail', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': bg, 'line-opacity': 0.75, 'line-width': grow(['+', ['get', 'w'], 2.4], 0.6) } });
  for (const [id, dash] of [['rail', false], ['rail-dash', true]]) map.addLayer({ id, type: 'line', source: 'rail', filter: ['==', ['get', 'dash'], dash], layout: { 'line-cap': dash ? 'butt' : 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': grow(['get', 'w'], 0.65), ...(dash ? { 'line-dasharray': [2, 1.2] } : {}) } });
  map.addLayer({ id: 'rail-hit', type: 'line', source: 'rail', paint: { 'line-width': small.matches ? 18 : 14, 'line-opacity': 0 } });
  map.addLayer({ id: 'links', type: 'line', source: 'links', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': 0.85 } });
  map.addLayer({ id: 'straits', type: 'circle', source: 'straits', paint: { 'circle-color': ['get', 'color'], 'circle-opacity': 0.5, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': grow(['case', ['get', 'sel'], 5, 2.5], 0.6), 'circle-radius': grow(['interpolate', ['linear'], ['sqrt', ['get', 'base']], 1, 5, 16, 20], 0.42) } });
  const css0 = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), amber = css0('--tension');
  map.addLayer({ id: 'pearls', type: 'line', source: 'pearls', layout: { 'line-join': 'round' }, paint: { 'line-color': css0('--sideB'), 'line-width': 2, 'line-opacity': 0.75, 'line-dasharray': [2.5, 2] } });
  map.addLayer({ id: 'incidents', type: 'circle', source: 'incidents', paint: { 'circle-color': amber, 'circle-stroke-color': '#191919', 'circle-stroke-width': 1.2, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 2, 6, 8] } });
  // Cada paso lleva su nombre y el cambio; si no entran todos, quedan los más afectados.
  if (style.glyphs) map.addLayer({ id: 'strait-labels', type: 'symbol', source: 'straits', layout: { 'text-field': ['step', ['zoom'], ['get', 'far'], FAR, ['format', ['get', 'name'], { 'font-scale': 0.92 }, '\n', {}, ['get', 'text'], {}]], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 0, 11, 4, 14], 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.5, 'text-justify': 'auto', 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': ink, 'text-halo-color': bg, 'text-halo-width': 1.8 } });
  if (style.glyphs) map.addLayer({ id: 'rail-names', type: 'symbol', source: 'rail-names', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 0, 11, 4, 14], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.7, 'text-max-width': 9, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': ink, 'text-halo-color': bg, 'text-halo-width': 1.8 } });
  map.addLayer({ id: 'armed', type: 'circle', source: 'armed', paint: { 'circle-color': ['case', ['get', 'sel'], ink, ['get', 'color']], 'circle-stroke-color': bg, 'circle-stroke-width': 1.5, 'circle-radius': ['case', ['get', 'sel'], 8, 5.5] } });
  map.addLayer({ id: 'ev-cluster', type: 'circle', source: 'events', filter: ['has', 'point_count'], paint: { 'circle-color': ink, 'circle-opacity': 0.28, 'circle-stroke-color': bg, 'circle-stroke-width': 1, 'circle-radius': grow(['interpolate', ['linear'], ['sqrt', ['get', 'point_count']], 1, 5, 20, 24], 0.4) } });
  map.addLayer({ id: 'ev-point', type: 'circle', source: 'events', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ink, 'circle-opacity': 0.7, 'circle-radius': grow(4, 0.5), 'circle-stroke-color': bg, 'circle-stroke-width': 1.5 } });
  map.addLayer({ id: 'res-dot', type: 'circle', source: 'res', maxzoom: FAR, paint: { 'circle-color': ['case', ['get', 'idle'], bg, ['get', 'color']], 'circle-radius': 2.8, 'circle-stroke-color': ['case', ['get', 'hit'], css0('--war'), ['get', 'idle'], ['get', 'color'], bg], 'circle-stroke-width': ['case', ['any', ['get', 'hit'], ['get', 'idle']], 1.6, 1] } });
  map.addLayer({ id: 'res', type: 'symbol', source: 'res', layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 0, ['case', ['get', 'sel'], 0.9, 0.55], 3, ['case', ['get', 'sel'], 1.15, 0.8], 6, ['case', ['get', 'sel'], 1.3, 1]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'],
    ...(style.glyphs ? { 'text-field': ['step', ['zoom'], '', 3.8, ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.3, 'text-justify': 'auto', 'text-optional': true, 'text-max-width': 9 } : {}) }, paint: { 'text-color': ink, 'text-halo-color': bg, 'text-halo-width': 1.6 } });
  map.addLayer({ id: 'bases', type: 'symbol', source: 'bases', layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 0, ['case', ['get', 'sel'], 0.95, 0.5], 3, ['case', ['get', 'sel'], 1.2, 0.72], 6, ['case', ['get', 'sel'], 1.35, 1]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'],
    ...(style.glyphs ? { 'text-field': ['step', ['zoom'], '', 3.8, ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.1, 'text-justify': 'auto', 'text-optional': true, 'text-max-width': 9 } : {}) }, paint: { 'text-color': ink, 'text-halo-color': bg, 'text-halo-width': 1.6 } });
  map.addLayer({ id: 'fire-cells', type: 'circle', source: 'fire-cells', paint: { 'circle-color': css0('--insurgency'), 'circle-opacity': 0.38, 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 0, ['+', 0.5, ['*', 0.16, ['sqrt', ['get', 'n']]]], 6, ['+', 2.5, ['*', 1.3, ['sqrt', ['get', 'n']]]]] } });
  // La llama va corrida hacia arriba: abajo suele estar el ícono del recurso o de la base.
  map.addLayer({ id: 'fire', type: 'symbol', source: 'fire', layout: { 'icon-image': 'fire-mark', 'icon-offset': [-9, -12], 'icon-size': ['interpolate', ['linear'], ['zoom'], 0, ['case', ['get', 'sel'], 1, 0.68], 4, ['case', ['get', 'sel'], 1.3, 0.95]], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'haz', type: 'symbol', source: 'haz', layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 0, ['case', ['get', 'sel'], 1, 0.62], 4, ['case', ['get', 'sel'], 1.3, 0.95]], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'] } });
  // Lugar reservado bajo cada marcador: los carteles del mapa lo esquivan.
  map.addImage('room', { width: 24, height: 24, data: new Uint8Array(24 * 24 * 4) });
  map.addLayer({ id: 'room', type: 'symbol', source: 'room', layout: { 'icon-image': 'room', 'icon-allow-overlap': true } });
  for (const l of ['res', 'res-dot']) map.on('click', l, (e) => !map.queryRenderedFeatures(e.point, { layers: ['haz', 'fire'] }).length && sitePopup(e.features[0].geometry.coordinates, e.features));
  map.on('click', 'haz', (e) => hazPopup(e.features));
  map.on('click', 'fire', (e) => !map.queryRenderedFeatures(e.point, { layers: ['haz'] }).length && firePopup(e.features));
  map.on('click', 'bases', (e) => !map.queryRenderedFeatures(e.point, { layers: ['haz', 'fire'] }).length && !map.queryRenderedFeatures(e.point, { layers: ['res', 'res-dot'] }).length && basePopup(e.features));
  map.on('click', 'ev-cluster', async (e) => {
    if (under(e)) return;
    const f = e.features[0], src = map.getSource('events');
    // Varias notas sobre un mismo lugar no se separan al acercarse: se listan.
    const leaves = await src.getClusterLeaves(f.properties.cluster_id, 30, 0);
    const spots = new Set(leaves.map((l) => l.geometry.coordinates.join()));
    if (spots.size === 1) return popup(f.geometry.coordinates, leaves);
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(Math.max(await src.getClusterExpansionZoom(f.properties.cluster_id), map.getZoom() + 1.5), 12) });
  });
  const under = (e) => map.queryRenderedFeatures(e.point, { layers: ['res', 'res-dot', 'bases', 'haz', 'fire'] }).length > 0;
  map.on('click', 'ev-point', (e) => !under(e) && popup(e.features[0].geometry.coordinates, e.features));
  map.on('click', 'incidents', (e) => !under(e) && incidentPopup(e.features));
  map.on('click', 'straits', (e) => { if (map.queryRenderedFeatures(e.point, { layers: ['incidents', 'res', 'res-dot', 'bases', 'haz', 'fire'] }).length) return; const { id } = e.features[0].properties; if (view.tab !== 'mar') { ui.strait = id; go('mar'); } else if (ui.strait !== id) openStrait(id); });
  map.on('click', 'armed', (e) => !under(e) && go('conflictos', 'actores', e.features[0].properties.id));
  map.on('click', 'rail-hit', (e) => { if (map.queryRenderedFeatures(e.point, { layers: HOT.filter((l) => l !== 'rail-hit') }).length) return; const { id, kind } = e.features[0].properties; if (view.tab !== 'mar') { ui.rail = id; go('mar', kind); } else if (ui.rail !== id) openRail(id); });
  for (const l of HOT) {
    map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
  }
  map.on('click', (e) => {
    if (map.queryRenderedFeatures(e.point, { layers: HOT }).length) return;
    const f = map.queryRenderedFeatures(e.point, { layers: ['heat'] })[0]; if (!f?.properties.iso) return;
    if (view.tab === 'alianzas' && ui.amode === 'vinculos') { ui.actor = f.properties.iso; ui.pair = null; render(true); }
    else if (view.tab === 'alianzas' && ui.amode === 'esferas') spherePopup(e.lngLat, f.properties);
    else countryPopup(e.lngLat, f.properties);
  });
  const zoomed = () => { const z = map.getZoom(); $('#map').classList.toggle('zoomed', z > 3.4); $('.mapwrap').classList.toggle('far', z < FAR); };
  map.on('zoom', zoomed); zoomed();
  mapReady = true;
  await Promise.all([loadEvents(), loadSea()]); paint(); if (view.id && !camera) focusConflict(view.id);
}
function popup(at, feats) {
  const p0 = feats[0].properties;
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(at).setHTML(`<b>${esc(p0.place.split(',')[0])}</b><ul class="news">${feats.slice(0, 5).map(({ properties: p }) =>
    `<li><a href="${href(p.url)}" target="_blank" rel="noopener noreferrer">${esc(cameo(p.code))}</a><small>${esc(host(p.url))}</small></li>`).join('')}</ul><small class="note">Clasificación automática de GDELT: conviene abrir la nota.</small>`).addTo(map);
}
function countryPopup(at, { iso, name }) {
  if (!S?.ready) return;
  const d = S.forecast?.countries.find((c) => c.iso === iso), f = S.conflicts.filter((c) => c.theatre.includes(iso));
  new maplibregl.Popup({ maxWidth: '280px' }).setLngLat(at).setHTML(`<b>${iso ? flag(iso) : ''}${esc(name)}</b><p>${d?.last12 ? `${nf().format(d.last12)} muertes en 12 meses` : 'Sin muertes registradas en 12 meses'}</p>${d ? `<p>Próximos 3 meses: ${d.mid < 5 ? 'pocas o ninguna' : `unas ${about(d.mid)}`}</p>` : ''}${output([iso], 3)}${indLines(iso)}
    ${f.map((c) => `<p><button type="button" class="link" data-go="conflictos/${c.id}">${esc(c.name)}</button></p>`).join('')}`).addTo(map);
}
const satLink = (at) => `<p class="maphint"><button type="button" class="link" data-sat="${at}">Ver desde el satélite</button></p>`;
const siteFacts = (s) => `<p>${esc(s.note)}</p><small>${ext(s.src, esc(host(s.src)))}${s.approx ? ' · ubicación aproximada' : ''}</small>${satLink(s.at)}`;
const siteKind = (s) => [s.type, ...(s.also ?? [])].map((k) => resType(k).name).join(' y ');
function sitePopup(at, feats) {
  const ids = [...new Set(feats.map((f) => f.properties.id))].slice(0, 3);
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(at).setHTML(ids.map(site).filter(Boolean).map((s) => `<div class="sitebox"><b>${esc(s.name)}</b><small>${esc(siteKind(s))} · ${esc(s.country)}</small><p class="st">${tile(resType(s.type).code, clsOf(s), 20)} ${STATUS[s.status].label}</p>${siteFacts(s)}
    <p>${s.conflicts.filter((id) => id !== view.id).map((id) => `<button type="button" class="link" data-go="conflictos/${id}">${esc(S.conflicts.find((c) => c.id === id).name)}</button>`).join('<br>')}</p></div>`).join('')).addTo(map);
}
function incidentPopup(feats) {
  const l = feats.slice(0, 5).map(({ properties: p }) => `<li><b>${esc(p.ship)}</b><br>${esc(p.place)}. ${esc(p.result)}.<small>${isoDay(p.date)} · <a href="${href(p.src)}" target="_blank" rel="noopener noreferrer">Fuente</a></small></li>`);
  new maplibregl.Popup({ maxWidth: '290px' }).setLngLat(feats[0].geometry.coordinates).setHTML(`<ul class="news">${l.join('')}</ul>`).addTo(map);
}
const baseType = (b) => (b.use === 'puerto' ? BUSE.puerto : `${BKIND[b.kind]}, ${BUSE[b.use]}`);
const baseFacts = (b) => `<p>${esc(b.note)}</p><small>${ext(b.src, esc(host(b.src)))} · ubicación aproximada</small>${satLink(b.at)}`;
function hazPopup(feats) {
  const l = [...new Set(feats.map((f) => f.properties.id))].slice(0, 4).map((id) => hazList().find((h) => h.id === id)).filter(Boolean); if (!l.length) return;
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(hazAt(l[0])).setHTML(l.map((h) => `<div class="sitebox"><b>${esc(hazName(h))}</b><p>${esc(hazInfo(h))}</p><small>${ext(h.url, h.k === 'ill' ? 'OMS' : 'GDACS')}</small>${hazFiles(h).map((c) => `<p><button type="button" class="link" data-go="conflictos/${c.id}">${esc(c.name)}</button></p>`).join('')}</div>`).join('')).addTo(map);
}
// Focos de calor: qué sitio tienen cerca y cuándo se vieron.
const FWHY = { recurso: 'Recurso estratégico', base: 'Base militar', hecho: 'Hecho violento informado cerca' };
const fireDays = (f) => { const d = f.days.map(isoDay); return d.length === 1 ? `el ${d[0]}` : `${d.length} días, el último el ${d.at(-1)}`; };
const fireInfo = (f) => `${FWHY[f.why]} · fuego ${fireDays(f)}`;
function firePopup(feats) {
  const l = [...new Set(feats.map((f) => f.properties.id))].slice(0, 3).map((id) => IND.fire.spots.find((f) => f.id === id)).filter(Boolean); if (!l.length) return;
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(l[0].at).setHTML(l.map((f) => `<div class="sitebox"><b>${esc(f.name)}, ${esc(countryName(f.iso))}</b><p>${fireInfo(f)}. ${f.n === 1 ? 'Un foco' : `${f.n} focos`} a menos de ${f.why === 'hecho' ? 10 : 5} km.</p><p>No se sabe la causa: puede ser un ataque, un accidente o una quema.</p>${f.url ? `<small>${ext(f.url, `Noticia: ${esc(host(f.url))}`)}</small>` : ''}${satLink(f.at)}${S.conflicts.filter((c) => c.id !== view.id && c.type !== 'tension' && nearFire(c).includes(f)).slice(0, 2).map((c) => `<p><button type="button" class="link" data-go="conflictos/${c.id}">${esc(c.name)}</button></p>`).join('')}</div>`).join('')).addTo(map);
}
const nearFire = (c) => (IND?.fire?.spots ?? []).filter((f) => c.theatre.includes(f.iso) && f.at[0] >= c.bbox[0] - 1 && f.at[0] <= c.bbox[2] + 1 && f.at[1] >= c.bbox[1] - 1 && f.at[1] <= c.bbox[3] + 1);
let FIRES = null, firesAt = 0;
// La nube de focos pesa más que el resto: se pide recién cuando se va a mostrar.
function loadFires() {
  if (Date.now() - firesAt < 18e5) return; firesAt = Date.now();
  get('api/fires').then((l) => { FIRES = fc(l.map(([x, y, n]) => point([x, y], { n }))); paint(); }).catch(() => { firesAt = 0; });
}
const hazFiles = (h) => S.conflicts.filter((c) => c.id !== view.id && c.type !== 'tension' && h.isos.some((i) => c.theatre.includes(i))).slice(0, 3);
function basePopup(feats) {
  const l = [...new Set(feats.map((f) => f.properties.id))].slice(0, 3).map(base);
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(l[0].at).setHTML(l.map((b) => `<div class="sitebox"><b>${esc(b.name)}</b><small>${esc(POWER[b.power].name)}${b.iso === null ? ' en islas en disputa' : b.iso !== b.power ? ` en ${esc(countryName(b.iso))}` : ''}</small><p class="st">${baseMark(b.power, b.kind, b.use, b.status === 'atacada', 20)} ${baseType(b)}</p>${BSTATE[b.status] ? `<p><b>${BSTATE[b.status]}</b></p>` : ''}${baseFacts(b)}
    <p>${b.conflicts.filter((id) => id !== view.id).map((id) => `<button type="button" class="link" data-go="conflictos/${id}">${esc(S.conflicts.find((c) => c.id === id).name)}</button>`).join('<br>')}</p></div>`).join('')).addTo(map);
}
function spherePopup(at, { iso, name }) {
  const P = S.spheres, c = P.countries.find((x) => x.iso === iso), r = P.regional.find((x) => x.iso === ui.sphere), t = r?.ties.find((x) => x.iso === iso);
  const v = P.votes.countries[iso], d = P.debt.countries[iso], more = `${v ? `<p class="note">Coincidencia al votar en la ONU: ${sameVote(v)}.</p>` : ''}${d ? `<p class="note">Le debe sobre todo a: ${lenders(d)}.</p>` : ''}${P.powers.includes(iso) ? '' : basesIn(iso)}`;
  const body = r ? (t ? `<p>${VIA[t.via]}: ${esc(t.note)}</p>` : `<p>Sin influencia registrada de ${esc(r.name)}.</p>`)
    : P.powers.includes(iso) ? '<p>Una de las tres potencias comparadas.</p>' : !c ? more || '<p>No hay datos suficientes.</p>'
    : `<p>${c.lead ? `Predomina ${esc(POWER[c.lead].name)}` : 'Disputado: empate de señales'}</p><ul class="signs">${P.powers.filter((p) => c.signs[p]).map((p) => `<li><b>${esc(POWER[p].name)}</b>: ${c.signs[p].map(signText).join('; ')}</li>`).join('')}</ul>${more}`;
  new maplibregl.Popup({ maxWidth: '290px' }).setLngLat(at).setHTML(`<b>${esc(name)}</b>${body}`).addTo(map);
}
const loadSea = async () => { if (!IND || Date.now() - IND.at > 18e5) try { IND = { ...await get('api/indicators'), at: Date.now() }; } catch { /* queda lo anterior */ } if (SEA?.through && Date.now() - SEA.at < 18e5) return; try { SEA = { ...await get('api/sea'), at: Date.now() }; } catch { SEA = null; } };
const loadEvents = async () => { if (mapReady) map.getSource('events').setData(await get('api/events')); };

// Escala logarítmica: de 10 muertes a 50.000 o más.
const heat = (n) => 0.06 + 0.6 * Math.min(1, Math.log10(n / 10) / Math.log10(5000));
const fc = (features) => ({ type: 'FeatureCollection', features });
const point = (at, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties });
const seaLevel = (p) => (p.change === null || p.base < 3 ? 'na' : p.change <= -0.6 ? 'bad' : p.change <= -0.25 ? 'low' : 'ok');
const SEA_COLOR = { ok: '--sideA', low: '--sideB', bad: '--war', na: '--ink2' };
// Centro del polígono más grande de un país, para trazar líneas desde ahí.
const centers = new Map();
function center(iso) {
  if (centers.has(iso)) return centers.get(iso);
  const g = world?.features.find((f) => f.properties.iso === iso)?.geometry; let best = null, max = 0;
  for (const [r] of g ? (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) : []) {
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < r.length - 1; i++) { const k = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += k; x += (r[i][0] + r[i + 1][0]) * k; y += (r[i][1] + r[i + 1][1]) * k; }
    if (Math.abs(a) > max) { max = Math.abs(a); best = [x / (3 * a), y / (3 * a)]; }
  }
  centers.set(iso, best); return best;
}
// Línea curva entre dos puntos, para que las que comparten destino no se superpongan.
function arc(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], m = [(a[0] + b[0]) / 2 - dy * 0.16, Math.min(80, (a[1] + b[1]) / 2 + Math.abs(dx) * 0.16)], out = [];
  for (let t = 0; t <= 1.0001; t += 0.05) out.push([(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * m[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * m[1] + t * t * b[1]]);
  return out;
}
// Los íconos dependen de los tipos de recurso, que llegan con los datos.
let icons = null;
const addIcons = () => { const css = getComputedStyle(document.documentElement), val = (n) => css.getPropertyValue(n).trim();
  return Promise.all([...[...new Map(S.spheres.bases.bases.flatMap((b) => ['--sideA', '--sideB', '--c3', '--ink2'].map((tint) => [baseKey(b, tint), [b, tint]])))].map(async ([key, [b, tint]]) => {
    const img = new Image(48, 48); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(baseSvg(val(tint), b.kind, b.use, b.status === 'atacada', val, 48))}`;
    await img.decode(); map.addImage(key, img, { pixelRatio: 2 });
  }), ...Object.keys(HAZ).flatMap((k) => [0, 1, 2].map(async (level) => {
    const img = new Image(52, 52); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(hazSvg(k, level, val, 52))}`;
    await img.decode(); map.addImage(`haz-${k}-${level}`, img, { pixelRatio: 2 });
  })), (async () => { const img = new Image(52, 52); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fireSvg(val, 52))}`; await img.decode(); map.addImage('fire-mark', img, { pixelRatio: 2 }); })(),
  ...[...new Set(S.resources.types.map((t) => t.code))].flatMap((code) => ['ok', 'idle', 'hit'].map(async (cls) => {
    const img = new Image(58, 58); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tileSvg(code, cls, (n) => css.getPropertyValue(n).trim(), 58))}`;
    await img.decode(); map.addImage(`${code}-${cls}`, img, { pixelRatio: 2 });
  }))]);
};
function paint() {
  if (!mapReady || !S?.ready) return;
  if (!icons) { icons = addIcons().catch((e) => console.error(e)).then(paint); return; }
  const conf = view.tab === 'conflictos', ally = view.tab === 'alianzas', c = conf && S.conflicts.find((x) => x.id === view.id);
  const indOn = conf && view.id === 'indicadores' && (view.sub || 'desplazados'), resView = conf && view.id === 'recursos', rtype = resView && S.resources.types.find((x) => x.id === view.sub);
  const actorsOn = conf && view.id === 'actores', gsel = actorsOn && S.groups.list.find((g) => String(g.id) === view.sub);
  const supplyOf = view.tab === 'predictor' && ui.span === 'recursos' && S.resources.types.find((t) => t.id === ui.supply);
  const mode = ally ? ui.amode : null, bloc = mode === 'bloques' && S.alliances.blocs.find((b) => b.id === ui.bloc), region = mode === 'esferas' && S.spheres.regional.find((r) => r.iso === ui.sphere);
  const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
  const color = ['match', ['get', 'iso']], op = ['match', ['get', 'iso']], seen = new Set(), links = [], armed = [];
  const put = (isos, col, o) => isos.forEach((i) => { if (i && !seen.has(i)) { seen.add(i); color.push(i, col); op.push(i, ui.ground ? o * 0.5 : o); } });
  // Cada capa lleva sus referencias al lado de su casilla; lo propio de la vista va primero.
  const keys = { heat: '', ev: '', ground: '', res: '', bases: '', haz: '', fire: '', pipes: '', cables: '', sea: '', pins: '' };
  const row = (sw, t) => `<span class="k">${sw}<span>${esc(t)}</span></span>`, sq = (col, o = 1) => `<span class="mark" style="background:${col};opacity:${o}"></span>`, dot = (col) => `<span class="mark" style="background:${col};border-radius:50%"></span>`, line = (col) => `<span class="mark" style="height:3px;background:${col}"></span>`;
  const railOn = view.tab === 'mar' && !!LINES[view.id], seaOn = (view.tab === 'mar' ? !railOn : $('#showSea').checked || !!(c && c.context.straits));
  let legend = '', hexes = [];
  if (c) {
    const isos = (l) => l.map((x) => x.iso), F = (l) => l.map((f) => f.iso);
    put(isos(c.a), v('--sideA'), 0.55); put(isos(c.b), v('--sideB'), 0.55); put([...isos(c.backA), ...F(c.context.a)], v('--sideA'), 0.2); put([...isos(c.backB), ...F(c.context.b)], v('--sideB'), 0.2);
    for (const [l, col] of [[c.context.a, '--sideA'], [c.context.b, '--sideB'], [c.context.others, '--ink2']]) for (const f of l) { const g = f.g && S.groups.list.find((x) => x.id === f.g); if (g?.at) armed.push(point(g.at, { id: g.id, color: v(col), sel: false })); }
    legend = row(sq('var(--sideA)', 0.7), [...c.a.map((x) => x.name)].join(', ') || 'Un bando') + (c.b.length || c.armedB ? row(c.b.length ? sq('var(--sideB)', 0.7) : dot('var(--sideB)'), [...c.b.map((x) => x.name), c.armedB].filter(Boolean).join(', ')) : '') + row('<span class="mark"></span>', 'Tono claro: apoyo externo') + (armed.length ? row(dot('var(--ink2)'), 'Grupo armado, del color de su bando') : '');
  } else if (actorsOn) {
    if (gsel) put(gsel.countries.map((x) => x.iso), v('--war'), 0.35);
    for (const g of S.groups.list) if (g.at && (!ui.gkind || g.kind === ui.gkind || g === gsel)) armed.push(point(g.at, { id: g.id, color: v(GROUPS[g.kind].color), sel: g === gsel }));
    if (gsel?.at && gsel.backers) for (const b of gsel.backers.filter((x) => !x.past)) { const a = center(b.iso); if (a) links.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: arc(a, gsel.at) }, properties: { color: v('--sideA') } }); }
    legend = Object.values(GROUPS).map((g) => row(dot(`var(${g.color})`), g.plural)).join('') + (gsel?.backers?.some((b) => !b.past) ? row(line('var(--sideA)'), 'Apoyo de un Estado, probado o denunciado') : '');
  } else if (resView) {
    const max = rtype ? Math.max(1, ...rtype.producers.map((x) => x.pct)) : 1;
    for (const x of rtype?.producers ?? []) put([x.iso], v(x.level ? LEVEL[x.level].color : '--res'), 0.16 + 0.54 * Math.sqrt(x.pct / max));
    if (rtype?.exposed) legend = row('<span class="mark"></span>', `${rtype.name}: países productores`) + Object.entries(LEVEL).filter(([k]) => rtype.exposed[k]).map(([, l]) => row(sq(`var(${l.color})`, 0.7), l.label)).join('') + row(sq('var(--res)', 0.5), 'Otros productores') + row('<span class="mark"></span>', 'Más intenso: produce más');
  } else if (indOn) {
    const shade = (l, val, o) => l?.forEach((x) => val(x) && put([x.iso], v('--sideA'), o(val(x)))), ramp = (t) => row('<span class="mark" style="width:44px;background:linear-gradient(90deg,transparent,var(--sideA));opacity:.8"></span>', t);
    if (indOn === 'desplazados') { shade(IND?.people?.list, (x) => x.total, (n) => 0.05 + 0.7 * Math.max(0, Math.min(1, Math.log10(n / 1e4) / 3))); legend = ramp('Desplazados por país de origen: de 10 mil a 10 millones'); }
    if (indOn === 'militar') { shade(IND?.mil?.list, (x) => x.gdp, (n) => 0.06 + 0.69 * Math.min(1, n / 8)); legend = ramp('Gasto militar: de 0 a 8 % de la economía o más. Sin color: sin datos'); }
    if (indOn === 'hambre') { shade(IND?.food, (x) => x.share, (n) => 0.06 + 0.69 * Math.min(1, n / 0.6)); legend = ramp('En crisis alimentaria o peor: de 0 a 60 % de la población analizada. Sin color: sin cálculo reciente'); }
    if (indOn === 'inflacion') { shade(IND?.prices?.list, (x) => x.food ?? x.all, (n) => (n < 5 ? 0.05 : 0.14 + 0.6 * Math.min(1, Math.log2(n / 5) / Math.log2(20)))); legend = ramp('Precio de los alimentos en un año: de 5 a 100 % más. El más claro subió menos o bajó'); }
    if (indOn === 'desastres') { for (const h of (IND?.haz ?? []).filter((x) => x.k === 'DR' && (!ui.hkind || ui.hkind === 'DR'))) put(h.isos, v(h.level ? '--insurgency' : '--tension'), h.level ? 0.38 : 0.2); legend = ALERTS.map(([col, , t], i) => row(dot(`var(${col})`), t)).reverse().join('') + (!ui.hkind || ui.hkind === 'DR' ? row(sq('var(--insurgency)', 0.5), 'País con sequía en alerta naranja') + row(sq('var(--tension)', 0.3), 'Con sequía leve') : ''); }
    if (indOn === 'golpes') { const C = coupsBy(tenYears()); put(Object.keys(C).filter((i) => C[i].some((x) => x[2])), v('--insurgency'), 0.55); put(Object.keys(C), v('--insurgency'), 0.2); legend = row(sq('var(--insurgency)', 0.65), `Triunfó un golpe desde ${tenYears().slice(0, 4)}`) + row(sq('var(--insurgency)', 0.28), 'Solo intentos fracasados'); }
    if (indOn === 'nuclear') { shade(IND?.nuke?.list, (x) => x.n, (n) => 0.2 + 0.55 * Math.min(1, Math.log10(n / 50) / 2)); legend = ramp('Ojivas: de 60 a 4.400'); }
    if (indOn === 'sanciones') { const by = (x) => x.un + x.eu + !!x.us; shade(IND?.sanc, by, (n) => [0, 0.18, 0.42, 0.7][n]); legend = row(sq('var(--sideA)', 0.2), 'Sancionado por uno: ONU, UE o EE. UU.') + row(sq('var(--sideA)', 0.45), 'Por dos') + row(sq('var(--sideA)', 0.75), 'Por los tres'); }
    if (indOn === 'elecciones') { shade(IND?.vote, (x) => x.t, (t) => (t.length === 4 ? 0.14 : Math.max(0.24, 0.75 - 0.045 * ((+t.slice(0, 4) - new Date().getFullYear()) * 12 + +t.slice(5, 7) - new Date().getMonth() - 1)))); legend = row('<span class="mark" style="width:44px;background:linear-gradient(270deg,transparent,var(--sideA));opacity:.8"></span>', 'Elección nacional: más intenso, más cerca. El más claro no tiene fecha'); }
    if (indOn === 'ciberataques') { shade(IND?.cyber?.to, (x) => x.n, (n) => 0.07 + 0.55 * Math.min(1, Math.log10(n) / 2.2)); for (const p of cyberPairs()) if (p.n > 1) { const a = center(p.a), b = center(p.b); if (a && b) links.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: arc(a, b) }, properties: { color: v('--war') } }); } legend = ramp('Ciberataques recibidos en un año: de 1 a 150 o más') + row(line('var(--war)'), 'Dos o más atribuidos a un Estado'); }
    if (indOn === 'gps') { hexes = (IND?.gps?.cells ?? []).map((h) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [h.r] }, properties: { color: v('--war'), o: h.p >= 0.3 ? 0.75 : 0.38 } })); legend = row(sq('var(--war)', 0.4), 'Del 10 al 30 % de los aviones con mala señal') + row(sq('var(--war)', 0.8), 'Más del 30 %'); }
    if (indOn === 'internet') { for (const x of IND?.net?.list ?? []) { const s = netState(x); if (s.k) put([x.iso], v('--war'), s.k === 'now' ? 0.7 : 0.28); } legend = row(sq('var(--war)', 0.75), 'Posible corte en curso') + row(sq('var(--war)', 0.3), 'Posible corte en el último mes'); }
  } else if (supplyOf) {
    for (const x of supplyOf.producers) put([x.iso], v(x.p >= 0.02 ? '--war' : '--res'), x.p >= 0.02 ? 0.18 + 0.6 * x.p : 0.28);
    legend = row('<span class="mark"></span>', `${supplyOf.name}: países productores`) + row('<span class="mark" style="width:44px;background:linear-gradient(90deg,transparent,var(--war));opacity:.8"></span>', 'Más intenso: más probabilidad de violencia severa') + row(sq('var(--res)', 0.5), 'Riesgo muy bajo');
  } else if (mode === 'vinculos') {
    const R = ties(ui.actor), at = center(ui.actor), wire = (to, col) => { if (at && to) links.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: arc(at, to) }, properties: { color: v(col) } }); };
    put([ui.actor], v('--ink'), 0.75);
    put(R.guerra.map((x) => x.iso), v('--war'), 0.6); put(R.rivalidad.map((x) => x.iso), v('--sideB'), 0.45); put(R.alianza.map((x) => x.iso), v('--sideA'), 0.6); put(R.socios.map((x) => x.iso), v('--sideA'), 0.22);
    for (const x of R.guerra) wire(center(x.iso), '--war');
    for (const g of R.groups) { armed.push(point(g.at, { id: g.id, color: v('--sideA'), sel: false })); wire(g.at, '--sideA'); }
    legend = row(sq('var(--ink)', 0.8), countryName(ui.actor)) + row(sq('var(--sideA)', 0.7), 'Alianza de defensa') + row(sq('var(--sideA)', 0.28), 'Socio') + row(sq('var(--sideB)', 0.55), 'Rival') + row(sq('var(--war)', 0.7), 'En guerra o ataque directo') + (R.groups.length ? row(dot('var(--sideA)'), 'Grupo armado que apoya') : '');
  } else if (region) {
    put([region.iso], v('--ink'), 0.75);
    for (const t of region.ties) put([t.iso], v(t.via === 'grupo' ? '--sideB' : '--sideA'), t.via === 'armas' ? 0.25 : 0.55);
    for (const t of region.ties) { const a = center(region.iso), b = center(t.iso); if (a && b) links.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: arc(a, b) }, properties: { color: v(t.via === 'grupo' ? '--sideB' : '--sideA') } }); }
    legend = row(sq('var(--ink)', 0.8), region.name) + row(sq('var(--sideA)', 0.65), 'Tropas o pacto de defensa') + row(sq('var(--sideA)', 0.3), 'Solo armas') + row(sq('var(--sideB)', 0.65), 'Grupos armados aliados');
  } else if (mode === 'esferas') {
    const level = [0, 0.16, 0.4, 0.58, 0.72];
    for (const p of S.spheres.powers) put([p], v(POWER[p].color), 0.9);
    for (const x of S.spheres.countries) { const n = Math.max(...x.pts); put([x.iso], v(x.lead ? POWER[x.lead].color : '--ink2'), x.lead ? level[Math.min(n, 4)] : 0.3); }
    legend = S.spheres.powers.map((p) => row(sq(`var(${POWER[p].color})`, 0.8), POWER[p].name)).join('') + row(sq('var(--ink2)', 0.45), 'Disputado') + row('<span class="mark"></span>', 'Más intenso: más señales');
  } else if (bloc) { put(bloc.members, v('--sideA'), 0.5); legend = row(sq('var(--sideA)', 0.7), bloc.name); }
  else if (mode === 'bloques') legend = row(sq('var(--sideA)', 0.7), 'Elegí un bloque de la lista');
  else if (mode !== 'bases' && view.tab !== 'mar') {
    if ($('#showHeat').checked) for (const k of S.forecast?.countries ?? []) if (k.last12 >= 10) put([k.iso], v('--war'), heat(k.last12));
    keys.pins = Object.values(KINDS).map((k) => row(mark(k), k.short)).join('');
    if ($('#showHeat').checked) keys.heat = row('<span class="mark" style="width:36px;background:linear-gradient(90deg,transparent,var(--war));opacity:.65"></span>', 'en 12 meses, de 10 a más de 50.000');
  }
  if (seaOn && SEA) keys.sea = row(dot('var(--sideA)'), 'normal') + row(dot('var(--sideB)'), '25 a 60 % menos') + row(dot('var(--war)'), 'más de 60 % menos') + row('<span class="mark" style="background:var(--tension);border:1px solid #191919;border-radius:50%;scale:.8"></span>', 'incidente');
  const pipesOn = (conf && !actorsOn && !resView && !indOn && !c) || view.tab === 'noticias';
  const rails = (SEA?.infra?.lines ?? []).filter((r) => (railOn ? r.kind === view.id : c ? r.conflicts.includes(c.id) : indOn ? indOn === 'petroleo' && r.kind === 'petroleo' : rtype ? r.kind === rtype.id : pipesOn && $(r.kind === 'cables' ? '#showCables' : '#showPipes').checked && r.kind !== 'trenes'));
  const stroke = (col, dash, w = 3) => `<span class="mark" style="width:22px;height:0;border-top:${w}px ${dash} var(${col})"></span>`, has = (k, x) => rails.some((r) => r[k] === x);
  if (railOn && rails.length) legend += Object.entries(RAIL).filter(([k]) => has('status', k)).map(([, x]) => row(stroke(x.color, x.dash ? 'dashed' : 'solid'), x.label)).join('') + (view.id === 'trenes' ? row(stroke('--ink2', 'dotted', 2), 'Rutas de barcos') : '');
  else if (rails.length) {
    const some = (test) => rails.filter((r) => test(r.kind)), cut = (l) => (l.some((r) => RAIL[r.status].dash) ? row(stroke('--ink2', 'dashed', 2), 'parado o incompleto') : ''), P = some((k) => k !== 'cables'), C = some((k) => k === 'cables');
    keys.pipes = Object.entries(LINES).filter(([k]) => k !== 'cables' && has('kind', k)).map(([, x]) => row(stroke(x.color, 'solid', 2), x.label.toLowerCase())).join(''); if (C.length) keys.cables = row(stroke(LINES.cables.color, 'solid', 2), ''); keys[C.length ? 'cables' : 'pipes'] += cut(rails);
  }
  map.getSource('rail').setData(fc(rails.map((r) => ({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: r.lines }, properties: { id: r.id, kind: r.kind, color: v(railOn ? RAIL[r.status].color : LINES[r.kind].color), dash: RAIL[r.status].dash, w: railOn ? (r.id === ui.rail ? 5.5 : 3) : c ? 2.6 : 1.8 } }))));
  map.getSource('rail-names').setData(fc((railOn || c || rtype || indOn ? rails : []).map((r) => point(r.lines[0][Math.floor(r.lines[0].length / 2)], { name: r.short, rank: r.id === ui.rail ? 0 : 1 }))));
  map.setPaintProperty('heat', 'fill-color', seen.size ? [...color, 'rgba(0,0,0,0)'] : 'rgba(0,0,0,0)');
  map.setPaintProperty('heat', 'fill-opacity', seen.size ? [...op, 0] : 0);
  map.getSource('links').setData(fc(links)); map.getSource('armed').setData(fc(armed));
  const sea = seaOn && SEA;
  map.getSource('routes').setData(fc(SEA && (seaOn || (railOn && view.id === 'trenes')) ? SEA.routes.map((r) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.line }, properties: {} })) : []));
  map.getSource('straits').setData(fc(sea ? SEA.points.filter((p) => p.base).map((p) => point(p.at, { id: p.id, base: p.base, color: v(SEA_COLOR[seaLevel(p)]), sel: view.tab === 'mar' && p.id === ui.strait, name: p.name.replace(/^(Estrecho|Canal|Paso) de /, ''), text: p.now === null ? '' : `${nf(p.now < 10 ? 1 : 0).format(p.now)} por día (${change(p.change)})`, far: view.tab === 'mar' || seaLevel(p) === 'bad' || seaLevel(p) === 'low' ? `${p.name.replace(/^(Estrecho|Canal|Paso) de /, '')} ${p.change === null ? '' : change(p.change)}` : '', rank: p.id === ui.strait ? -2 : p.change ?? 0 })) : []));
  map.getSource('incidents').setData(fc(sea ? SEA.incidents.filter((i) => !ui.ikind || i.kind === ui.ikind || view.tab !== 'mar').map(({ at, ...p }) => point(at, p)) : []));
  const resOn = conf && !actorsOn && (indOn ? indOn === 'petroleo' : resView || !!c || $('#showRes').checked), shown = resOn ? S.resources.sites.filter((s) => indOn ? ofType(s, 'petroleo') : (c ? s.conflicts.includes(c.id) : !rtype || ofType(s, rtype.id)) && (!resView || !ui.rstate || s.status === ui.rstate)) : [];
  map.getSource('res').setData(fc(shown.map((s) => point(s.at, { id: s.id, name: s.name, icon: `${(rtype || resType(s.type)).code}-${clsOf(s)}`, sel: s.id === ui.site, hit: clsOf(s) === 'hit', idle: clsOf(s) === 'idle', color: v('--res'), rank: s.id === ui.site ? 9 : { idle: 0, ok: 1, hit: 2 }[clsOf(s)] }))));
  // Si los recursos son el tema de la vista se ven siempre con su ícono; si no, de lejos son puntos.
  const theme = resView || !!c || !!indOn; map.setLayerZoomRange('res', theme ? 0 : FAR, 24); map.setLayoutProperty('res-dot', 'visibility', theme ? 'none' : 'visible');
  if (shown.length) { const K = new Set(shown.map(clsOf)), code = (rtype || resType(shown[0].type)).code; keys.res = [['ok', 'en actividad'], ['hit', 'con problemas'], ['idle', 'sin explotar']].filter(([k]) => K.has(k)).map(([k, l]) => row(theme ? tile(rtype ? rtype.code : code, k, 18) : `<span class="near">${tile(code, k, 18)}</span><span class="away mark dot-${k}"></span>`, l)).join(''); }
  const hazOn = indOn === 'desastres' || !!c || (conf && !view.id && $('#showHaz').checked), hz = !hazOn ? [] : hazList().filter((h) => hazAt(h) && (c ? nearHaz(c).includes(h) && h.k !== 'DR' : indOn ? !ui.hkind || h.k === ui.hkind : true));
  map.getSource('haz').setData(fc(hz.map((h) => point(hazAt(h), { id: h.id, icon: `haz-${h.k}-${h.level}`, sel: h.id === ui.haz, rank: h.id === ui.haz ? 9 : h.level }))));
  if (hz.length) keys.haz = Object.keys(HAZ).filter((k) => hz.some((h) => h.k === k)).map((k) => row(hazMark(k, 0, 17), HAZ[k].many.toLowerCase())).join('') + (indOn ? '' : [2, 1].filter((n) => hz.some((h) => h.level === n)).map((n) => row(dot(`var(${ALERTS[n][0]})`), ALERTS[n][2])).join(''));
  const fireAll = IND?.fire && (indOn === 'focos' || (conf && !view.id && $('#showFire').checked)), fires = fireAll ? IND.fire.spots : c ? nearFire(c) : [];
  if (fireAll) loadFires();
  map.getSource('fire').setData(fc(fires.map((f) => point(f.at, { id: f.id, sel: f.id === ui.fire })))); map.getSource('fire-cells').setData(fireAll && FIRES ? FIRES : fc([]));
  if (fires.length || fireAll) keys.fire = row(fireMark(17), 'cerca de un sitio o hecho sensible') + (fireAll ? row('<span class="mark" style="background:var(--insurgency);border-radius:50%;opacity:.5"></span>', 'otros: casi todos, quemas de campo') : '');
  for (const k of ['clear', 'day']) map.setLayoutProperty(`sat-${k}`, 'visibility', ui.ground === k ? 'visible' : 'none');
  if (map.getLayer('dark')) map.setLayoutProperty('dark', 'visibility', ui.ground === 'day' ? 'visible' : 'none');
  map.setPaintProperty('borders', 'line-color', ui.ground ? '#f4f4f4' : dark ? '#4a4e4d' : '#b3b8b6'); $('#ground').value = ui.ground;
  if (ui.ground === 'day') keys.ground = row('', `${isoDay(SATDAY)}: nubes, humo y tormentas`) + row(sq(noLight()), 'Sin luz suficiente: el sol está muy bajo');
  const basePick = (ally && mode !== 'bases') || (conf && !view.id), baseOn = mode === 'bases' || !!c || (basePick && $('#showBases').checked);
  const camps = !baseOn ? [] : S.spheres.bases.bases.filter((b) => (c ? b.conflicts.includes(c.id) : mode === 'bases' ? basesShown(b) : true));
  map.getSource('bases').setData(fc(camps.map((b) => point(b.at, { id: b.id, name: b.name, icon: baseKey(b), sel: b.id === ui.base, rank: b.id === ui.base ? 9 : b.power === 'CHN' ? 3 : b.use === 'base' ? 2 : 1 }))));
  map.getSource('pearls').setData(fc(mode === 'bases' && (!ui.bpow || ui.bpow === 'CHN') && !ui.bkind ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: S.spheres.bases.string }, properties: {} }] : []));
  if (camps.length) {
    const has = (k, x) => camps.some((b) => b[k] === x), on = Object.keys(POWER).filter((p) => has('power', p));
    keys.bases = on.map((p) => row(sq(`var(${baseTint(p)})`), c ? `de ${POWER[p].name}` : POWER[p].name)).join('') + Object.entries({ mar: 'naval', aire: 'aérea', tierra: 'terrestre', radar: 'radar' }).filter(([k]) => has('kind', k)).map(([k, t]) => row(baseMark('', k, 'base', false, 17), t)).join('') + (has('use', 'acceso') ? row(baseMark('', 'mar', 'acceso', false, 17), 'hueca: acceso o rotación') : '') + (has('use', 'puerto') ? row(baseMark('CHN', 'mar', 'puerto', false, 17), 'puerto con empresas chinas') : '') + (has('status', 'atacada') ? row(dot('var(--war)'), 'atacada en 2026') : '') + (mode === 'bases' && !ui.bkind && ui.bpow !== 'USA' && ui.bpow !== 'RUS' ? row('<span class="mark" style="width:22px;height:0;border-top:2px dashed var(--sideB)"></span>', 'collar de perlas') : '');
  }
  const ev = $('#showEvents').checked && !resView && !indOn && !actorsOn && !ally && !supplyOf && view.tab !== 'mar';
  if (ev) keys.ev = row('<span class="mark" style="background:var(--ink);opacity:.35;border-radius:50%"></span>', 'según cantidad');
  map.getSource('gps').setData(fc(hexes));
  for (const l of ['ev-cluster', 'ev-point']) map.setLayoutProperty(l, 'visibility', ev ? 'visible' : 'none');
  const top = conf && !view.id;
  for (const k of S.conflicts) {
    if (!pins.has(k.id)) {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'pin'; el.setAttribute('aria-label', `${k.name}: ${kindOf(k).label}`);
      el.innerHTML = `${k.context.top ? `<span class="rank">${k.context.top.n}</span>` : ''}${mark(kindOf(k), k.type === 'guerra' ? 18 : 14)}<span class="lbl">${esc(k.name)}</span>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); go('conflictos', k.id); });
      pins.set(k.id, el); new maplibregl.Marker({ element: el, anchor: 'left', offset: [small.matches ? -18 : -12, 0] }).setLngLat(k.at).addTo(map);
    }
    const el = pins.get(k.id); el.classList.toggle('sel', k.id === view.id); el.classList.toggle('dim', !!top && !k.context.top); el.classList.toggle('num', !!top && !!k.context.top); el.style.zIndex = top && k.context.top ? 20 - k.context.top.n : '';
    el.hidden = ally || actorsOn || indOn || resView || !!supplyOf || view.tab === 'mar';
  }
  map.getSource('room').setData(fc(S.conflicts.filter((k) => !pins.get(k.id).hidden && (!top || k.context.top)).map((k) => point(k.at, {}))));
  const plain = !actorsOn && !resView && !indOn && !supplyOf && !ally && view.tab !== 'mar';
  $('#k-ground .keys').innerHTML = keys.ground;
  const can = { haz: conf && !view.id, fire: conf && !view.id, heat: plain && !c, ev: plain, res: conf && plain && !c, bases: basePick, pipes: pipesOn, cables: pipesOn, sea: view.tab !== 'mar' && !(c && c.context.straits) };
  for (const [k, on] of Object.entries(can)) {
    // Si la capa va fija en esta vista, queda el nombre sin la casilla.
    const g = $(`#k-${k}`), input = g.querySelector('input'); input.hidden = !on; input.disabled = !on; g.hidden = !on && !keys[k]; g.querySelector('.keys').innerHTML = keys[k];
  }
  $('#k-pins').hidden = !keys.pins; $('#k-pins').innerHTML = keys.pins && `<b>Conflictos</b><span class="keys">${top ? row('<span class="rank">1</span>', 'puesto en la lista') : ''}${keys.pins}</span>`;
  $('#k-view').hidden = !legend; $('#k-view').innerHTML = legend && `<span class="keys">${legend}</span>`;
}
function focusConflict(id) {
  const c = S?.conflicts?.find((x) => x.id === id);
  if (mapReady && c) map.fitBounds([[c.bbox[0], c.bbox[1]], [c.bbox[2], c.bbox[3]]], { padding: small.matches ? { top: 56, bottom: 16, left: 24, right: 24 } : 50, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400, maxZoom: 7 });
}
// Encuadra donde hay países y conflictos, sin gastar lugar en la Antártida ni en el Pacífico.
const WORLD = [[-112, -36], [152, 64]];
const worldView = () => map && (small.matches ? map.flyTo({ center: [30, 22], zoom: 0.7 }) : map.fitBounds(WORLD, { padding: { top: 54, bottom: 8, left: 8, right: 8 } }));

/* ---------- Gráficos ---------- */
// Ancho útil del panel: los gráficos crecen con él sin agrandar la letra.
const TWO = 820; // desde este ancho el contenido va en dos columnas (igual que en style.css)
const chartSize = (H) => {
  if (view.tab === 'informes') return [figW(), H];
  const el = $('#panel'), cs = getComputedStyle(el), w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const W = Math.round(Math.max(420, Math.min(900, $('aside').clientWidth >= TWO ? (w - 44) / 2 : w)));
  return [W, Math.round(H * Math.min(1.5, W / 420))];
};
// Trazo lleno donde hay datos. Los huecos se unen con puntos, para seguir la línea sin confundirla con una medición.
function trace(pts, color) {
  let solid = '', gaps = '', dots = '', last = null; const f = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  pts.forEach((p, i) => { if (!p) return;
    if (pts[i - 1]) solid += `L${f(p)}`; else { if (last) gaps += `M${f(last)}L${f(p)}`; solid += `M${f(p)}`; if (!pts[i + 1]) dots += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.2" fill="${color}"/>`; }
    last = p; });
  const line = (d, x) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"${x}/>`;
  return { svg: `${gaps ? line(gaps, ' class="gap" stroke-linecap="round" stroke-dasharray="0.1 5"') : ''}${line(solid, '')}${dots}`, note: gaps ? '<p class="note gapnote">Línea de puntos: períodos con pocos datos. Solo une el último valor conocido con el siguiente.</p>' : '' };
}
const lastKnown = (l, i, ok) => { for (let k = i - 1; k >= 0; k--) if (ok(l[k])) return l[k]; return null; };
function lineChart(data, high) {
  const pts = data.filter((d) => d.v !== null && d.n >= 20);
  if (pts.length < 10) return '<p class="note">No hay suficientes eventos para dibujar la evolución.</p>';
  const [W, H] = chartSize(150), L = 38, R = 8, T = 10, B = 22, max = Math.max(high * 1.25, ...pts.map((d) => d.v));
  const x = (i) => L + (i / (data.length - 1)) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
  const t = trace(data.map((p, i) => (p.v !== null && p.n >= 20 ? [x(i), y(p.v)] : null)), 'var(--war)');
  const ticks = [0, Math.floor(data.length / 2), data.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de la proporción de eventos violentos" data-chart='${esc(JSON.stringify(data))}'>
    <line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>
    <line x1="${L}" x2="${W - R}" y1="${y(high)}" y2="${y(high)}" stroke="var(--ink2)" stroke-dasharray="3 3"/>
    <text x="${L - 5}" y="${y(high) + 4}" text-anchor="end">${pct(high)}</text><text x="${L - 5}" y="${y(0) + 4}" text-anchor="end">0 %</text>
    ${ticks.map((i, k) => `<text x="${x(i)}" y="${H - 5}" text-anchor="${['start', 'middle', 'end'][k]}">${day(data[i].day)}</text>`).join('')}
    ${t.svg}
    <line class="cross" y1="${T}" y2="${H - B}" stroke="var(--ink2)" visibility="hidden"/></svg>${t.note}`;
}
// Gráfico de barras (muertes) o de línea (trato) con una etiqueta por punto en data-pts.
function plot(pts, { kind, label, ticks, fmt, lo = 0, H: h0 = 150, marks: M = [], fill = 'var(--war)', end = false }) {
  const vals = pts.filter((p) => p.v !== null).map((p) => p.v); if (!vals.length) return '<p class="note">No hay datos para este gráfico.</p>';
  const [W, H] = chartSize(h0), L = 44, R = 6, T = 10, B = 22, max = Math.max(...vals, lo + 1e-9), min = Math.min(lo, ...vals), step = (W - L - R) / pts.length;
  const x = (i) => L + (i + 0.5) * step, y = (v) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B), w = Math.max(1, step - Math.min(2, step * 0.3));
  const t = kind === 'line' ? trace(pts.map((p, i) => (p.v === null ? null : [x(i), y(p.v)])), 'var(--sideA)') : null;
  const marks = t ? t.svg
    : pts.map((p, i) => { const h = y(0) - y(p.v), r = Math.min(2, w / 2, h); return h > 0.2 ? `<path d="M${(x(i) - w / 2).toFixed(1)} ${y(0)}v${(-(h - r)).toFixed(1)}q0 ${-r} ${r} ${-r}h${(w - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}v${(h - r).toFixed(1)}z" fill="${fill}"/>` : ''; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" data-pts='${esc(JSON.stringify(pts.map((p) => p.tip)))}' data-l="${L}" data-step="${step}">
    <line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="${min < 0 ? 'var(--ink2)' : 'var(--line)'}"/>
    <text x="${L - 5}" y="${y(0) + 4}" text-anchor="end">${fmt(0)}</text><text x="${L - 5}" y="${T + 4}" text-anchor="end">${fmt(max)}</text>${min < 0 && y(min) - y(0) > 14 ? `<text x="${L - 5}" y="${y(min) + 4}" text-anchor="end">${fmt(min)}</text>` : ''}
    ${ticks.map(([i, t]) => `<text x="${x(i)}" y="${H - 5}" text-anchor="${x(i) < L + 16 ? 'start' : x(i) > W - R - 22 ? 'end' : 'middle'}">${t}</text>`).join('')}
    ${M.map(([i, n]) => `<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${T + 4}" y2="${H - B}" stroke="var(--ink2)" stroke-dasharray="3 3"/><text x="${x(i).toFixed(1)}" y="${T}" text-anchor="middle">${n}</text>`).join('')}
    ${marks}${end && t ? (() => { const i = pts.findLastIndex((p) => p.v !== null), v = pts[i].v, near = pts.flatMap((p, k) => (p.v !== null && x(k) > W - R - 46 ? [y(p.v)] : [])), hi = Math.min(...near), lo = Math.max(...near), up = hi > T + 26 && (y(v) - hi <= lo - y(v) || lo > H - B - 26); /* el número no pisa la línea */ return `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" fill="var(--sideA)" stroke="var(--surface)" stroke-width="1.5"/><text class="endv" x="${W - R}" y="${(up ? hi - 10 : lo + 20).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`; })() : ''}<line class="cross" y1="${T}" y2="${H - B}" stroke="var(--ink2)" visibility="hidden"/></svg>${t?.note ?? ''}`;
}
// Una marca cada dos eneros.
const yearTicks = (ms) => ms.flatMap((m, i) => (m.endsWith('01') && !(+m.slice(0, 4) % 2) ? [[i, m.slice(0, 4)]] : []));
const deathsText = (v) => `${nf().format(v)} ${v === 1 ? 'muerte' : 'muertes'}`;
function deathCharts(d) {
  const Y = d.years, M = d.monthly, short = (v) => (v >= 1e4 ? `${nf().format(v / 1e3)} mil` : nf().format(v));
  return `<div class="chart">${plot(Y.map((p) => ({ v: p.v, tip: `${p.y}${d.partial && p === Y.at(-1) ? ` (hasta ${month(d.partial, { month: 'long' })})` : ''}: ${deathsText(p.v)}` })), { label: 'Muertes por año desde 1989', fmt: short, ticks: [[0, Y[0].y], [Math.floor(Y.length / 2), Y[Math.floor(Y.length / 2)].y], [Y.length - 1, Y.at(-1).y]] })}</div>
    <p class="note lead">Por mes, últimos tres años</p>
    ${deathMonths(d)}`;
}
function deathMonths({ monthly: M }) {
  return `<div class="chart">${plot(M.map((p) => ({ v: p.v, tip: `${month(p.m)}: ${deathsText(p.v)}` })), { label: 'Muertes por mes', fmt: (v) => (v >= 1e4 ? `${nf().format(v / 1e3)} mil` : nf().format(v)), H: 120, ticks: [[0, month(M[0].m)], [18, month(M[18].m)], [M.length - 1, month(M.at(-1).m)]] })}</div>`;
}
const toneChart = (t) => plot(t.map((p, i) => {
  const k = p.v === null && lastKnown(t, i, (q) => q.v !== null), say = (v) => `${toneWord(v)} (${nf(1).format(v)})`;
  return { v: p.v, tip: `${month(p.m)}: ${p.v !== null ? say(p.v) : `pocos datos${k ? `\nÚltimo valor, ${month(k.m)}: ${say(k.v)}` : ''}`}` };
}), { kind: 'line', label: 'Trato entre las partes desde 2015', fmt: (v) => nf(v ? 1 : 0).format(v), ticks: yearTicks(t.map((p) => p.m)) });

const hover = (e) => {
  const tip = $('#tip'), svg = e.target.closest?.('svg[data-chart]'), t = e.target.closest?.('[data-tip]'), bars = e.target.closest?.('svg[data-pts]');
  let text = t?.dataset.tip;
  document.querySelectorAll('.cross').forEach((l) => l.setAttribute('visibility', 'hidden'));
  if (svg) {
    const data = JSON.parse(svg.dataset.chart), r = svg.getBoundingClientRect(), W = svg.viewBox.baseVal.width, px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((px - 38) / (W - 46)) * (data.length - 1)))), cx = 38 + (i / (data.length - 1)) * (W - 46);
    const l = $('.cross', svg); l.setAttribute('x1', cx); l.setAttribute('x2', cx); l.setAttribute('visibility', 'visible');
    text = `${day(data[i].day)}: ${data[i].v === null || data[i].n < 20 ? 'pocos datos' : pct(data[i].v, 1)}\n${nf().format(data[i].n)} eventos en la semana`;
  } else if (bars) {
    const pts = JSON.parse(bars.dataset.pts), r = bars.getBoundingClientRect(), L = +bars.dataset.l, step = +bars.dataset.step;
    const i = Math.max(0, Math.min(pts.length - 1, Math.floor((((e.clientX - r.left) / r.width) * bars.viewBox.baseVal.width - L) / step))), cx = L + (i + 0.5) * step;
    const l = $('.cross', bars); l.setAttribute('x1', cx); l.setAttribute('x2', cx); l.setAttribute('visibility', 'visible'); text = pts[i];
  }
  tip.hidden = !text;
  if (text) { tip.textContent = text; const b = tip.getBoundingClientRect(); tip.style.left = `${Math.max(6, Math.min(e.clientX + 14, innerWidth - b.width - 6))}px`; // Con el dedo, la etiqueta va arriba para que la mano no la tape.
    tip.style.top = `${e.pointerType === 'touch' ? Math.max(6, e.clientY - b.height - 28) : Math.min(e.clientY + 16, innerHeight - b.height - 6)}px`; }
};
for (const ev of ['pointermove', 'pointerdown']) document.addEventListener(ev, hover);
document.addEventListener('scroll', () => { $('#tip').hidden = true; }, true);

/* ---------- Paneles ---------- */
const meter = (m) => (m?.enough ? `<span class="meter">${m.intensity} / 100<i style="--v:${m.intensity}%"></i></span>` : '<span class="meter">Pocos datos</span>');
const newsList = (l) => (l.length ? `<ul class="news">${l.map((n) => `<li><a href="${href(n.url)}" target="_blank" rel="noopener noreferrer" lang="${esc(n.lang)}">${esc(n.title)}</a><small>${esc(n.source)}, ${ago(n.ts)}</small></li>`).join('')}</ul>` : '<p class="note">No hay titulares que coincidan en los últimos diez días.</p>');
const options = (o, v) => o.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');

const LISTS = [['', '10 clave'], ['todos', 'Todos'], ['recursos', 'Recursos'], ['actores', 'Actores'], ['indicadores', 'Indicadores']];
const SUBS = LISTS.slice(1).map(([k]) => k);
const cols = (a, b) => `<div class="cols"><div>${a}</div><div>${b}</div></div>`;
const segment = (attr, l, cur, label) => `<div class="seg" role="group" aria-label="${label}">${l.map(([k, t]) => `<button type="button" data-${attr}="${k}" aria-pressed="${cur === k}">${t}</button>`).join('')}</div>`;
const strait = (id) => SEA?.points.find((p) => p.id === id);
const change = (x) => (x === null ? '–' : Math.abs(x) < 0.005 ? 'igual' : `${x > 0 ? '+' : '−'}${pct(Math.abs(x))}`);
const expected = (d) => (d.mid < 5 ? 'pocas o ninguna' : `unas ${about(d.mid)}`);

function keyList() {
  const l = S.conflicts.filter((c) => c.context.top).sort((a, b) => a.context.top.n - b.context.top.n);
  return `${segment('list', LISTS, '', 'Qué ver')}<h2>10 conflictos para seguir de cerca</h2>
    <p class="note lead">Selección de FWAR, revisada el ${day(S.asOf.replaceAll('-', ''))}. Pesan el efecto mundial, las muertes, el riesgo de contagio y los recursos en juego. Las cifras se actualizan solas.</p>
    <ol class="top10">${l.map((c) => { const x = c.context, p = (x.straits ?? []).map(strait).find((q) => q && seaLevel(q) !== 'ok' && q.change !== null && q.change < 0) ?? strait(x.straits?.[0]);
      return `<li><button type="button" data-go="conflictos/${c.id}"><span class="n">${x.top.n}</span><span class="body"><b>${esc(c.name)}</b><span class="why">${esc(x.top.why)}</span>
        <span class="facts">${c.deaths ? `<span><b>${nf().format(c.deaths.last12)}</b> muertes en 12 meses</span><span>Próximos 3 meses: <b>${expected(c.deaths)}</b>${c.outlook?.alert ? ', sin contar los últimos hechos' : ''}</span>` : c.metrics?.enough ? `<span>Hostilidad en las noticias: <b>${c.metrics.intensity} / 100</b></span>` : ''}${p?.now != null ? `<span>${esc(p.name)}: <b>${nf().format(p.now)}</b> barcos por día, ${Math.abs(p.change) < 0.005 ? 'igual que' : `${pct(Math.abs(p.change))} ${p.change < 0 ? 'menos' : 'más'} que`} en ${SEA.base}</span>` : ''}${peopleLine(c)}${sitesLine(c)}</span>
        <span class="res">${x.resources.map((r) => `<i>${esc(r.n)}</i>`).join('')}</span></span></button></li>`; }).join('')}</ol>
    <p class="note">Quedaron cerca: Líbano, Nigeria, Myanmar y Afganistán–Pakistán. Están en la lista completa.</p>`;
}

const stateOf = (b) => `${flag(b.iso)}${esc(b.name)}${b.alleged || b.denied ? ` <em>${b.denied ? 'denunciado; lo niega' : 'denunciado'}</em>` : ''}`;
function actorCard(g) {
  const conf = (g.conflicts ?? []).map((id) => S.conflicts.find((c) => c.id === id)).filter(Boolean);
  return `<div class="card">${g.auto ? '<p class="note">Sin ficha propia. El nombre es el que usa UCDP; si es el de una comunidad, designa a milicias locales y no a la población.</p>' : `<p>${esc(g.note)}</p>`}
    <dl class="def">${g.backers?.length ? `<div><dt>${g.backers.every((b) => b.past) ? 'Estados que lo apoyaron' : 'Estados que lo apoyan'}</dt><dd>${g.backers.map((b) => `${stateOf(b)}. ${esc(b.note)}.`).join('<br>')}</dd></div>` : ''}
    ${g.allies?.length ? `<div><dt>Aliados no estatales</dt><dd>${g.allies.map((a) => { const o = S.groups.list.find((x) => x.name === a); return o ? `<button type="button" class="link" data-group="${o.id}">${esc(a)}</button>` : esc(a); }).join(', ')}</dd></div>` : ''}
    ${g.foes ? `<div><dt>Enfrenta a</dt><dd>${esc(g.foes)}</dd></div>` : g.against?.length ? `<div><dt>Otros grupos que enfrentó</dt><dd>${esc(g.against.join(', '))}</dd></div>` : ''}
    ${g.countries.length ? `<div><dt>Dónde hubo hechos</dt><dd>${esc(g.countries.map((c) => c.name).join(', '))}</dd></div>` : ''}
    ${g.last12 !== null ? `<div><dt>Muertes en 12 meses</dt><dd>${nf().format(g.last12)}; ${nf().format(g.prev12)} en los 12 anteriores</dd></div>` : '<div><dt>Muertes</dt><dd>UCDP no lo cuenta por separado</dd></div>'}</dl>
    ${conf.length ? `<p>${conf.map((c) => `<button type="button" class="link" data-go="conflictos/${c.id}">${esc(c.name)}</button>`).join(', ')}</p>` : ''}
    ${g.src?.length ? `<p class="note">Fuentes: ${g.src.map((u) => ext(u, esc(host(u)))).join(', ')}</p>` : ''}${g.emblem ? `<p class="note">Insignia: ${esc(g.emblem.what.charAt(0).toLowerCase() + g.emblem.what.slice(1))}. ${ext(`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(g.emblem.file.replaceAll(' ', '_'))}`, 'Wikimedia Commons')}, ${g.emblem.author ? `${esc(g.emblem.author)}, ` : ''}${esc(g.emblem.license)}</p>` : ''}</div>`;
}
function actorList() {
  const A = S.groups, l = A.list.filter((g) => !ui.gkind || (ui.gkind === 'auto' ? g.auto : g.kind === ui.gkind)), open = view.sub;
  const item = (g) => `<li><button type="button" class="row" data-group="${g.id}" aria-expanded="${String(g.id) === open}"><span class="mark" style="border-radius:50%;background:var(${g.kind ? GROUPS[g.kind].color : '--line'})"></span><b>${g.emblem ? emblem(g.id) : ''}${esc(g.name)}</b><span class="toll">${g.last12 === null ? 'Sin conteo' : `<b>${nf().format(g.last12)}</b> muertes`}</span>
    <small>${g.kind ? GROUPS[g.kind].label : 'Solo registro de UCDP'}${g.backers?.some((b) => !b.past) ? ` · con apoyo de ${esc([...new Set(g.backers.filter((b) => !b.past).map((b) => b.name))].join(', '))}` : g.countries.length ? ` · ${esc(g.countries.slice(0, 3).map((c) => c.name).join(', '))}` : ''}</small></button>${String(g.id) === open ? actorCard(g) : ''}</li>`;
  return `${segment('list', LISTS, 'actores', 'Qué ver')}<h2>Actores armados no estatales</h2>
    <p class="note lead">${nf().format(A.list.length)} grupos: ${A.list.filter((g) => !g.auto).length} con ficha y el resto sumado solo, porque tuvo 25 muertes o más en 12 meses. Las muertes son las de hechos en los que participó el grupo, no solo las que causó, y no se suman entre grupos.</p>
    <div class="filters"><select data-ui="gkind" aria-label="Tipo de grupo">${options([['', 'Todos los grupos'], ...Object.entries(GROUPS).map(([k, x]) => [k, x.plural]), ['auto', 'Solo registro de UCDP']], ui.gkind)}</select></div>
    <ul class="list two">${l.map(item).join('')}</ul>
    <p class="note lead">Conteo: ${ext('https://ucdp.uu.se/', 'UCDP')}, hasta ${A.through ? month(A.through, { month: 'long', year: 'numeric' }) : ''}. Apoyos y alianzas: revisión manual del ${day(S.asOf.replaceAll('-', ''))}.</p>`;
}

// Fuerzas de cada bando, con sus aliados estatales y no estatales.
function forces(c, head = '<h3>Fuerzas y aliados</h3>') {
  const x = c.context, n = (f) => (f.g ? `<button type="button" class="link" data-group="${f.g}">${esc(f.n)}</button>` : esc(f.n));
  // En las tensiones sin combates, el primero de cada lado es parte directa de la disputa.
  const role = (f) => (f.r !== 'apoyo' ? ROLE[f.r] ?? f.r : f === x.a[0] || f === x.b[0] ? 'Parte de la disputa' : x.others.includes(f) ? 'Involucrado' : ROLE.apoyo);
  // Bandera del Estado o insignia del grupo; sin una libre, un punto con el color de su tipo.
  const sign = (f) => { const g = f.g && S.groups.list.find((y) => y.id === f.g); return f.iso === 'AFG' && /talib/.test(f.n) ? emblem('taliban') : f.iso ? `<img class="emblem" src="flags/${f.iso}.svg" alt="">` : g?.emblem ? emblem(g.id) : `<i class="nosign" style="background:var(${g?.kind ? GROUPS[g.kind].color : '--ink2'})"></i>`; };
  const li = (f) => `<li><span class="sign">${sign(f)}</span><b>${n(f)}</b><small>${f.iso ? 'Estado' : f.g ? 'Grupo armado' : 'Fuerza'}. ${role(f)}${f.note ? `. ${esc(f.note)}` : ''}${f.denied ? '. <em>Lo niega</em>' : ''}</small></li>`;
  const side = (t, l, col) => (l.length ? `<div class="force" style="--c:var(${col})"><h4>${t}</h4><ul>${l.map(li).join('')}</ul></div>` : '');
  const lead = (l) => esc(l[0]?.n ?? '') + (l.length > 1 ? ' y aliados' : '');
  return `${head}<div class="forces">${side(lead(x.a), x.a, '--sideA')}${side(lead(x.b), x.b, '--sideB')}${side('Otros actores', x.others, '--ink2')}</div>`;
}
// Lo que producen los países de una zona, como parte del total mundial.
function output(isos, max = 5) {
  const l = S.resources.types.map((t) => ({ n: t.name.toLowerCase(), pct: t.producers.filter((p) => isos.includes(p.iso)).reduce((a, p) => a + p.pct, 0) })).filter((x) => x.pct >= 1).sort((a, b) => b.pct - a.pct).slice(0, max);
  return l.length ? `<p>Produce, del total mundial: ${l.map((x) => `<b>${share(x.pct)}</b> ${x.n === 'agua' ? '' : `${/^(oro|uranio)/.test(x.n) ? 'del' : 'de'} ${x.n}`}`).join(', ')}.</p>` : '';
}
const share = (x) => `${nf(x < 10 && x % 1 ? 1 : 0).format(x)}\u00a0%`;
const sitesOf = (c) => S.resources.sites.filter((s) => s.conflicts.includes(c.id));
const peopleLine = (c) => { const p = sumPeople(c.theatre), n = c.type === 'tension' ? 0 : p.total; return n >= 5e4 ? `<span><b>${big(n)}</b> ${n >= 1e6 ? 'de ' : ''}${p.in ? 'desplazados' : 'refugiados en el exterior'}</span>` : ''; };
const sitesLine = (c) => { const l = sitesOf(c), h = l.filter((s) => clsOf(s) === 'hit').length; return h ? `<span><b>${h}</b> ${h === 1 ? 'yacimiento, puerto o planta con daños u ocupado' : 'yacimientos, puertos o plantas atacados, parados u ocupados'}</span>` : ''; };
const siteRow = (s, place = true, code = resType(s.type).code) => { const on = ui.site === s.id; return `<li><button type="button" class="srow" data-site="${s.id}" aria-expanded="${on}">${tile(code, clsOf(s))}<span><b>${esc(s.name)}</b><small>${place ? `${esc(s.country)} · ` : ''}${STATUS[s.status].label}</small></span></button>${on ? `<div class="scard">${siteFacts(s)}${s.conflicts.filter((id) => id !== view.id).map((id) => `<p><button type="button" class="link" data-go="conflictos/${id}">${esc(S.conflicts.find((c) => c.id === id).name)}</button></p>`).join('')}</div>` : ''}</li>`; };
const order = (l) => [...l].sort((a, b) => ({ hit: 0, ok: 1, idle: 2 })[clsOf(a)] - ({ hit: 0, ok: 1, idle: 2 })[clsOf(b)]);

function resourceList() {
  const R = S.resources, open = R.types.find((t) => t.id === view.sub), risk = (t) => t.exposed.grave + t.exposed.paso;
  const l = R.types.filter((t) => t.exposed), war = l.filter((t) => risk(t) >= t.exposed.menor), tense = l.filter((t) => !war.includes(t)).sort((a, b) => b.exposed.menor - a.exposed.menor);
  const bar = (e) => `<span class="bar" aria-hidden="true">${Object.keys(LEVEL).filter((k) => e[k] >= 0.5).map((k) => `<i style="width:${e[k]}%;background:var(${LEVEL[k].color})"></i>`).join('')}</span>`;
  const detail = (t) => `<div class="card"><p class="why">${esc(t.why)}</p><dl class="def">${t.facts.map((f) => `<div><dt>${esc(f.t)}</dt><dd>${esc(f.d)} <small>${ext(f.src, esc(host(f.src)))}</small></dd></div>`).join('')}</dl>${t.exposed ? risks(t) : ''}</div>`;
  const risks = (t) => {
    const P = t.producers.filter((p) => p.level && p.pct >= 0.3), first = t.producers[0], e = t.exposed;
    return `<h4>Cuánto está en riesgo</h4><p>${Object.entries(LEVEL).filter(([k]) => e[k]).map(([k, x]) => `<b>${share(e[k])}</b> ${x.label.charAt(0).toLowerCase()}${x.label.slice(1)}`).join('; ')}.${first.level ? '' : ` El mayor productor es ${esc(first.name)}, con ${share(first.pct)}, sin guerra en su territorio.`}</p>
      <table><thead><tr><th>País</th><th class="num">Del mundo</th><th class="num">Muertes en 12 meses</th><th class="num">Próximos 3 meses</th></tr></thead><tbody>${P.slice(0, 10).map((p) => `<tr><td><div class="lvl"><span class="lv" style="background:var(${LEVEL[p.level].color})"></span>${p.conflicts.length ? `<button type="button" class="link" data-go="conflictos/${p.conflicts[0]}">${esc(p.name)}</button>` : esc(p.name)}</div></td><td class="num">${share(p.pct)}</td><td class="num">${nf().format(p.last12)}</td><td class="num">${p.mid < 5 ? 'pocas' : about(p.mid)}</td></tr>`).join('')}</tbody></table>
      ${t.straits.map(strait).filter((p) => p?.now != null).map((p) => `<p>${esc(p.name)}: ${nf().format(p.now)} barcos por día, ${change(p.change)} frente a ${SEA.base}. <button type="button" class="link" data-strait-go="${p.id}">Ver el paso</button></p>`).join('')}
      ${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}<p class="note">Producción de ${t.year}: ${ext(t.src, esc(host(t.src)))}</p>${S.forecast ? `<p><button type="button" class="link" data-supply-go="${t.id}">Ver el pronóstico de sus productores</button></p>` : ''}${LINES[t.id] ? `<p><button type="button" class="link" data-route="${t.id}">Ver los ${LINES[t.id].plural.toLowerCase()}</button></p>` : ''}`;
  };
  const item = (t) => `<li><button type="button" class="rrow" data-res="${t.id}" aria-expanded="${t === open}">${tile(t.code)}<b>${esc(t.name)}</b><span class="n">${t.exposed ? share(war.includes(t) ? risk(t) : t.exposed.menor) : ''}</span>${t.exposed ? bar(t.exposed) : ''}</button>${t === open ? detail(t) : ''}</li>`;
  const names = war.slice(0, 3).map((t) => t.name.replace(/ \(.*/, '').toLowerCase()), h = `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
  const K = R.sites.filter((s) => (!open || ofType(s, open.id)) && (!ui.rstate || s.status === ui.rstate)), hit = R.sites.filter((s) => clsOf(s) === 'hit').length;
  return `${segment('list', LISTS, 'recursos', 'Qué ver')}<h2>${h.charAt(0).toUpperCase() + h.slice(1)}: los recursos más expuestos a guerras</h2>
    <p class="note lead">Qué parte de la producción mundial está en países en conflicto. Tocá un recurso para ver por qué es estratégico, quién lo procesa y quién lo produce.</p>
    <div class="key">${Object.values(LEVEL).map((x) => `<span><i class="lv" style="background:var(${x.color})"></i>${x.label}</span>`).join('')}</div>
    ${cols(`<h3>Más expuestos a guerras</h3><p class="note">El número suma la parte roja y la azul.</p><ul class="list">${war.map(item).join('')}</ul>
    <h3>Concentrados en zonas de tensión</h3><p class="note">El número es la parte gris. La mayor parte se produce lejos de combates: el riesgo es una escalada, sobre todo alrededor de China y Taiwán, o una restricción comercial.</p><ul class="list">${tense.map(item).join('')}</ul>
    <h3>Sin un porcentaje mundial</h3><p class="note">Se disputan por zona: importa quién controla el río o la central.</p><ul class="list">${R.types.filter((t) => !t.exposed).map(item).join('')}</ul>
    <details><summary>Cómo se calcula y qué no dice</summary><p>Cada país cuenta una sola vez, en la situación más seria: guerra en su territorio o ${nf().format(R.grave)} muertes o más en 12 meses; si no, exportar por un paso con al menos 25 % menos barcos que en ${SEA?.base ?? '2023'}; si no, figurar en otro conflicto de la lista. Se actualiza solo con las muertes y el tráfico.</p>
    <p>El porcentaje es lo que está en riesgo, no lo que se perdió. Muchas minas están lejos de los combates: el cobalto del Congo, por ejemplo. Arabia Saudita figura entre los países en guerra, aunque puede exportar por el mar Rojo.</p></details>`,
    `<h3>${open ? `Lugares marcados: ${esc(open.name.toLowerCase())}` : 'Lugares marcados en el mapa'}</h3><p class="note">${hit} de ${R.sites.length} están atacados, parados u ocupados. Selección manual, revisada el ${isoDay(R.asOf)}: no es completa.</p>
    <div class="filters"><select data-ui="rstate" aria-label="Situación">${options([['', 'Todas las situaciones'], ...Object.entries(STATUS).map(([k, x]) => [k, x.label])], ui.rstate)}</select></div>
    ${K.length ? `<ul class="list">${order(K).map((s) => siteRow(s, true, open?.code)).join('')}</ul>` : '<p class="note lead">No hay lugares marcados con ese filtro.</p>'}`)}`;
}
function stakes(c) {
  const mine = sitesOf(c), L = SEA?.infra?.lines.filter((r) => r.conflicts.includes(c.id)) ?? [];
  const x = c.context, l = (x.straits ?? []).map(strait).filter((p) => p?.now != null);
  return `<h3>Recursos en juego</h3><ul class="stakes">${x.resources.map((r) => `<li><b>${esc(r.n.replace(/\.$/, ''))}.</b> ${esc(r.note)}${r.src ? ` <small>${ext(r.src, esc(host(r.src)))}</small>` : ''}</li>`).join('')}</ul>
    ${output(c.theatre).replace('Produce, del', c.theatre.length > 1 ? 'Los países de la zona producen, del' : 'El país produce, del')}
    ${mine.length ? `<h3>En el mapa</h3><p class="note">Tocá un lugar para ubicarlo.</p><ul class="list">${order(mine).map((s) => siteRow(s, c.theatre.length > 1 || s.iso !== c.theatre[0])).join('')}</ul>` : ''}
    ${l.length ? `<h3>Pasos marítimos</h3><table><thead><tr><th>Paso</th><th class="num">Barcos por día</th><th class="num">Frente a ${SEA.base}</th></tr></thead><tbody>${l.map((p) => `<tr><td><button type="button" class="link" data-strait-go="${p.id}">${esc(p.name)}</button></td><td class="num">${nf().format(p.now)}</td><td class="num"><b>${change(p.change)}</b></td></tr>`).join('')}</tbody></table>` : ''}
    ${lineLinks(L)}`;
}

// Ductos, cables y trenes de un conflicto o de un recurso, agrupados por tipo.
const lineLinks = (l, head = 'Ductos, cables y trenes') => (l.length ? `<h3>${head}</h3><ul class="ties">${Object.entries(LINES).flatMap(([k, K]) => l.filter((r) => r.kind === k).map((r) => `<li><button type="button" class="link" data-rail-go="${r.id}">${esc(r.name)}</button><small>${K.label} · ${RAIL[r.status].label.toLowerCase()}</small></li>`)).join('')}</ul>` : '');
function conflictList() {
  const group = (c) => (KINDS[c.type] ? c.type : 'tension');
  const val = { deaths: (c) => c.deaths?.last12 ?? (c.metrics?.enough ? c.metrics.intensity / 1e3 : -1), next: (c) => c.deaths?.mid ?? -1, intensity: (c) => (c.metrics?.enough ? c.metrics.intensity : -1), news: (c) => c.news48 }[ui.sort];
  const l = S.conflicts.filter((c) => !ui.kind || group(c) === ui.kind).sort((a, b) => val(b) - val(a));
  const n = (k) => S.conflicts.filter((c) => group(c) === k).length;
  const item = (c) => `<li><button type="button" class="row" data-go="conflictos/${c.id}">${mark(kindOf(c))}<b>${esc(c.name)}</b>${c.deaths ? `<span class="toll"><b>${nf().format(c.deaths.last12)}</b> muertes</span>` : meter(c.metrics)}
      <small>${c.deaths ? `Próximos 3 meses: ${c.deaths.mid < 5 ? 'pocas o ninguna' : `unas ${about(c.deaths.mid)}`}${c.outlook?.alert ? ', sin contar los últimos hechos' : ''}` : c.metrics?.p != null ? `Riesgo a 7 días: ${pct(c.metrics.p)}` : 'Sin pronóstico'}${c.news48 ? ` · ${c.news48} ${c.news48 === 1 ? 'titular' : 'titulares'}` : ''}</small></button></li>`;
  const part = (k) => { const g = l.filter((c) => group(c) === k); return g.length ? `<h3>${KINDS[k].plural}</h3><ul class="list">${g.map(item).join('')}</ul>` : ''; };
  return `${segment('list', LISTS, 'todos', 'Qué ver')}<h2>${n('guerra')} guerras y ${S.conflicts.length - n('guerra')} focos de violencia o tensión</h2>
    <p class="note lead">Las muertes son las registradas por la Universidad de Uppsala en los últimos 12 meses${S.forecast ? `, hasta ${month(S.forecast.through, { month: 'long', year: 'numeric' })}` : ''}, e incluyen toda la violencia organizada de la zona. En las tensiones entre países, la barra mide hostilidad en las noticias de esta semana.</p>
    <div class="filters"><select data-ui="kind" aria-label="Tipo">${options([['', 'Todos los tipos'], ...Object.entries(KINDS).map(([k, v]) => [k, v.plural])], ui.kind)}</select>
    <select data-ui="sort" aria-label="Orden">${options([['deaths', 'Más muertes'], ['next', 'Más esperadas'], ['intensity', 'Más en las noticias'], ['news', 'Más titulares en 48 h']], ui.sort)}</select></div>
    ${ui.kind ? part(ui.kind) : cols(part('guerra'), part('insurgencia') + part('tension'))}
    <details><summary>Fuentes de los datos</summary>
      <p>Muertes: <a href="https://ucdp.uu.se/" target="_blank" rel="noopener noreferrer">Uppsala Conflict Data Program</a> (CC BY 4.0), resumidas por país y mes. Hechos y trato entre países: <a href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">The GDELT Project</a>. Barcos: ${ext('https://portwatch.imf.org/', 'FMI, PortWatch')}. Armas: ${ext('https://www.sipri.org/databases/armstransfers', 'SIPRI')}. Comercio: ${ext('https://comtradeplus.un.org/', 'ONU, Comtrade')}. Países: GeoNames (CC BY 4.0) y Natural Earth. Los titulares pertenecen a cada medio.</p>
      <p>Los pronósticos son estimaciones estadísticas. No sirven para decidir viajes ni cuestiones de seguridad personal.</p>
      <p><a href="https://github.com/darthfafo/FWAR" target="_blank" rel="noopener noreferrer">Código y método completo</a></p></details>`;
}

function tollBlock(c) {
  const d = c.deaths, F = S.forecast; if (!d || !F) return '';
  const parts = d.parts.map((i) => F.countries.find((x) => x.iso === i)).filter(Boolean), one = parts.length === 1 && parts[0];
  const diff = d.prev12 >= 50 ? (d.last12 - d.prev12) / d.prev12 : null;
  const trend = diff === null ? '' : diff > 1 ? `${nf(1).format(d.last12 / d.prev12)} veces las del año previo` : Math.abs(diff) < 0.1 ? 'Casi igual que el año previo' : `${pct(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que el año previo`;
  return `<dl class="kv"><div><dt>Muertes en 12 meses</dt><dd>${nf().format(d.last12)}<small>${trend}</small></dd></div>
    <div><dt>Próximos 3 meses</dt><dd>${d.mid < 5 ? 'Pocas o ninguna' : `Unas ${about(d.mid)}`}<small>${one && d.mid >= 5 ? `Margen: ${range(one)}. ` : ''}${nf().format(d.last3)} en los últimos 3 meses con datos</small></dd></div></dl>${c.outlook?.alert ? `<p class="alert">${esc(c.outlook.alert)}</p>` : ''}
    ${parts.length > 1 ? `<table class="lead"><thead><tr><th>País</th><th class="num">12 meses</th><th class="num">Próximos 3</th></tr></thead><tbody>${parts.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${nf().format(p.last12)}</td><td class="num">${about(p.mid)}<small class="rng">${range(p)}</small></td></tr>`).join('')}</tbody></table>` : ''}
    <h3>Muertes por año desde 1989</h3><p class="note">Toda la violencia organizada en ${esc(d.parts.map((i) => F.countries.find((x) => x.iso === i)?.name ?? i).join(', '))}. Los datos de ${F.through.slice(0, 4)} son preliminares. Un hecho que dura varios meses se cuenta en el mes en que terminó.</p><div id="deaths"></div>`;
}
const range = (p) => `${about(p.lo)} a ${about(p.hi)}`;

/* Bitácora: qué se sumó en cada versión. */
const LOGS = [['', 'Todo'], ['estrategico', 'Estratégico'], ['tecnico', 'Técnico']];
function logPanel() {
  if (!LOG) { get('api/log').then((l) => { LOG = l; if (view.tab === 'bitacora') render(); }).catch(() => { const e = $('#logwait'); if (e) e.textContent = 'No se pudo cargar la bitácora.'; }); return '<h2>Bitácora</h2><p class="lead" id="logwait">Cargando…</p>'; }
  const k = LOGS.some(([x]) => x === view.id) ? view.id ?? '' : '', E = LOG.entries, n = (f) => E.reduce((a, e) => a + (e[f]?.length ?? 0), 0);
  const items = (l) => `<ul class="log">${l.map((x) => `<li><b>${x.go && x.go !== 'bitacora' ? `<button type="button" class="link" data-go="${esc(x.go)}">${esc(x.t)}</button>` : esc(x.t)}</b><p>${esc(x.d)}</p></li>`).join('')}</ul>`;
  const S1 = (e) => `<h4>Estratégico</h4>${e.strategic.length ? items(e.strategic) : '<p class="note">Sin aspectos nuevos: fue una mejora de lectura.</p>'}`, T1 = (e) => `<h4>Técnico</h4>${items(e.technical)}${e.tried ? `<h4>Se probó y no se usa</h4>${items(e.tried)}` : ''}`;
  const head = (e) => `<h3>${esc(e.title)}</h3><p class="note">Versión ${esc(e.v)} · ${isoDay(e.date)} ${e.date.slice(0, 4)}</p>`;
  const list = E.filter((e) => k !== 'estrategico' || e.strategic.length).map((e) => `<section class="sec">${head(e)}${k === 'estrategico' ? items(e.strategic) : k === 'tecnico' ? T1(e).replace('<h4>Técnico</h4>', '') : cols(S1(e), T1(e))}</section>`).join('');
  return `<h2>Bitácora: qué se sumó en cada versión</h2>
    <p class="lead">${n('strategic')} aspectos estratégicos y ${n('technical')} técnicos en ${E.length} versiones. Lo estratégico dice qué se tiene en cuenta al leer un conflicto; lo técnico, cómo lo hace el tablero.</p>
    <div class="logseg">${segment('log', LOGS, k, 'Qué aspectos')}</div>
    ${list}${k === 'tecnico' ? '' : `<section class="sec"><h3>Qué falta mirar</h3>${items(LOG.next)}</section>`}`;
}

/* Indicadores de contexto: desplazados, internet, petróleo y gasto militar. */
const INDS = [['', 'Desplazados'], ['hambre', 'Hambre'], ['inflacion', 'Inflación'], ['desastres', 'Desastres y brotes'], ['focos', 'Focos de calor'], ['golpes', 'Golpes de Estado'], ['internet', 'Internet'], ['gps', 'GPS'], ['ciberataques', 'Ciberataques'], ['sanciones', 'Sanciones'], ['elecciones', 'Elecciones'], ['militar', 'Gasto militar'], ['nuclear', 'Ojivas nucleares'], ['petroleo', 'Petróleo']];
const big = (n) => { const m = n / 1e6; return n >= 1e6 ? `${nf(m < 100 ? 1 : 0).format(m).replace(/,0$/, '')}\u00a0${m.toFixed(1) === '1.0' ? 'millón' : 'millones'}` : n >= 1e4 ? `${nf().format(n / 1e3)}\u00a0mil` : nf().format(n); };
const filesOf = (iso) => S.conflicts.filter((c) => c.theatre.includes(iso));
const personOf = (iso) => IND?.people?.list.find((x) => x.iso === iso), milOf = (iso) => IND?.mil?.list.find((x) => x.iso === iso), netOf = (iso) => IND?.net?.list.find((x) => x.iso === iso), foodOf = (iso) => IND?.food?.find((x) => x.iso === iso), nukeOf = (iso) => IND?.nuke?.list.find((x) => x.iso === iso), gpsOf = (iso) => IND?.gps?.list.find((x) => x.iso === iso), sancOf = (iso) => IND?.sanc?.find((x) => x.iso === iso), votesOf = (iso) => IND?.vote?.filter((x) => x.iso === iso) ?? [];
const priceOf = (iso) => IND?.prices?.list.find((x) => x.iso === iso);
const infl = (v) => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(Math.abs(v) < 10 ? 1 : 0).format(Math.abs(v))}\u00a0%`);
const ymLong = (t) => new Date(`${t}-15T12:00Z`).toLocaleDateString('es', { month: 'short', year: 'numeric' });
// En una ficha cuentan los brotes, las alertas naranjas y rojas, y lo que ya dejó 10 muertes o más. Un brote va antes que una alerta naranja, que suele ser una sequía de media región.
const nearHaz = (c) => hazList().filter((h) => h.isos.some((i) => c.theatre.includes(i)) && (h.level || h.k === 'ill' || h.dead >= 10)).sort((a, b) => (b.k === 'ill' ? 1.5 : b.level) - (a.k === 'ill' ? 1.5 : a.level) || (b.dead ?? 0) - (a.dead ?? 0));
const spell = (x) => { const f = (d, o) => new Date(`${d}T12:00Z`).toLocaleDateString('es', o), same = x.from.slice(0, 4) === x.to.slice(0, 4); return `${f(x.from, { month: 'short', ...(same ? {} : { year: 'numeric' }) })} a ${f(x.to, { month: 'short', year: 'numeric' })}`; };
const sumPeople = (isos) => isos.map(personOf).filter(Boolean).reduce((a, x) => ({ total: a.total + x.total, out: a.out + x.out, in: a.in + (x.in ?? 0), prev: a.prev + (x.prev ?? 0), cmp: a.cmp && x.src !== 'IDMC' }), { total: 0, out: 0, in: 0, prev: 0, cmp: true });
const halfway = () => (IND.people.mid ? 'mediados' : 'fines');
const netState = (x) => (x.long ? { k: 'now', text: 'Apagón prolongado' } : x.list[0]?.open ? { k: 'now', text: 'Posible corte en curso' } : x.list.length ? { k: 'past', text: `Posible corte el ${dayMs(x.list[0].from)}` } : { k: '', text: 'Sin cortes detectados' });
const dayMs = (t) => new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const lasted = (h) => (h < 48 ? `${h} h` : `${nf().format(h / 24)} días`);
const gdp = (x) => (x == null ? '–' : `${nf(1).format(x)}\u00a0%`);
const flag = (iso) => `<img class="flag" src="flags/${iso}.svg" alt="" loading="lazy" width="20" height="15">`;
const who = (iso, html) => `<span class="who">${flag(iso)}<span>${html}</span></span>`;
const emblem = (id) => `<img class="emblem" src="emblems/${id}.webp" alt="" loading="lazy">`;
const nameLink = (x) => { const f = filesOf(x.iso)[0]; return who(x.iso, f ? `<button type="button" class="link" data-go="conflictos/${f.id}">${esc(x.name)}</button>` : esc(x.name)); };
function indLines(iso) {
  const p = personOf(iso), m = milOf(iso), n = netOf(iso), s = n && netState(n);
  return `${p?.total >= 1e4 ? `<p>${big(p.total)} ${p.total >= 1e6 ? 'de ' : ''}desplazados y refugiados</p>` : ''}${m?.gdp != null ? `<p>Gasto militar: ${gdp(m.gdp)} de su economía</p>` : ''}${s?.k ? `<p>Internet: ${s.text.toLowerCase()}</p>` : ''}${foodOf(iso) ? `<p>Crisis alimentaria: ${big(foodOf(iso).n)} ${foodOf(iso).n >= 1e6 ? 'de ' : ''}personas</p>` : ''}${priceOf(iso)?.food != null ? `<p>Precio de los alimentos: ${infl(priceOf(iso).food)} en un año</p>` : ''}${hazList().filter((h) => h.isos.includes(iso)).slice(0, 3).map((h) => `<p>${esc(hazName(h, true))}${h.level ? `: alerta ${h.level === 2 ? 'roja' : 'naranja'}` : ''}</p>`).join('')}${coupLine(iso)}${gpsOf(iso)?.p >= 0.05 ? `<p>GPS: ${pct(gpsOf(iso).p)} de los aviones con mala señal</p>` : ''}${nukeOf(iso) ? `<p>Ojivas nucleares: ${nf().format(nukeOf(iso).n)}</p>` : ''}${sancOf(iso) ? `<p>Sanciones: ${sancBy(sancOf(iso))}</p>` : ''}${votesOf(iso).slice(0, 1).map((x) => `<p>Elecciones: ${voteDay(x.t)}</p>`).join('')}`;
}
// En la ficha de un conflicto: solo lo que se puede atribuir a sus países.
function contextBlock(c) {
  if (!IND?.mil) return '';
  const P = c.type === 'tension' ? null : sumPeople(c.theatre), nets = c.theatre.map(netOf).filter(Boolean), cut = nets.filter((n) => netState(n).k);
  const M = [...new Set([...c.a, ...c.b].map((x) => x.iso).concat(c.theatre))].map((iso) => ({ iso, name: countryName(iso), ...milOf(iso), n: nukeOf(iso)?.n ?? 0 })).filter((x) => x.gdp != null || x.n).sort((a, b) => b.n - a.n || b.gdp - a.gdp).slice(0, 5), box = (t, d, s, k) => `<div><dt><button type="button" class="link" data-ind="${k}">${t}</button></dt><dd>${d}<small>${s}</small></dd></div>`;
  // IDMC no publica datos de mitad de año: con sus números no se puede comparar con el cierre anterior.
  const diff = P?.prev && P.cmp ? P.total / P.prev - 1 : null, was = `a fines de ${IND.people?.year - 1}`;
  const trend = diff === null ? '' : Math.abs(diff) < 0.02 ? `. Casi igual que ${was}` : diff > 1 ? `. ${nf(1).format(diff + 1)} veces los que había ${was}` : `. ${pct(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que ${was}`;
  const a = P?.total >= 1e4 ? box('Desplazados y refugiados', big(P.total), `${P.in ? `${big(P.in)} dentro de su país y ${big(P.out)} afuera` : 'Solo quienes salieron: no hay conteo dentro del país'}${trend}${c.theatre.length > 1 ? '. Suma de los países de la zona' : ''}`, '') : '';
  const b = nets.length ? box('Internet', cut.length ? netState(cut[0]).text : 'Sin cortes detectados', cut.length ? `${esc(cut.map((n) => n.name).join(', '))}${cut[0].list[0]?.open ? `. Desde el ${dayMs(cut[0].list[0].from)}` : ''}` : 'En el último mes', 'internet') : '';
  const F = c.type === 'tension' ? [] : c.theatre.map(foodOf).filter(Boolean), fn = F.reduce((a, x) => a + x.n, 0), G = c.theatre.map(gpsOf).filter((x) => x?.p >= 0.05).sort((a, b) => b.p - a.p);
  const f = fn >= 1e5 ? box('En crisis alimentaria', big(fn), `${F.length > 1 ? `Suma de ${esc(F.map((x) => x.name).join(', '))}` : `${pct(F[0].share)} de la población analizada, ${spell(F[0])}`}${F.some((x) => x.worst) ? `. ${big(F.reduce((a, x) => a + x.worst, 0))} en catástrofe` : ''}`, 'hambre') : '';
  const g = G.length ? box('Interferencia de GPS', pct(G[0].p), `de los aviones sobre ${esc(G[0].name)} informó mala señal en la última semana`, 'gps') : '';
  const X = c.a.map((x) => x.iso), Y = c.b.map((x) => x.iso), cy = IND.cyber?.list.filter((x) => (x.from.some((i) => X.includes(i)) && x.to.some((i) => Y.includes(i))) || (x.from.some((i) => Y.includes(i)) && x.to.some((i) => X.includes(i)))).length ?? 0;
  const h = cy ? box('Ciberataques entre las partes', cy, 'atribuidos a un Estado en los últimos 12 meses', 'ciberataques') : '';
  const sa = [...new Set([...X, ...Y, ...c.theatre])].map(sancOf).filter(Boolean).slice(0, 3), s = sa.length ? box('Sanciones', esc(sa.map((x) => x.name).join(', ')), sa.map((x) => (sa.length > 1 ? `${esc(x.name)}: ${sancBy(x)}` : `De ${sancBy(x)}`)).join('. '), 'sanciones') : '';
  const vo = c.theatre.flatMap(votesOf).sort((p, q) => (p.t.length === 4) - (q.t.length === 4) || p.t.localeCompare(q.t))[0], e = vo ? box('Próxima elección', voteDay(vo.t), `${esc(vo.name)}: ${ballot(vo.what)}`, 'elecciones') : '';
  const pr = c.theatre.map(priceOf).filter((x) => x?.food >= 10).sort((x, y) => y.food - x.food), i = pr.length ? box('Precio de los alimentos', infl(pr[0].food), `en un año en ${esc(pr[0].name)}, ${ymLong(pr[0].at)}${pr.length > 1 ? `. También ${esc(pr.slice(1, 4).map((x) => `${x.name} (${infl(x.food)})`).join(', '))}` : ''}`, 'inflacion') : '';
  const hz = nearHaz(c), d = hz.length ? box('Desastres y brotes', esc(hazName(hz[0], true)), `${esc(hazInfo(hz[0]))}${hz.length > 1 ? `. También: ${esc([...new Set(hz.slice(1, 5).map((h) => hazName(h, true).replace(/^(Inund|Sequ|Terrem|Incend|Erup|Fiebre)/, (w) => w.toLowerCase())))].join(', '))}` : ''}`, 'desastres') : '';
  const cp = (IND.coup?.list ?? []).filter((x) => x[0] >= tenYears() && c.theatre.includes(x[1])), w = cp.filter((x) => x[2]), j = cp.length ? box('Golpes de Estado', w.length ? `${w.length} ${w.length === 1 ? 'triunfó' : 'triunfaron'}` : 'Solo intentos', `${cp.length} ${cp.length === 1 ? 'intento' : 'intentos'} desde ${tenYears().slice(0, 4)}. El último: ${esc(countryName(cp[0][1]))}, ${ymLong(cp[0][0].slice(0, 7))}, ${cp[0][2] ? 'triunfó' : 'fracasó'}`, 'golpes') : '';
  const nf0 = nearFire(c), q = nf0.length ? box('Focos de calor', nf0.length === 1 ? 'Un lugar' : `${nf0.length} lugares`, `${esc(nf0.slice(0, 3).map((x) => x.name).join(', '))}. Fuego cerca de un sitio sensible en la última semana, sin causa confirmada`, 'focos') : '';
  return `${a || b || s || e || i || d || j || q ? `<dl class="kv">${a}${f}${i}${d}${q}${b}${g}${h}${s}${j}${e}</dl>` : ''}${M.length ? `<h3>Gasto militar${M.some((x) => x.n) ? ' y ojivas nucleares' : ''}</h3><table class="lead"><thead><tr><th>País</th><th class="num">De su economía</th><th class="num">En ${IND.mil.before}</th>${M.some((x) => x.n) ? '<th class="num">Ojivas</th>' : ''}</tr></thead><tbody>${M.map((x) => `<tr><td>${who(x.iso, esc(x.name))}</td><td class="num"><b>${gdp(x.gdp)}</b></td><td class="num">${gdp(x.gdp5)}</td>${M.some((y) => y.n) ? `<td class="num">${x.n ? nf().format(x.n) : '–'}</td>` : ''}</tr>`).join('')}</tbody></table><p class="note">Datos de ${IND.mil.year}: SIPRI${M.some((x) => x.n) ? '. Ojivas: FAS' : ''}. <button type="button" class="link" data-ind="militar">Ver todos</button></p>` : ''}`;
}
function indicatorPanel() {
  const k = INDS.some(([x]) => x === view.sub) ? view.sub : '', top = `${segment('list', LISTS, 'indicadores', 'Qué ver')}<div class="wrapseg">${segment('ind', INDS, k ?? '', 'Qué indicador')}</div>`;
  const body = { '': peoplePanel, internet: netPanel, petroleo: oilPanel, inflacion: pricePanel, desastres: hazPanel, focos: firePanel, golpes: coupPanel, militar: milPanel, hambre: foodPanel, gps: gpsPanel, nuclear: nukePanel, ciberataques: cyberPanel, sanciones: sancPanel, elecciones: votePanel }[k ?? '']();
  return top + (body ?? '<h2>Todavía no hay datos</h2><p class="lead">La fuente no respondió. Se vuelve a intentar en la próxima actualización.</p>');
}
function peoplePanel() {
  const P = IND?.people; if (!P) return null;
  const total = P.list.reduce((a, x) => a + x.total, 0), l = P.list.slice(0, 25), top = P.list[0];
  const open = (x) => `<tr class="open"><td colspan="3"><p>${x.in ? `<b>${big(x.in)}</b> dentro del país (${x.src}, ${x.src === 'ACNUR' ? halfway() : 'fines'} de ${x.inYear}) y ` : 'Sin conteo de desplazados dentro del país. '}<b>${big(x.out)}</b> en otros países.</p>
    <div class="chart">${plot(x.series.map((s) => ({ v: s.v, tip: `${s.y}${s.y === x.year && P.mid ? ', a mitad de año' : ''}: ${big(s.v)}` })), { kind: 'line', label: `Desplazados de ${x.name} desde ${x.series[0].y}`, fmt: (v) => (v ? big(v).replace(/\u00a0mill.*/, '\u00a0M') : '0'), ticks: [0, Math.floor(x.series.length / 2), x.series.length - 1].map((i) => [i, x.series[i].y]) })}</div>
    ${filesOf(x.iso).map((c) => `<p><button type="button" class="link" data-go="conflictos/${c.id}">Ver ficha: ${esc(c.name)}</button></p>`).join('')}</td></tr>`;
  return `<h2>Unos ${big(total)} de personas tuvieron que dejar su casa; ${esc(top.name)} es el mayor caso</h2>
    ${cols(`<p class="note lead">Por país de origen, a ${halfway()} de ${P.year}. Incluye a quienes siguen en su país y a quienes cruzaron una frontera. Tocá un país para ver su evolución.</p>
    <table class="tap"><thead><tr><th>Origen</th><th class="num">Total</th><th class="num">Afuera</th></tr></thead><tbody>${l.map((x) => `<tr data-people="${x.iso}"><td>${who(x.iso, `<button type="button" class="link" aria-expanded="${ui.ind === x.iso}">${esc(x.name)}</button>`)}</td><td class="num"><b>${big(x.total)}</b></td><td class="num">${big(x.out)}</td></tr>${ui.ind === x.iso ? open(x) : ''}`).join('')}</tbody></table>`, `<h3>Por qué importa</h3>
    <p>Las muertes muestran los combates; los desplazados, a cuánta gente le cambió la vida. También anticipan presión sobre los países vecinos, que reciben a la mayoría.</p>
    <h3>Qué tener en cuenta</h3>
    <p>De Irán no hay conteo de desplazados internos, aunque hay guerra. Que un país no figure no significa que no los tenga.</p>
    <p>No incluye a los casi 6 millones de refugiados palestinos que registra otra agencia, UNRWA. Entre los venezolanos, la mayoría no se fue por un conflicto armado.</p>
    <p class="note">Fuentes: ${ext('https://www.unhcr.org/refugee-statistics/', 'ACNUR')} e ${ext('https://www.internal-displacement.org/', 'IDMC')}. Para los desplazados internos se usa el conteo de ACNUR si es casi completo; si no, el de IDMC, que es del cierre del año anterior.</p>`)}`;
}
const netChart = (d) => {
  const hab = [...d.map((x) => x[1])].sort((a, b) => a - b)[Math.floor(d.length * 0.75)], first = d.length - 1;
  return d.length < 60 ? '<p class="note">No hay suficiente historia para este país.</p>' : `<div class="chart">${plot(d.map(([t, v]) => ({ v: v / hab, tip: `${isoDay(t)} ${t.slice(0, 4)}: ${pct(v / hab)} de lo habitual` })), { kind: 'line', label: 'Redes que responden, frente a lo habitual', fmt: (v) => pct(v), ticks: [0, Math.floor(first / 2), first].map((i) => [i, month(d[i][0].replaceAll('-', ''))]) })}</div>`;
};
function netPanel() {
  const N = IND?.net; if (!N) return null;
  const l = N.list.filter((x) => netState(x).k).sort((a, b) => (b.list[0]?.from ?? 9e15) - (a.list[0]?.from ?? 9e15)), now = l.filter((x) => netState(x).k === 'now');
  const names = now.slice(0, 3).map((x) => x.name), h = now.length ? `Posible corte de internet en curso: ${names.join(', ')}${now.length > 3 ? ` y ${now.length - 3} más` : ''}` : l.length ? `Ningún corte nacional en curso; hubo ${l.length === 1 ? 'un país con un corte posible' : `${l.length} países con cortes posibles`} en el último mes` : 'Ningún corte nacional detectado en el último mes';
  const C = N.list.filter((x) => x.chart && (filesOf(x.iso).length || netState(x).k)); if (!C.some((x) => x.iso === ui.netc)) ui.netc = C[0]?.iso;
  return `<h2>${esc(h)}</h2>
    ${cols(`<p class="note lead">Se cuenta un corte posible cuando las redes que responden en un país caen ${pct(N.drop)} o más durante al menos ${N.hours} horas, o a la mitad durante una hora. Actualizado: ${new Date(N.at).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>
    ${l.length ? `<table><thead><tr><th>País</th><th>Empezó</th><th class="num">Duró</th><th class="num">Caída</th></tr></thead><tbody>${l.map((x) => { const o = x.list[0]; return `<tr><td>${nameLink(x)}${x.list.length > 1 ? `<br><small class="note">${x.list.length} episodios; este es el último</small>` : ''}</td><td>${o ? dayMs(o.from) : 'Hace semanas'}</td><td class="num">${o ? (o.open ? 'Sigue' : lasted(o.hours)) : 'Sigue'}</td><td class="num">${o ? pct(o.drop) : '–'}</td></tr>`; }).join('')}</tbody></table>` : ''}
    <h3>Un año de conexión</h3><div class="filters"><select data-ui="netc" aria-label="País">${options(C.map((x) => [x.iso, x.name]), ui.netc)}</select></div><div id="netc"><p class="note">Cargando…</p></div>
    <p class="note">100 % es lo habitual en el año. Un escalón que no se recupera suele ser un cambio en las redes o en la medición, no un apagón.</p>`, `<h3>Por qué importa</h3>
    <p>Un gobierno puede cortar internet para frenar protestas o esconder una represión. También se cae por ataques a la red eléctrica o a los cables submarinos.</p>
    <p>En 2026, Irán estuvo casi desconectado en enero y de marzo a fines de mayo. Se ve en el gráfico.</p>
    <p><button type="button" class="link" data-route="cables">Ver los cables submarinos</button></p>
    <h3>Qué no muestra</h3>
    <p>No distingue un corte ordenado de una falla técnica. Tampoco ve cortes en una sola ciudad, bloqueos de redes sociales ni conexiones lentas. En países con muy pocas redes medidas, como Etiopía, Yemen o Eritrea, puede no detectar nada.</p>
    <p class="note">Fuente: ${ext('https://ioda.inetintel.cc.gatech.edu/', 'IODA')}, Instituto de Tecnología de Georgia. El cálculo de cortes es de FWAR.</p>`)}`;
}
function foodPanel() {
  const L = IND?.food; if (!L) return null;
  const worst = L.filter((x) => x.worst).sort((a, b) => b.worst - a.worst), rate = [...L].sort((a, b) => b.share - a.share)[0], l = ui.food === 'n' ? L : [...L].sort((a, b) => b.share - a.share);
  return `<h2>${worst.length ? `Hambre catastrófica, registrada o prevista, en ${esc(worst.map((x) => x.name).join(', ').replace(/, ([^,]*)$/, ' y $1'))}` : `En ${esc(rate.name)}, ${pct(rate.share)} de la población no come lo suficiente`}</h2>
    ${cols(`<p class="note lead">Personas en crisis alimentaria o peor: no comen lo suficiente, o venden lo que tienen para hacerlo. Cada país tiene su propio período.</p>
    <div class="filters"><select data-ui="food" aria-label="Orden">${options([['', 'Mayor parte de la población'], ['n', 'Mayor cantidad de personas']], ui.food)}</select></div>
    <table><thead><tr><th>País</th><th class="num">Personas</th><th class="num">Parte</th><th class="num">En catástrofe</th></tr></thead><tbody>${l.slice(0, 25).map((x) => `<tr><td>${nameLink(x)}<br><small class="note">${spell(x)}${x.part < 0.7 ? `; cubre al ${pct(x.part)} del país` : ''}</small></td><td class="num"><b>${big(x.n)}</b></td><td class="num">${pct(x.share)}</td><td class="num">${x.worst ? big(x.worst) : '–'}</td></tr>`).join('')}</tbody></table>`, `<h3>Por qué importa</h3>
    <p>En muchas guerras el hambre mata más que las balas, y esas muertes no están en el conteo del tablero. También puede ser un arma: cercar una ciudad o frenar la ayuda.</p>
    <p>Además avisa: cuando falta comida crecen los saqueos, los desplazamientos y el reclutamiento de los grupos armados.</p>
    <h3>Qué tener en cuenta</h3>
    <p>Las cifras de países distintos no son del mismo momento, y varias son proyecciones. «Parte» es sobre la población analizada, que a veces no es todo el país: en Yemen, menos de un tercio.</p>
    <p>Que un país no figure no significa que no haya hambre. Etiopía no tiene un cálculo publicado en esta base desde 2021, y de Ucrania, Siria, Myanmar y Corea del Norte no hay.</p>
    <p class="note">Fuente: ${ext('https://data.humdata.org/dataset/global-acute-food-insecurity-country-data', 'Clasificación Integrada de las Fases (CIF)')}. Crisis o peor es fase 3 o más; catástrofe, fase 5.</p>`)}`;
}
function gpsPanel() {
  const G = IND?.gps; if (!G) return null;
  const l = G.list.slice(0, 22), T = G.list.filter((x) => x.p >= 0.1), move = (x) => (x.prev === null ? '–' : Math.abs(x.p - x.prev) < 0.01 ? 'igual' : pct(x.prev));
  return `<h2>${T.length ? `Sobre ${esc(T[0].name)}, el ${pct(T[0].p)} de los aviones informó mala señal de GPS` : 'Sin zonas con interferencia alta de GPS esta semana'}</h2>
    ${cols(`<p class="note lead">Parte de los aviones que informó mala señal de navegación, del ${isoDay(G.from)} al ${isoDay(G.to)}. El mapa marca las zonas donde pasa el 10 %.</p>
    <table><thead><tr><th>Zona</th><th class="num">Con mala señal</th><th class="num">Semana previa</th></tr></thead><tbody>${l.map((x) => `<tr><td>${x.sea ? esc(x.name) : nameLink(x)}</td><td class="num"><b>${pct(x.p)}</b></td><td class="num">${move(x)}</td></tr>`).join('')}</tbody></table>`, `<h3>Por qué importa</h3>
    <p>Bloquear o falsear el GPS es una forma de defensa contra drones y misiles. Por eso suele señalar actividad militar, también en países que no están en guerra, como los bálticos.</p>
    <p>Además pone en riesgo a aviones y barcos civiles, que pueden desviarse o aparecer en un lugar falso.</p>
    <p><button type="button" class="link" data-route="">Ver el tráfico de barcos</button></p>
    <h3>Qué no muestra</h3>
    <p>No dice quién interfiere ni por qué. Un avión puede perder señal por una maniobra, como pasa con los de entrenamiento en Texas.</p>
    <p>Donde casi no vuelan aviones civiles no hay datos: Sudán, Yemen y Líbano no aparecen, y de Irán hay pocos.</p>
    <p class="note">Fuente: ${ext('https://gpsjam.org/', 'GPSJAM')}, con datos de airplanes.live y ADS-B Exchange. El cálculo por zona es de FWAR.</p>`)}`;
}
function nukePanel() {
  const N = IND?.nuke; if (!N) return null;
  const total = N.list.reduce((a, x) => a + x.n, 0), two = N.list.slice(0, 2), up = [...N.list].filter((x) => x.before).sort((a, b) => (b.n - b.before) - (a.n - a.before))[0], has = (l) => l.filter((x) => nukeOf(x.iso)).map((x) => x.name);
  const F = S.conflicts.map((c) => ({ c, a: has(c.a), b: has(c.b), sa: has(c.backA), sb: has(c.backB) })), face = F.filter((x) => (x.a.length && (x.b.length || x.sb.length)) || (x.b.length && x.sa.length)).map((x) => ({ ...x, direct: x.a.length && x.b.length })).sort((p, q) => !!q.direct - !!p.direct), side = (d, s) => [...d, ...s.map((n) => `${n} (apoyo)`)].join(', ');
  const open = (x) => `<tr class="open"><td colspan="3"><div class="chart">${plot(x.series.map(([y, v]) => ({ v, tip: `${y}: ${nf().format(v)}` })), { kind: 'line', label: `Ojivas de ${x.name}`, fmt: (v) => nf().format(v), ticks: [0, Math.floor(x.series.length / 2), x.series.length - 1].map((i) => [i, x.series[i][0]]) })}</div></td></tr>`;
  return `<h2>${esc(two[0].name)} y ${esc(two[1].name)} tienen el ${pct((two[0].n + two[1].n) / total)} de las ojivas; ${esc(up.name)} es quien más suma</h2>
    ${cols(`<p class="note lead">Ojivas asignadas a las fuerzas armadas en ${N.year}, sin contar las retiradas. Tocá un país para ver su historia.</p>
    <table class="tap"><thead><tr><th>País</th><th class="num">Ojivas</th><th class="num">En ${N.year - 10}</th></tr></thead><tbody>${N.list.map((x) => `<tr data-people="${x.iso}"><td>${who(x.iso, `<button type="button" class="link" aria-expanded="${ui.ind === x.iso}">${esc(x.name)}</button>`)}</td><td class="num"><b>${nf().format(x.n)}</b></td><td class="num">${x.before ? nf().format(x.before) : '–'}</td></tr>${ui.ind === x.iso ? open(x) : ''}`).join('')}</tbody></table>
    <h3>Conflictos con armas nucleares de los dos lados</h3>
    <table><thead><tr><th>Conflicto</th><th>Un lado</th><th>El otro</th></tr></thead><tbody>${face.map((x) => `<tr><td><button type="button" class="link" data-go="conflictos/${x.c.id}">${esc(x.c.name)}</button></td><td>${esc(side(x.a, x.sa))}</td><td>${esc(side(x.b, x.sb))}</td></tr>`).join('')}</tbody></table><p class="note">«Apoyo» es el respaldo de otro Estado a una de las partes: armas, un pacto de defensa o tropas.</p>`, `<h3>Por qué importa</h3>
    <p>Un choque entre potencias nucleares tiene un riesgo que no se mide en muertes pasadas. Eso frena ataques directos, pero también protege a quien ataca a un tercero.</p>
    <p>Lo que más cambia el equilibrio no es el total, sino quién crece, y quién podría sumarse si pierde la protección de un aliado.</p>
    <h3>Qué tener en cuenta</h3>
    <p>Son estimaciones: las cifras reales son secretas, e Israel no confirma ni niega tenerlas. No muestran cuántas están listas para usarse ni su potencia.</p>
    <p class="note">Fuente: ${ext('https://fas.org/initiative/status-world-nuclear-forces/', 'Federación de Científicos Estadounidenses')}, a través de ${ext('https://ourworldindata.org/grapher/nuclear-warhead-stockpiles', 'Our World in Data')} (CC BY). Se actualiza una vez por año.</p>`)}`;
}
const MEASURES = { armas: 'armas', economia: 'comercio o finanzas', bienes: 'bienes congelados', viajes: 'prohibición de viajar' };
const sancBy = (x) => [x.un && 'la ONU', x.eu && 'la Unión Europea', x.us && 'Estados Unidos'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1');
function sancPanel() {
  const L = IND?.sanc; if (!L) return null;
  const all = L.filter((x) => x.un && x.eu && x.us), yes = (v) => (v ? 'Sí' : '–');
  return `<h2>${all.length} países tienen sanciones de la ONU, la Unión Europea y Estados Unidos a la vez</h2>
    ${cols(`<p class="note lead">Medidas vigentes por la situación en cada país. La última columna cuenta las personas, empresas, barcos y aviones que Estados Unidos tiene en su lista.</p>
    <table><thead><tr><th>País</th><th>ONU</th><th>UE</th><th class="num nw">EE. UU.</th></tr></thead><tbody>${L.map((x) => `<tr><td>${nameLink(x)}${x.m.length ? `<br><small class="note">${x.m.map((k) => MEASURES[k]).join(', ').replace(/^./, (s) => s.toUpperCase())}</small>` : ''}</td><td>${yes(x.un)}</td><td>${yes(x.eu)}</td><td class="num">${x.us ? nf().format(x.us) : '–'}</td></tr>`).join('')}</tbody></table>`, `<h3>Por qué importa</h3>
    <p>Las sanciones son presión sin combates. Muestran quién considera a quién una amenaza, y empujan a los sancionados a apoyarse entre ellos: Rusia usó en Ucrania drones de Irán y munición de Corea del Norte.</p>
    <p>Las de la ONU obligan a todos los países y necesitan que ninguna potencia del Consejo de Seguridad las vete. Por eso son menos, y Rusia no las tiene.</p>
    <h3>Qué tener en cuenta</h3>
    <p>No siempre son contra el gobierno: en Haití o Somalia apuntan a grupos armados. Un país puede figurar por pocas personas.</p>
    <p>No están las sanciones de otros países, como las de China o Rusia, ni las que no se refieren a un país, como las de terrorismo o drogas.</p>
    <p class="note">Fuentes: ${ext('https://www.sanctionsmap.eu/', 'mapa de sanciones de la Unión Europea')}, que incluye las de la ONU, y ${ext('https://ofac.treasury.gov/specially-designated-nationals-and-blocked-persons-list-sdn-human-readable-lists', 'Departamento del Tesoro de Estados Unidos')}.</p>`)}`;
}
const BALLOT = { P: 'presidente', L: 'parlamento', R: 'referéndum' };
const ballot = (w) => [...w].map((k) => BALLOT[k]).join(' y ');
const voteDay = (t) => (t.length === 4 ? `${t}, sin fecha` : t.length === 7 ? new Date(`${t}-15T12:00Z`).toLocaleDateString('es', { month: 'short', year: 'numeric' }) : `${isoDay(t)} ${t.slice(0, 4)}`);
function votePanel() {
  const L = IND?.vote; if (!L) return null;
  const hot = L.filter((x) => filesOf(x.iso).length), rest = L.filter((x) => !hot.includes(x)), next = hot.find((x) => filesOf(x.iso).some((c) => c.type !== 'tension')), dead = (iso) => S.forecast?.countries.find((c) => c.iso === iso)?.last12 ?? 0;
  const t = (l, d) => `<table><thead><tr><th>Fecha</th><th>País</th><th>Se vota</th>${d ? '<th class="num">Muertes en 12 meses</th>' : ''}</tr></thead><tbody>${l.map((x) => `<tr><td class="nw">${voteDay(x.t)}</td><td>${nameLink(x)}</td><td>${ballot(x.what)}</td>${d ? `<td class="num">${nf().format(dead(x.iso))}</td>` : ''}</tr>`).join('')}</tbody></table>`;
  return `<h2>${next ? `${esc(next.name)} es el próximo país en conflicto que vota${next.t.length === 10 ? `: el ${new Date(`${next.t}T12:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'long' })}` : ''}` : 'Ningún país en conflicto vota en los próximos 12 meses'}</h2>
    ${cols(`<p class="note lead">Elecciones nacionales de los próximos 12 meses en las que vota la población.</p>${hot.length ? `<h3>En países con un conflicto o una tensión</h3>${t(hot, true)}` : ''}<h3>En el resto</h3>${t(rest)}`, `<h3>Por qué importa</h3>
    <p>Una elección puede abrir una salida o encender un conflicto. La violencia suele subir en la campaña y cuando se discute el resultado.</p>
    <p>También puede cambiar la política hacia una guerra ajena: un gobierno nuevo en Francia o Polonia puede ayudar más o menos a Ucrania.</p>
    <h3>Qué tener en cuenta</h3>
    <p>En países en guerra las fechas se postergan seguido. Sudán del Sur ya movió la suya varias veces. Que haya elección no dice si es libre.</p>
    <p>No están las que decide un parlamento ni las regionales.</p>
    <p class="note">Fuente: ${ext(`https://en.wikipedia.org/wiki/${new Date().getFullYear()}_national_electoral_calendar`, 'calendario electoral de Wikipedia')} (CC BY-SA), que cita la fuente de cada fecha.</p>`)}`;
}
const SECTOR = { gobierno: 'gobierno', defensa: 'defensa y seguridad', energia: 'energía', agua: 'agua', salud: 'salud', finanzas: 'finanzas', transporte: 'transporte', telecomunicaciones: 'telecomunicaciones', industria: 'industria', medios: 'medios', ciencia: 'ciencia y educación' };
const ACT = { robo: 'robo de datos', interrupcion: 'interrupción del servicio', rescate: 'pedido de rescate', intrusion: 'intrusión' };
function cyberPairs() {
  const m = new Map(); for (const x of IND?.cyber?.list ?? []) for (const a of x.from) for (const b of x.to) if (a !== b) { const k = `${a}-${b}`; m.set(k, { a, b, n: (m.get(k)?.n ?? 0) + 1 }); }
  return [...m.values()].sort((p, q) => q.n - p.n);
}
function cyberPanel() {
  const C = IND?.cyber; if (!C) return null;
  const O = C.origin, P = cyberPairs().slice(0, 12), two = (iso) => who(iso, esc(countryName(iso)));
  const act = (x) => { const l = x.a.filter((k) => k !== 'intrusion' || x.a.length === 1).map((k) => ACT[k]); const s = [x.s.map((k) => SECTOR[k]).join(', '), l.join(' e ').replace('robo de datos e pedido', 'robo de datos y pedido')].filter(Boolean).join(': '); return s.charAt(0).toUpperCase() + s.slice(1); };
  return `<h2>${esc(O[0].name)} y ${esc(O[1].name)} son los Estados más señalados por ciberataques: ${O[0].state} y ${O[1].state} en un año</h2>
    ${cols(`<p class="note lead">${nf().format(C.n)} ataques de importancia política o contra servicios esenciales desde el ${isoDay(C.from)} ${C.from.slice(0, 4)}. Solo ${C.known} tienen un país de origen atribuido.</p>
    <h3>De quién a quién</h3><table><thead><tr><th>Origen atribuido</th><th>Blanco</th><th class="num">Ataques</th></tr></thead><tbody>${P.map((p) => `<tr><td>${two(p.a)}</td><td>${two(p.b)}</td><td class="num"><b>${p.n}</b></td></tr>`).join('')}</tbody></table>
    <h3>Los últimos atribuidos a un Estado</h3><table><thead><tr><th>Fecha</th><th>Origen y blanco</th></tr></thead><tbody>${C.list.slice(0, 10).map((x) => `<tr><td class="nw">${isoDay(x.t)}</td><td>${x.from.map(two).join(', ')} → ${x.to.slice(0, 4).map(two).join(', ')}${x.to.length > 4 ? ` y ${x.to.length - 4} más` : ''}<br><small class="note">${act(x)}</small></td></tr>`).join('')}</tbody></table>
    <h3>Quién recibe más</h3><table><thead><tr><th>País</th><th class="num">Todos</th><th class="num">De un Estado</th></tr></thead><tbody>${C.to.slice(0, 12).map((x) => `<tr><td>${nameLink(x)}</td><td class="num"><b>${x.n}</b></td><td class="num">${x.state || '–'}</td></tr>`).join('')}</tbody></table>`, `<h3>Por qué importa</h3>
    <p>Un ciberataque puede cortar la luz, el agua o un hospital sin un disparo. Permite golpear a un rival más fuerte y negar la autoría.</p>
    <p>Suele acompañar a las guerras, y también aparece entre países que no combaten, como China y sus vecinos.</p>
    <h3>Qué tener en cuenta</h3>
    <p>La atribución es una acusación de gobiernos, empresas o medios, no una prueba. «De un Estado» incluye a grupos vinculados con él.</p>
    <p>Se ve más lo que se publica: Estados Unidos y Europa informan mucho; otros países, casi nada. Los casos recientes pueden no estar revisados, y la fecha es la de inicio, a veces aproximada.</p>
    <p class="note">Fuente: ${ext('https://eurepoc.eu/', 'EuRepoC')}, Repositorio Europeo de Ciberincidentes (CC BY-NC 4.0). El resumen es de FWAR.</p>`)}`;
}
const OIL = [['2022-02-24', 'Rusia invade Ucrania'], ['2023-10-07', 'Hamás ataca Israel'], ['2026-02-28', 'Empieza la guerra con Irán']];
function oilPanel() {
  const O = IND?.oil; if (!O?.length) return null;
  const usd = (v) => `US$\u00a0${nf().format(v)}`, [ld, lv] = O.at(-1), before = (d) => O.findLast((x) => x[0] < d), pre = before('2026-02-28'), year = before(`${+ld.slice(0, 4) - 1}${ld.slice(4)}`), since = O.filter((x) => x[0] >= '2026-02-28'), peak = since.reduce((a, x) => (x[1] > a[1] ? x : a), since[0]), diff = lv / pre[1] - 1;
  // Un punto por semana desde 2022: alcanza para leer la tendencia.
  const W = new Map(); for (const [d, v] of O) if (d >= '2022') { const k = Math.floor(Date.parse(d) / 6048e5); (W.get(k) ?? W.set(k, []).get(k)).push([d, v]); }
  const pts = [...W.values()].map((l) => ({ d: l[0][0], v: l.reduce((a, x) => a + x[1], 0) / l.length })), at = (d) => Math.max(0, pts.findLastIndex((p) => p.d <= d));
  return `<h2>El barril cuesta ${usd(lv)}, ${Math.abs(diff) < 0.02 ? 'casi igual que' : `${pct(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que`} antes de la guerra con Irán</h2>
    ${cols(`<p class="note lead">Petróleo Brent, referencia mundial, en dólares. Último dato: ${isoDay(ld)}.</p>
    <div class="chart">${plot(pts.map((p) => ({ v: p.v, tip: `Semana del ${isoDay(p.d)} ${p.d.slice(0, 4)}: ${usd(p.v)}` })), { kind: 'line', label: 'Precio del Brent por semana desde 2022', fmt: (v) => nf().format(v), marks: OIL.map(([d], i) => [at(d), i + 1]), ticks: pts.flatMap((p, i) => (i && p.d.slice(0, 4) !== pts[i - 1].d.slice(0, 4) ? [[i, p.d.slice(0, 4)]] : [])), H: 170 })}</div>
    <ol class="marks">${OIL.map(([d, t]) => `<li>${t}, ${isoDay(d)} ${d.slice(0, 4)}</li>`).join('')}</ol>
    <dl class="kv"><div><dt>Antes de la guerra con Irán</dt><dd>${usd(pre[1])}<small>${isoDay(pre[0])} ${pre[0].slice(0, 4)}</small></dd></div><div><dt>Máximo desde entonces</dt><dd>${usd(peak[1])}<small>${isoDay(peak[0])}</small></dd></div><div><dt>Hace un año</dt><dd>${usd(year[1])}<small>${isoDay(year[0])} ${year[0].slice(0, 4)}</small></dd></div></dl>`, `<h3>Por qué importa</h3>
    <p>El precio resume en un número cuánto teme el mercado que falte petróleo. Si sube, encarece el transporte y los alimentos en todo el mundo, y les da más ingresos a los países que lo exportan, como Rusia.</p>
    <p>No todo movimiento se debe a una guerra: también pesan la demanda, las reservas y lo que decidan los países productores.</p>
    <h3>De dónde puede venir el próximo salto</h3>
    <p><button type="button" class="link" data-route="petroleo">Oleoductos atacados</button><br><button type="button" class="link" data-route="">Barcos por Ormuz y Bab el-Mandeb</button><br><button type="button" class="link" data-go="conflictos/recursos/petroleo">Quién produce el petróleo</button></p>
    <p class="note">Fuente: ${ext('https://www.eia.gov/dnav/pet/pet_pri_spt_s1_d.htm', 'EIA')}, a través de ${ext('https://github.com/datasets/oil-prices', 'DataHub')}. Precio sin descontar la inflación.</p>`)}`;
}
function pricePanel() {
  const P = IND?.prices; if (!P) return null;
  const F = P.list.filter((x) => x.food != null), over = F.filter((x) => x.food >= 20).length, X = P.index, [ld, lv] = X.at(-1), peak = X.reduce((a, x) => (x[1] > a[1] ? x : a), X[0]), year = X.find((x) => x[0] === `${+ld.slice(0, 4) - 1}${ld.slice(4)}`), grain = X.at(-1)[2] / year[2] - 1, oil = X.at(-1)[3] / year[3] - 1;
  const MARKS = [['2022-02', 'Rusia invade Ucrania'], ['2026-02', 'Guerra con Irán']], at = (d) => X.findIndex((x) => x[0] === d), sgn = (n) => `${Math.abs(n) < 0.005 ? 'igual' : `${pct(Math.abs(n))} ${n > 0 ? 'más' : 'menos'}`} que un año antes`;
  const l = ui.infl ? F.filter((x) => S.conflicts.some((c) => c.type !== 'tension' && c.theatre.includes(x.iso))) : F.slice(0, 25), none = [...new Set(S.conflicts.filter((c) => c.type !== 'tension').flatMap((c) => c.theatre))].filter((i) => !F.some((x) => x.iso === i)).map(countryName);
  return `<h2>En ${over} países la comida subió 20 % o más en un año</h2>
    ${cols(`<p class="note lead">Aumento de precios en doce meses. Último dato de cada país.</p>
    <div class="filters"><select data-ui="infl" aria-label="Qué países">${options([['', 'Las mayores subas'], ['c', 'Países en conflicto']], ui.infl)}</select></div>
    <table><thead><tr><th>País</th><th class="num">Alimentos</th><th class="num">General</th><th class="num">Dato</th></tr></thead><tbody>${l.map((x) => `<tr><td>${nameLink(x)}</td><td class="num"><b>${infl(x.food)}</b></td><td class="num">${infl(x.all)}</td><td class="num">${ymLong(x.at)}</td></tr>`).join('')}</tbody></table>`, `<h3>Precio mundial de los alimentos</h3>
    <p class="note">Índice de la FAO: el promedio de 2014 a 2016 vale 100.</p>
    <div class="chart">${plot(X.map(([t, v]) => ({ v, tip: `${ymLong(t)}: ${nf(1).format(v)}` })), { kind: 'line', label: 'Índice de precios de los alimentos de la FAO desde 2019', fmt: (v) => nf().format(v), marks: MARKS.map(([d], i) => [at(d), i + 1]), ticks: X.flatMap(([t], i) => (t.endsWith('-01') && +t.slice(0, 4) % 2 ? [[i, t.slice(0, 4)]] : [])), H: 150 })}</div>
    <ol class="marks">${MARKS.map(([d, t]) => `<li>${t}, ${ymLong(d)}</li>`).join('')}</ol>
    <dl class="kv"><div><dt>Último dato</dt><dd>${nf(1).format(lv)}<small>${ymLong(ld)}, ${sgn(lv / year[1] - 1)}</small></dd></div><div><dt>Máximo desde 2019</dt><dd>${nf(1).format(peak[1])}<small>${ymLong(peak[0])}</small></dd></div><div><dt>Cereales</dt><dd>${nf(1).format(X.at(-1)[2])}<small>${sgn(grain)}</small></dd></div><div><dt>Aceites vegetales</dt><dd>${nf(1).format(X.at(-1)[3])}<small>${sgn(oil)}</small></dd></div></dl>
    <h3>Por qué importa</h3>
    <p>Cuando la comida se encarece de golpe, crecen las protestas y se debilitan los gobiernos. El alza de 2010 y 2011 fue uno de los factores de las revueltas árabes. También funciona al revés: una guerra corta rutas y cosechas, y sube los precios lejos del frente.</p>
    <h3>Qué tener en cuenta</h3>
    <p>Una inflación baja no quiere decir que la comida sea barata: solo que no siguió subiendo. Si bajó mucho, como en los territorios palestinos, suele ser porque un año antes estaba en un pico.</p>
    ${none.length ? `<p>Sin datos recientes entre los países en conflicto: ${esc(none.join(', '))}.</p>` : ''}
    <p>Con varios tipos de cambio o controles de precios, la cifra oficial puede quedar lejos de lo que se paga. No se usa en el pronóstico.</p>
    <p class="note">Fuentes: ${ext('https://data.imf.org/en/datasets/IMF.STA:CPI', 'FMI')} para el índice general y ${ext('https://www.fao.org/faostat/en/#data/CP', 'FAO')} o FMI para los alimentos, según cuál sea más nuevo. Las de la FAO son estimaciones. Índice mundial: ${ext('https://www.fao.org/worldfoodsituation/foodpricesindex/en/', 'FAO')}.</p>`)}`;
}
const hazRow = (h) => `<li><button type="button" class="srow" data-haz="${h.id}" aria-pressed="${ui.haz === h.id}">${hazMark(h.k, h.level)}<span><b>${esc(hazName(h))}</b><small>${esc(hazInfo(h))}</small></span></button></li>`;
function hazPanel() {
  if (!IND?.haz && !IND?.ill) return null; // sin datos no se dice que no haya desastres
  const all = hazList().filter((h) => !ui.hkind || h.k === ui.hkind), up = all.filter((h) => h.level), low = all.filter((h) => !h.level && h.k !== 'ill'), sick = all.filter((h) => h.k === 'ill'), warn = (IND.haz ?? []).filter((h) => h.level), dry = new Set(warn.filter((h) => h.k === 'DR').flatMap((h) => h.isos)), ul = (l) => `<ul class="list">${l.map(hazRow).join('')}</ul>`;
  return `<h2>${!IND.haz ? 'Por ahora solo se ven los brotes: la fuente de desastres no respondió' : dry.size ? `${dry.size} países tienen una sequía en alerta naranja o roja` : warn.length ? `${warn.length} desastres con alerta naranja o roja en dos meses` : 'Ningún desastre con alerta naranja o roja en dos meses'}</h2>
    ${cols(`<p class="note lead maphint">Tocá uno para verlo en el mapa.</p>
    <div class="filters"><select data-ui="hkind" aria-label="Tipo">${options([['', 'Todos'], ...Object.entries(HAZ).filter(([k]) => hazList().some((h) => h.k === k)).map(([k, x]) => [k, x.many])], ui.hkind)}</select></div>
    ${up.length ? `<h3>Alertas naranjas y rojas</h3>${ul(up)}` : ''}
    ${low.length ? `<h3>Otros desastres activos</h3>${ul(low.slice(0, 8))}${low.length > 8 ? `<details${low.slice(8).some((h) => h.id === ui.haz) ? ' open' : ''}><summary>Ver ${low.length - 8} más</summary>${ul(low.slice(8))}</details>` : ''}` : ''}`, `${IND.haz ? '' : '<p class="lead">Que no figuren desastres no significa que no los haya. Se vuelve a intentar en la próxima actualización, cada hora.</p>'}${sick.length ? `<h3>Brotes de enfermedades</h3><p class="note">Avisos de la OMS de los últimos dos meses, el más nuevo de cada brote.</p>${ul(sick)}` : ''}
    <h3>Por qué importa</h3>
    <p>Una sequía o una inundación no provoca una guerra por sí sola. Pero donde ya hay violencia empuja a la gente a irse, encarece la comida y puede cortar la ayuda. Un brote en zona de combate es más difícil de frenar, como el ébola en el este del Congo.</p>
    <h3>Qué tener en cuenta</h3>
    <p>La alerta estima cuánta ayuda internacional haría falta, no cuánta gente murió: una inundación con decenas de muertes puede figurar en verde. Las muertes salen de partes locales y son un piso.</p>
    <p>Se ven las alertas naranjas y rojas de los últimos dos meses y las verdes que siguen activas. De sismos e incendios se muestran solo naranjas y rojas. Las olas de calor y de frío no están: GDACS no las sigue.</p>
    <p class="note">Fuentes: ${ext('https://www.gdacs.org/', 'GDACS')}, de la ONU y la Comisión Europea, y ${ext('https://www.who.int/emergencies/disease-outbreak-news', 'OMS')}. Se actualiza cada tres horas.</p>`)}`;
}
// Golpes: [fecha, país, 1 si triunfó]. Las fichas y el mapa miran los últimos diez años.
const tenYears = () => `${new Date().getFullYear() - 10}-01-01`;
const coupsBy = (from) => (IND?.coup?.list ?? []).reduce((m, x) => (x[1] && x[0] >= from && (m[x[1]] ??= []).push(x), m), {});
const coupLine = (iso) => { const l = coupsBy(tenYears())[iso]; return l ? `<p>Golpes de Estado: ${l.length} ${l.length === 1 ? 'intento' : 'intentos'} desde ${tenYears().slice(0, 4)}, ${l.filter((x) => x[2]).length || 'ninguno'} con éxito</p>` : ''; };
function coupPanel() {
  const C = IND?.coup; if (!C) return null;
  const won = (a, b) => C.list.filter((x) => x[2] && x[0] >= a && x[0] < b).length, now = won('2020', '2030'), past = won('2010', '2020'), from = tenYears(), l = C.list.filter((x) => x[1] && x[0] >= from);
  const Y = Array.from({ length: +C.asOf.slice(0, 4) - 1949 }, (_, i) => 1950 + i), per = Y.map((y) => C.list.filter((x) => x[2] && x[0].startsWith(String(y))).length), all = Object.entries(coupsBy('1950')).sort((a, b) => b[1].length - a[1].length).slice(0, 8), date = (d) => new Date(`${d}T12:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
  return `<h2>${now} golpes de Estado triunfaron desde 2020${now > past ? `, más que en toda la década anterior` : ''}</h2>
    ${cols(`<p class="note lead">Intentos desde ${from.slice(0, 4)}, del más nuevo al más viejo. El registro llega al ${date(C.asOf)}.</p>
    <table><thead><tr><th>País</th><th>Resultado</th><th class="num">Fecha</th></tr></thead><tbody>${l.map((x) => `<tr><td>${nameLink({ iso: x[1], name: countryName(x[1]) })}</td><td>${x[2] ? '<b>Triunfó</b>' : 'Fracasó'}</td><td class="num">${date(x[0])}</td></tr>`).join('')}</tbody></table>`, `<h3>Golpes que triunfaron, por año</h3>
    <div class="chart">${plot(per.map((v, i) => ({ v, tip: `${Y[i]}: ${v === 1 ? 'un golpe' : `${v || 'ningún'} ${v ? 'golpes' : 'golpe'}`}` })), { kind: 'barras', label: 'Golpes de Estado que triunfaron por año desde 1950', fmt: (v) => nf().format(v), fill: 'var(--sideA)', ticks: Y.flatMap((y, i) => (y % 20 === 0 ? [[i, String(y)]] : [])) })}</div>
    <h3>Países con más intentos desde 1950</h3>
    <table><thead><tr><th>País</th><th class="num">Intentos</th><th class="num">Triunfaron</th></tr></thead><tbody>${all.map(([iso, x]) => `<tr><td>${nameLink({ iso, name: countryName(iso) })}</td><td class="num"><b>${x.length}</b></td><td class="num">${x.filter((y) => y[2]).length}</td></tr>`).join('')}</tbody></table>
    <h3>Por qué importa</h3>
    <p>Un golpe puede cambiar las alianzas de un país en poco tiempo. Después de los de Malí, Burkina Faso y Níger, los tres echaron a las tropas francesas, se acercaron a Rusia y dejaron el bloque regional CEDEAO.</p>
    <h3>Qué tener en cuenta</h3>
    <p>Cuenta como golpe un intento ilegal y abierto de militares o de otra parte del Estado para sacar al gobernante. Triunfa si retiene el poder al menos siete días.</p>
    <p>Quedan afuera las revueltas populares, los complots descubiertos antes de actuar y las intervenciones extranjeras, como la captura de Maduro por Estados Unidos en enero de 2026. El resultado del último caso puede ser provisorio.</p>
    <p>La lista se actualiza cuando los autores suman un caso: uno muy reciente puede faltar.</p>
    <p class="note">Fuente: ${ext('https://jonathanmpowell.com/coups/', 'Powell y Thyne')}, Global Instances of Coups. No se usa en el pronóstico.</p>`)}`;
}
function firePanel() {
  const F = IND?.fire; if (!F) return null;
  const ul = (l) => `<ul class="list">${l.map((f) => `<li><button type="button" class="srow" data-fire="${esc(f.id)}" aria-pressed="${ui.fire === f.id}">${fireMark()}<span><b>${esc(f.name)}, ${esc(countryName(f.iso))}</b><small>${fireInfo(f)}</small></span></button></li>`).join('')}</ul>`, part = (w, t) => { const l = F.spots.filter((f) => f.why === w); return l.length ? `<h3>${t}</h3>${ul(l)}` : ''; }, n = F.spots.length;
  return `<h2>${n ? `${n === 1 ? 'Un lugar sensible tuvo' : `${n} lugares sensibles tuvieron`} focos de calor esta semana` : 'Ningún lugar sensible tuvo focos que llamen la atención esta semana'}</h2>
    ${cols(`<p class="note lead">${n ? 'Tocá uno para verlo en el mapa. ' : ''}Datos del ${isoDay(F.week)} al ${isoDay(F.at.slice(0, 10))}. El satélite ve el calor, no la causa.</p>
    ${part('hecho', 'Cerca de un hecho violento reciente')}${part('recurso', 'Junto a recursos estratégicos')}${part('base', 'Junto a bases militares')}
    ${F.always.length ? `<h3>Arden casi todos los días</h3><p>${esc(F.always.map((x) => x.name).join(', '))}. Suelen ser quemadores de gas o industria. Un ataque en uno de estos sitios no se distingue.</p>` : ''}`, `<h3>Cómo se separa la guerra de las quemas</h3>
    <p>En los últimos dos días con datos hubo ${big(F.recent)} focos en el mundo y casi todos son quemas de campo. Para quedarse con los que pueden importar se hacen tres filtros:</p>
    <ol class="marks"><li>Se apartan los puntos que arden al menos cuatro días de la semana: ${pct(F.fixed / F.recent)} de los últimos.</li><li>Se miran solo los que están a menos de 5 km de un recurso o una base, o a menos de 10 km de un hecho violento de los últimos tres días.</li><li>Se comparan con los alrededores: si en 60 km hay muchos fuegos, uno más no llama la atención y se descarta.</li></ol>
    <h3>Por qué importa</h3>
    <p>Un incendio en una refinería, un puerto o una base se ve desde el espacio aunque no haya periodistas en el lugar. Sirve como pista para buscar más información, no como prueba de un ataque.</p>
    <h3>Qué tener en cuenta</h3>
    <p>Las nubes tapan el fuego. En Ucrania, por ejemplo, el invierno deja ver muy poco: que no haya focos no significa que no haya ataques.</p>
    <p>El satélite pasa unas dos veces por día y puede perderse un fuego corto. En zonas de quemas, como el Sahel y Sudán del Sur, un ataque puede quedar descartado por error.</p>
    <p class="note">Fuente: ${ext('https://firms.modaps.eosdis.nasa.gov/', 'NASA FIRMS')}, sensor VIIRS del satélite NOAA-20. Se actualiza cada seis horas. No se usa en el pronóstico.</p>`)}`;
}
function milPanel() {
  const M = IND?.mil; if (!M) return null;
  const byGdp = M.list.filter((x) => x.gdp != null).sort((a, b) => b.gdp - a.gdp), l = (ui.mil === 'usd' ? M.list : byGdp).slice(0, 25), top = byGdp[0], world = M.list.reduce((a, x) => a + x.usd, 0), T = M.list.slice(0, 3);
  return `<h2>${esc(top.name)} destina a sus fuerzas armadas el ${gdp(top.gdp)} de su economía</h2>
    ${cols(`<p class="note lead">Gasto militar en ${M.year} y comparación con ${M.before}.</p>
    <div class="filters"><select data-ui="mil" aria-label="Orden">${options([['', 'Mayor esfuerzo: parte de la economía'], ['usd', 'Mayor gasto en dólares']], ui.mil)}</select></div>
    <table><thead><tr><th>País</th><th class="num">Miles de mill. US$</th><th class="num">De su economía</th><th class="num">En ${M.before}</th></tr></thead><tbody>${l.map((x) => `<tr><td>${nameLink(x)}${x.year !== M.year ? ` <small class="note">(${x.year})</small>` : ''}</td><td class="num">${nf(x.usd < 1e10 ? 1 : 0).format(x.usd / 1e9)}</td><td class="num"><b>${gdp(x.gdp)}</b></td><td class="num">${gdp(x.gdp5)}</td></tr>`).join('')}</tbody></table>`, `<h3>Por qué importa</h3>
    <p>Un salto en el gasto muestra quién se prepara para una guerra larga o teme una. La parte de la economía mide el esfuerzo; los dólares, el poder que se compra.</p>
    <p>${esc(T.map((x) => x.name).join(', ').replace(/, ([^,]*)$/, ' y $1'))} suman el ${pct(T.reduce((a, x) => a + x.usd, 0) / world)} del gasto de los países con datos.</p>
    <h3>Qué tener en cuenta</h3>
    <p>Son datos anuales y llegan con meses de demora. Los de China, Rusia e Irán son estimaciones. Un dólar compra más en unos países que en otros, y faltan los que no informan, como Corea del Norte.</p>
    <p class="note">Fuente: ${ext('https://www.sipri.org/databases/milex', 'SIPRI')}, a través del ${ext('https://data.worldbank.org/indicator/MS.MIL.XPND.GD.ZS', 'Banco Mundial')}. Dólares de cada año.</p>`)}`;
}

const TALKS = /\b(cease-?fires?|truces?|peace (talks?|deals?|plans?|process|agreements?|accords?|proposals?|efforts)|(direct|indirect|nuclear|truce) talks|talks (with|between|to)|negotiat(e|es|ed|ing|ions?)|mediat(e|es|ed|ing|ion|ors?)|treguas?|alto el fuego|cese (al|el|del|de) fuego|(acuerdos?|plan|proceso|di[aá]logos?|conversaciones) de paz|negocia(r|n|ci[oó]n|ciones|ndo)|media(dor|dores|ci[oó]n))\b/i;
const PACT = { Cea: 'Tregua', Pre: 'Paso previo a negociar', SubPar: 'Acuerdo parcial', SubComp: 'Acuerdo general', Imp: 'Puesta en práctica', Ren: 'Renovación' };
function peaceBlock(c) {
  const P = c.peace, end = S.peaceThrough.slice(0, 4);
  const sum = P ? `La base PA-X registra ${P.n === 1 ? 'un documento' : `${P.n} documentos`} desde ${P.first}${P.truces ? `, ${P.truces === P.n ? 'todos' : P.truces} de tregua` : ''}. Llega hasta fines de ${end}, y que estén firmados no significa que se cumplan.` : `La base PA-X no tiene acuerdos de este conflicto entre 2000 y ${end}.`;
  return `<h3>Treguas y negociaciones</h3><p class="note">En los titulares de los últimos diez días, elegidos por palabras clave</p><div id="talks"><p class="note">Cargando…</p></div>
    <p class="note pax">Acuerdos y documentos de paz</p>${P ? `<ul class="news">${P.list.map((x) => `<li><a href="https://www.peaceagreements.org/agreements/${x.id}/" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a><small>${PACT[x.k] ?? 'Otro documento'}${x.one ? ', de una sola parte o de un organismo' : ''}, ${isoDay(x.t)} ${x.t.slice(0, 4)}</small></li>`).join('')}</ul>` : ''}<p class="note pax">${sum}</p>`;
}
const ARMS = { aviones: 'aviación', drones: 'drones', misiles: 'misiles', antiaerea: 'defensa antiaérea', radares: 'radares', motores: 'motores', barcos: 'barcos', artilleria: 'artillería', blindados: 'blindados', otros: 'otros equipos' };
const andList = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${/^h?[ií](?!e)/i.test(l.at(-1).replace(/<[^>]*>/g, '')) ? 'e' : 'y'} ${l.at(-1)}`);
function armsBlock(c) {
  const X = c.arms, [[y0, y1], [b0, b1]] = S.armsYears; if (!X.to.length) return '';
  // Con menos de 20 millones de TIV en cinco años, los porcentajes dependen de una sola entrega.
  const trend = (x) => { if (x.total < 20 || x.before < 20) return ''; const r = x.total / x.before; return r >= 1.95 && r < 2.05 ? `El doble que entre ${b0} y ${b1}` : r >= 2 ? `${nf(r < 10 ? 1 : 0).format(r)} veces lo que recibió entre ${b0} y ${b1}` : Math.abs(r - 1) < 0.05 ? `Casi lo mismo que entre ${b0} y ${b1}` : `${pct(Math.abs(r - 1))} ${r > 1 ? 'más' : 'menos'} que entre ${b0} y ${b1}`; };
  const row = (x) => {
    const few = x.total < 20, from = x.from.map((f, i) => `${i ? '' : '<b>'}${f.iso ? esc(countryName(f.iso)) : i ? esc(f.name) : 'Origen desconocido'}${few ? '' : `\u00a0${f.p}\u00a0%`}${i ? '' : '</b>'}${!i || few ? ` (${andList(f.k.map((k) => ARMS[k]))})` : ''}`).join(', ');
    const facts = [trend(x), x.world >= 1 ? `${nf(1).format(x.world)} % de lo que recibió todo el mundo` : '', x.from.length && few ? 'Muy poco volumen' : '', x.note].filter(Boolean).join('. ');
    return `<li><span class="sign">${x.iso ? `<img class="emblem" src="flags/${x.iso}.svg" alt="">` : S.groups.list.find((g) => String(g.id) === x.g)?.emblem ? emblem(x.g) : '<i class="nosign" style="background:var(--ink2)"></i>'}</span><div><b>${esc(x.iso ? countryName(x.iso) : x.name)}</b><p>${x.from.length ? from : 'Sin entregas registradas'}</p>${facts ? `<small>${facts}</small>` : ''}</div></li>`;
  };
  return `<h3>De dónde vienen las armas</h3><p class="note">Armas pesadas entregadas entre ${y0} y ${y1}, vendidas o donadas. Principales proveedores de cada uno.</p>${X.both.length ? `<p class="lead">${esc(andList(X.both.map(countryName)))} ${X.both.length > 1 ? 'les entregaron' : 'les entregó'} armas a los dos lados.</p>` : ''}<ul class="arms">${X.to.map(row).join('')}</ul><p class="note">SIPRI no cuenta fusiles ni la mayoría de las municiones, y del contrabando registra solo lo que pudo comprobar. Recibir poco no es tener pocas armas: varios países fabrican las suyas.${X.usa ? ' Estados Unidos no figura porque fabrica casi todo lo que usa.' : ''}</p>`;
}
// Por qué un país no tiene porcentaje de coincidencia en la ONU.
const NOVOTE = { PSE: 'es observador y no vota', TWN: 'no es miembro de la ONU', AFG: 'los talibanes no ocupan la banca', MMR: 'su embajador responde al gobierno derrocado en 2021', VEN: 'no votó en estos años', SSD: 'faltó a más de la mitad' };
const baseRow = (b) => { const on = ui.base === b.id; return `<li><button type="button" class="srow" data-base="${b.id}" aria-expanded="${on}">${baseMark(b.power, b.kind, b.use, b.status === 'atacada')}<span><b>${esc(b.name)}</b><small>${b.iso === null ? 'Islas en disputa · ' : b.iso !== b.power ? `${esc(countryName(b.iso))} · ` : ''}${baseType(b)}${BSTATE[b.status] ? ` · ${BSTATE[b.status].toLowerCase()}` : ''}</small></span></button>${on ? `<div class="scard">${baseFacts(b)}${b.conflicts.filter((id) => id !== view.id).map((id) => `<p><button type="button" class="link" data-go="conflictos/${id}">${esc(S.conflicts.find((c) => c.id === id).name)}</button></p>`).join('')}</div>` : ''}</li>`; };
const basesShown = (b) => (!ui.bpow || b.power === ui.bpow) && (!ui.bkind || b.kind === ui.bkind);
// Cuántas bases de cada potencia hay en un país, para el globo del mapa.
function basesIn(iso) {
  const l = S.spheres.bases.bases.filter((b) => b.iso === iso);
  return l.length ? `<p class="note">Bases y puertos registrados: ${Object.keys(POWER).filter((p) => l.some((b) => b.power === p)).map((p) => `${esc(POWER[p].name)} (${esc(l.filter((b) => b.power === p).map((b) => b.name).join(', '))})`).join('; ')}.</p>` : '';
}
function basesBlock(c) {
  const l = S.spheres.bases.bases.filter((b) => b.conflicts.includes(c.id)).sort((a, b) => (b.status === 'atacada') - (a.status === 'atacada')); if (!l.length) return '';
  return `<h3>Bases militares de las potencias en la zona</h3><p class="note maphint"><button type="button" class="link" data-basefit>Verlas en el mapa</button></p>${Object.keys(POWER).filter((p) => l.some((b) => b.power === p)).map((p) => { const m = l.filter((b) => b.power === p), cut = m.length > 6 ? 4 : m.length, rest = m.slice(cut); return `<h4>${POWER[p].name}</h4><ul class="list">${m.slice(0, cut).map(baseRow).join('')}</ul>${rest.length ? `<details${rest.some((b) => b.id === ui.base) ? ' open' : ''}><summary>Ver ${rest.length} más</summary><ul class="list">${rest.map(baseRow).join('')}</ul></details>` : ''}`; }).join('')}`;
}
function basesPanel() {
  const B = S.spheres.bases, n = (p, u) => B.bases.filter((b) => b.power === p && b.use === u).length, hit = B.bases.filter((b) => b.status === 'atacada').length, shown = B.bases.filter(basesShown);
  const groups = Object.keys(POWER).map((p) => [p, shown.filter((b) => b.power === p).sort((a, b) => countryName(a.iso ?? '').localeCompare(countryName(b.iso ?? ''), 'es') || a.name.localeCompare(b.name, 'es'))]).filter(([, l]) => l.length);
  return cols(`<h2>Bases militares y puertos</h2><p class="note lead maphint">Tocá un punto en el mapa o en la lista para ver qué es.</p>
    <table><thead><tr><th>Potencia</th><th class="num">Permanentes</th><th class="num">Acceso</th><th class="num">Puertos</th></tr></thead><tbody>${Object.keys(POWER).map((p) => `<tr><td><span class="mark" style="background:var(${POWER[p].color})"></span> ${POWER[p].name}</td>${['base', 'acceso', 'puerto'].map((u) => `<td class="num">${n(p, u) || '–'}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <h3>Estados Unidos: una red mundial</h3><p>Sus bases se concentran alrededor de China y Corea del Norte, en Europa y en el golfo Pérsico. Le permiten actuar rápido lejos de su territorio, pero también son blancos: en 2026 Irán atacó, o dijo haber atacado, ${hit} de las que figuran acá.</p>
    <h3>China: pocas bases, muchos puertos</h3><p>Reconoce una sola base en otro país, en Yibuti, a pocos kilómetros de una estadounidense. Además usa centros conjuntos en Camboya y Laos y militarizó islas que se disputan en el mar de China Meridional.</p>
    <p class="next">El <b>collar de perlas</b> es la idea, nacida en Estados Unidos en 2005, de que los puertos que China financia u opera en el Índico podrían servirle a su marina. Están sobre la ruta por la que le llega gran parte del petróleo. China lo rechaza y dice que son proyectos comerciales. En el mapa van como puertos, no como bases: el uso militar es una sospecha, no un hecho.</p>
    <h3>Rusia: su vecindario y el Sahel</h3><p>Casi todas están en países de la antigua Unión Soviética. En Siria negocia qué conserva, y en África acompaña a gobiernos militares y a las fuerzas de Haftar en Libia.</p>
    <details><summary>Qué incluye y qué no</summary><p>Es una selección manual de ${B.bases.length} lugares conocidos, revisada el ${day(B.asOf.replaceAll('-', ''))}. No es un inventario completo: hay instalaciones menores y secretas que no figuran. Las ubicaciones son aproximadas.</p>
    <p>Presencia permanente: tropas o instalaciones propias todo el año. Acceso o rotación: la base es de otro país, que le permite usarla. China cuenta también Yulin y las islas que ocupa en el mar de China Meridional, y Estados Unidos cuenta Guam, que es territorio propio. De Rusia se incluye Sebastopol, en la Crimea ocupada.</p>
    <p>Estados Unidos dejó sus bases en Siria e Irak en 2026, y en Níger en 2024: ya no figuran. Las bases no suman otro punto en las esferas de influencia, porque la señal de tropas ya las cuenta.</p>
    <p>Fuentes principales: ${ext('https://www.everycrsreport.com/reports/R48123.html', 'Servicio de Investigación del Congreso de Estados Unidos')}, ${ext('https://argosatlas.com/en/blog/us-military-bases-middle-east-map/', 'ARGOS')} para los ataques de 2026 y Wikipedia para las ${ext('https://en.wikipedia.org/wiki/List_of_Russian_military_bases_abroad', 'rusas')} y el ${ext('https://en.wikipedia.org/wiki/String_of_Pearls_(Indian_Ocean)', 'collar de perlas')}. Cada lugar lleva la suya.</p></details>`,
  `<div class="filters"><select data-ui="bpow" aria-label="Potencia">${options([['', 'Las tres potencias'], ...Object.entries(POWER).map(([k, x]) => [k, x.name])], ui.bpow)}</select><select data-ui="bkind" aria-label="Tipo">${options([['', 'Todos los tipos'], ['mar', 'Navales y puertos'], ['aire', 'Aéreas'], ['tierra', 'Terrestres'], ['radar', 'Radares y comunicaciones']], ui.bkind)}</select></div>
    ${groups.map(([p, l]) => `<details${ui.bpow || l.some((b) => b.id === ui.base) ? ' open' : ''}><summary>${POWER[p].name}: ${l.length}</summary><ul class="list">${l.map(baseRow).join('')}</ul></details>`).join('') || '<p>No hay lugares con ese filtro.</p>'}`);
}
function leverageBlock(c) {
  const { votes: V, debt: D, powers: P } = S.spheres, l = [...new Set([...c.a, ...c.b, ...c.theatre])], yes = l.filter((i) => V.countries[i]), no = l.filter((i) => !V.countries[i] && NOVOTE[i]), owe = l.filter((i) => D.countries[i]);
  // En negrita, la potencia con la que coincide bastante más que el país típico.
  const cell = (v, i) => { const x = v[i], e = v.map((y, j) => (y === null ? -99 : y - V.median[j])), top = Math.max(...e) >= 10 && e.indexOf(Math.max(...e)) === i; return `<td class="num">${x === null ? '–' : top ? `<b>${x} %</b>` : `${x} %`}</td>`; };
  return `${yes.length ? `<h3>Con quién votan en la ONU</h3><p class="note">Coincidencia con cada potencia en las votaciones que dividieron al mundo, de ${V.from.slice(0, 4)} a ${V.to.slice(0, 4)}. Una abstención frente a un voto cuenta la mitad. En negrita, si coincide bastante más que el país típico.</p>
    <table><thead><tr><th>País</th><th class="num">EE. UU.</th><th class="num">China</th><th class="num">Rusia</th></tr></thead><tbody>${yes.map((i) => `<tr><td>${who(i, esc(countryName(i)))}</td>${P.map((_, k) => cell(V.countries[i], k)).join('')}</tr>`).join('')}<tr><td>País típico</td>${V.median.map((x) => `<td class="num">${x} %</td>`).join('')}</tr></tbody></table>` : ''}${no.length ? `<p class="note">${yes.length ? '' : 'Votos en la ONU. '}${no.map((i) => `${esc(countryName(i))}: ${NOVOTE[i]}`).join('. ')}.</p>` : ''}${l.includes('SYR') ? '<p class="note">De Siria se cuentan solo los votos posteriores a la caída de Asad.</p>' : ''}
    ${owe.length ? `<h3>A quién le deben</h3><p class="note">Deuda pública externa en ${D.year}, sin contar al FMI. Principales acreedores.</p><ul class="arms">${owe.map((i) => { const d = D.countries[i]; return `<li><span class="sign"><img class="emblem" src="flags/${i}.svg" alt=""></span><div><b>${esc(countryName(i))}</b><p>${lenders(d)}</p>${d.gni ? `<small>Esa deuda equivale al ${d.gni} % de su economía</small>` : ''}</div></li>`; }).join('')}</ul>` : ''}`;
}
function conflictDetail(c) {
  const m = c.metrics, high = S.high[m?.kind ?? 'country'];
  const unit = m?.kind === 'dyad' ? 'hechos hostiles entre las partes' : 'hechos violentos en la zona';
  const x = c.context;
  return `<button type="button" class="back" data-go="conflictos${ui.list ? `/${ui.list}` : ''}">← ${{ actores: 'Actores armados', recursos: 'Recursos', indicadores: 'Indicadores', todos: 'Todos los conflictos' }[ui.list] ?? 'Los 10 clave'}</button>
    <h2>${esc(c.name)}</h2><p class="note">${kindOf(c).label}, desde ${esc(c.since)}</p><p class="lead"><button type="button" class="btn" data-go="informes/${c.id}">Leer el informe</button></p>
    ${cols(`<p class="lead">${esc(c.summary)}</p>
    <h3>De dónde viene</h3><p>${esc(x.context)}</p>
    ${x.top ? `<h3>Por qué está entre los 10 clave</h3><p>${esc(x.top.why)}</p>` : ''}${x.watch ? `<h3>Qué mirar</h3><p>${esc(x.watch)}</p>` : ''}
    ${peaceBlock(c)}
    ${forces(c)}
    ${armsBlock(c)}
    ${basesBlock(c)}
    ${leverageBlock(c)}
    ${stakes(c)}`, `${tollBlock(c)}${contextBlock(c)}
    <dl class="kv"><div><dt>${m?.kind === 'dyad' ? 'Hostilidad' : 'Violencia'} informada</dt><dd>${m?.enough ? `${m.intensity} / 100` : 'Pocos datos'}<small>${m?.enough ? `${pct(m.share7, 1)} ${m.kind === 'dyad' ? 'de los eventos entre las partes' : 'de los eventos'} esta semana; media del mes: ${pct(m.share28, 1)}` : 'La prensa que lee GDELT casi no cubre esta zona'}</small></dd></div>
    <div><dt>Riesgo a 7 días</dt><dd>${m?.p != null ? pct(m.p) : 'Sin pronóstico'}<small>${m?.p != null ? `Probabilidad de que los ${unit} superen el ${pct(high)} del total` : 'Faltan eventos para calcularlo'}</small></dd></div></dl>
    ${m?.drivers?.length ? `<h3>Qué mueve el riesgo a 7 días</h3><ul class="drivers">${m.drivers.map((d) => `<li><span>${esc(d.label)}</span><span>${d.value > 0 ? 'sube el riesgo' : 'baja el riesgo'}${Math.abs(d.value) > 1 ? ' mucho' : ''}</span></li>`).join('')}</ul>` : ''}
    ${m?.kind === 'dyad' || c.measure.dyads ? '<h3>Trato entre las partes desde 2015</h3><p class="note">Por encima de cero predomina la cooperación; por debajo, la hostilidad.</p><div class="chart" id="tone"></div>' : ''}
    <h3>${c.measure.dyads ? 'Peso de la hostilidad en las noticias' : 'Peso de la violencia en las noticias'}</h3><p class="note">Media de 7 días. La línea punteada marca el umbral de violencia alta.</p><div class="chart" id="chart"></div>
    <h3>Últimos titulares</h3><div id="cnews"><p class="note">Cargando…</p></div>
    <h3>Fuentes de la ficha</h3><ul class="srcs">${c.src.map((u) => `<li><a href="${href(u)}" target="_blank" rel="noopener noreferrer">${esc(host(u))}</a></li>`).join('')}</ul>
    <p class="note lead">Texto revisado el ${day((c.asOf ?? S.asOf).replaceAll('-', ''))}. ${c.cfr === 'Mención' ? 'CFR lo menciona como preocupación adicional para 2027.' : c.cfr ? `Prioridad ${esc(c.cfr)} de III en la encuesta de CFR para 2027.` : ''}</p>`)}`;
}
async function fill(sel, url, draw) {
  const el = $(sel); if (!el) return;
  try { el.innerHTML = draw(await get(url)); } catch { el.innerHTML = '<p class="note">No se pudieron cargar los datos.</p>'; }
}
async function fillConflict(c) {
  const k = c.measure, q = k.dyads ? `kind=dyad&keys=${k.dyads.map((d) => d.join('-')).join()}` : `kind=country&keys=${k.countries.join()}`;
  const [s, n] = await Promise.allSettled([get(`api/series?${q}`), get(`api/news?conflict=${c.id}&limit=200`)]);
  if (view.id !== c.id || !$('#chart')) return;
  if (c.deaths) fill('#deaths', `api/deaths?isos=${c.deaths.parts.join()}`, deathCharts);
  if (k.dyads) fill('#tone', `api/tone?pairs=${k.dyads.map((d) => d.join('-')).join()}`, toneChart);
  $('#chart').innerHTML = s.status === 'fulfilled' ? lineChart(s.value, S.high[k.dyads ? 'dyad' : 'country']) : '<p class="note">No se pudo cargar la serie.</p>';
  const talks = n.status === 'fulfilled' ? n.value.filter((x) => TALKS.test(x.title)).slice(0, 3) : [];
  $('#talks').innerHTML = n.status !== 'fulfilled' ? '<p class="note">No se pudieron cargar los titulares.</p>' : talks.length ? newsList(talks) : '<p class="note">Ninguno habla de treguas ni de negociaciones.</p>';
  $('#cnews').innerHTML = n.status === 'fulfilled' ? newsList(n.value.slice(0, 12)) : '<p class="note">No se pudieron cargar los titulares.</p>';
}

function predictor() {
  const seg = `<div class="seg" role="group" aria-label="Qué pronóstico">${[['meses', 'Próximos 3 meses'], ['semana', 'Próximos 7 días'], ['recursos', 'Recursos']].map(([k, t]) => `<button type="button" data-span="${k}" aria-pressed="${ui.span === k}">${t}</button>`).join('')}</div>`;
  return seg + { meses: predictDeaths, semana: predictWeek, recursos: predictSupply }[ui.span]();
}
function predictDeaths() {
  const F = S.forecast; if (!F) return '<h2>Calculando el pronóstico</h2><p class="lead">Se está entrenando el modelo con la historia desde 1994. Tarda unos segundos.</p>';
  const V = F.validation, calm = ui.calm === '1', d2 = (x) => nf(2).format(x), r = (...c) => `<tr>${c.map((x, i) => `<td${i ? ' class="num"' : ''}>${x}</td>`).join('')}</tr>`;
  const l = F.countries.filter((c) => (calm ? c.last3 < 25 : c.mid >= 5)).sort((a, b) => (calm ? b.p25 - a.p25 : b.mid - a.mid)).slice(0, 20);
  const open = (c) => { const f = S.conflicts.filter((x) => x.theatre.includes(c.iso));
    return `<tr class="open"><td colspan="3"><p>${nf().format(c.last12)} muertes en 12 meses; ${nf().format(c.prev12)} en los 12 anteriores.</p>
      <p>Probabilidad de 25 muertes o más: <b>${pct(c.p25)}</b>. De 250 o más: <b>${pct(c.p250)}</b>.</p>
      ${c.drivers.length ? `<ul class="drivers">${c.drivers.map((d) => `<li><span>${esc(d.label)}</span><span>${d.value > 0 ? 'sube el riesgo' : 'baja el riesgo'}</span></li>`).join('')}</ul>` : ''}
      ${output([c.iso], 4)}<div id="cdeaths"></div>${f.map((x) => `<p><button type="button" class="link" data-go="conflictos/${x.id}">Ver ficha: ${esc(x.name)}</button></p>`).join('')}</td></tr>`; };
  return cols(`<h2>${calm ? '¿Dónde puede empezar o volver la violencia?' : '¿Dónde se esperan más muertes?'}</h2>
    <p class="note lead">De ${month(F.from, { month: 'long' })} a ${month(F.to, { month: 'long', year: 'numeric' })}. ${calm ? 'Países con menos de 25 muertes en los últimos 3 meses con datos, y su probabilidad de llegar a 25 o más.' : 'Muertes por violencia organizada, con el margen en el que cayó cerca del 80 % de los casos pasados.'} Datos hasta ${month(F.through, { month: 'long', year: 'numeric' })}.</p>
    ${S.conflicts.filter((c) => c.outlook?.alert).map((c) => `<p class="alert"><b>${esc(c.name)}.</b> ${esc(c.outlook.alert)}</p>`).join('')}
    <div class="filters"><select data-ui="calm" aria-label="Qué países">${options([['', 'Más muertes esperadas'], ['1', 'Países hoy en calma']], ui.calm)}</select></div>
    <table class="tap"><thead><tr><th>País</th><th class="num">Últimos 3 meses</th><th class="num">${calm ? 'Riesgo' : 'Próximos 3 meses'}</th></tr></thead><tbody>
    ${l.map((c) => `<tr data-country="${c.iso}"><td><button type="button" class="link" aria-expanded="${ui.country === c.iso}">${esc(c.name)}</button></td><td class="num">${nf().format(c.last3)}</td><td class="num">${calm ? `<b>${pct(c.p25)}</b>` : `<b>${about(c.mid)}</b><small class="rng">${range(c)}</small>`}</td></tr>${ui.country === c.iso ? open(c) : ''}`).join('')}</tbody></table>`, `<h3>Cuánto se le puede creer</h3>
    <p class="note">Se probó año por año entre ${V.years[0]} y ${V.years[1]}, siempre entrenando solo con lo anterior. AUC: 0,5 es azar y 1 es acierto perfecto.</p>
    <table class="lead"><thead><tr><th>Prueba</th><th class="num">FWAR</th><th class="num">Regla simple</th></tr></thead><tbody>
    ${r('Anticipar 25 muertes o más', d2(V.all25.auc), d2(V.all25.aucSimple))}${r('Lo mismo, en países en calma', d2(V.onset25.auc), d2(V.onset25.aucSimple))}${r('Error al estimar la cantidad', d2(V.size.model), d2(V.size.repeat))}</tbody></table>
    <p class="note lead">La regla simple supone que se repiten los últimos 3 meses. En el error, menos es mejor.</p>
    <p class="lead">De los países en calma, pasó a 25 muertes o más el ${pct(V.onset25.rate, 1)}. En el 2 % que el modelo señaló con más riesgo, pasó el ${pct(V.onset25.top2)}.</p>
    <h3>Probabilidad anunciada y resultado real</h3>
    <table><thead><tr><th>Cuando anunció</th><th class="num">Promedio</th><th class="num">Ocurrió</th></tr></thead><tbody>${V.calibration.map((b) => r(`De ${pct(b.from)} a ${pct(b.to)}`, pct(b.predicted, 1), pct(b.observed, 1))).join('')}</tbody></table>
    <details><summary>Qué no puede hacer</summary>
      <p>No anticipa guerras sin antecedentes ni decisiones repentinas. Aprende de la historia de muertes de cada país y de sus vecinos desde 1994.</p>
      <p>Las muertes de los últimos meses son preliminares y suelen corregirse. El pronóstico se renueva cada mes, cuando se publican las del mes anterior.</p>
      <p>Tampoco mejoró al sumar la dependencia de petróleo, gas y minerales de cada país. El detalle está en «Recursos».</p>
      <p>Con los refugiados y desplazados y el gasto militar, el resultado fue mixto: en países en calma empeoró entre 2013 y 2018 y mejoró apenas desde 2019. Por eso no se usan.</p>
      <p>Se probó sumar 11 años de noticias al modelo. No mejoró el acierto a tres meses, por eso no se usan acá.</p>
      <p>Cuenta muertes directas registradas. No incluye hambre ni enfermedades causadas por la guerra, y queda por debajo del total real.</p></details>`);
}
// Recursos: qué parte de la producción queda en países con riesgo de violencia severa.
function predictSupply() {
  const F = S.forecast, R = S.resources; if (!F) return predictDeaths();
  const l = R.types.filter((t) => t.supply).sort((a, b) => b.supply.next - a.supply.next), sev = `${nf().format(R.severe)} muertes o más`, n1 = (x) => nf(1).format(x);
  const open = (t) => { const P = t.producers.map((p) => ({ ...p, w: p.pct * p.p })).filter((p) => p.w >= 0.05).sort((a, b) => b.w - a.w).slice(0, 6);
    return `<tr class="open"><td colspan="3"><p>${esc(t.why)}</p>${P.length ? `<table><thead><tr><th>Productor</th><th class="num">Del mundo</th><th class="num">Probabilidad</th></tr></thead><tbody>${P.map((p) => `<tr><td>${p.conflicts.length ? `<button type="button" class="link" data-go="conflictos/${p.conflicts[0]}">${esc(p.name)}</button>` : esc(p.name)}</td><td class="num">${share(p.pct)}</td><td class="num">${p.p > 0.99 ? 'más de 99\u00a0%' : pct(p.p)}</td></tr>`).join('')}</tbody></table>` : '<p>Ningún productor importante llega a un riesgo apreciable.</p>'}
      <p><button type="button" class="link" data-go="conflictos/recursos/${t.id}">Ver la ficha del recurso</button></p></td></tr>`; };
  return cols(`<h2>¿Qué recursos dependen de países con riesgo de violencia severa?</h2>
    <p class="note lead">Parte de la producción mundial en países con ${sev} en tres meses. «Hoy» son los últimos 3 meses con datos, hasta ${month(F.through, { month: 'long', year: 'numeric' })}. «Esperado» es de ${month(F.from, { month: 'long' })} a ${month(F.to, { month: 'long', year: 'numeric' })}: suma a cada productor según su probabilidad.</p>
    <table class="tap"><thead><tr><th>Recurso</th><th class="num">Hoy</th><th class="num">Esperado</th></tr></thead><tbody>
    ${l.map((t) => `<tr data-supply="${t.id}"><td><button type="button" class="link" aria-expanded="${ui.supply === t.id}">${esc(t.name)}</button></td><td class="num">${share(t.supply.now)}</td><td class="num"><b>${share(t.supply.next)}</b></td></tr>${ui.supply === t.id ? open(t) : ''}`).join('')}</tbody></table>`, `<h3>Cuánto se le puede creer</h3>
    <p>Sirve para ver de qué países depende el riesgo. Para anticipar cambios, no le gana de forma pareja a suponer que todo sigue igual.</p>
    <table class="lead"><thead><tr><th>Error medio, en puntos</th><th class="num">FWAR</th><th class="num">Todo igual</th></tr></thead><tbody>${F.validation.supply.map((v) => `<tr><td>${v.from} a ${v.to}</td><td class="num">${n1(v.model)}</td><td class="num">${n1(v.repeat)}</td></tr>`).join('')}</tbody></table>
    <p class="note lead">Menos es mejor. Cada año se probó entrenando solo con lo anterior, con la producción actual de cada país.</p>
    <h3>Qué significa el número</h3>
    <p>Es producción en países con riesgo, no producción perdida. Muchas minas están lejos de los combates. Tampoco cuenta bloqueos navales ni prohibiciones de exportar: para eso está la ${`<button type="button" class="link" data-go="conflictos/recursos">lista de recursos</button>`}.</p>
    <details><summary>¿Los recursos ayudan a predecir guerras?</summary>
      <p>Se probó sumar al modelo de muertes cuánto depende cada país del petróleo, el gas y los minerales, con datos del Banco Mundial, y los precios internacionales.</p>
      <p>Entre 2019 y 2026 el acierto mejoró apenas. Al repetir la prueba entre 2011 y 2018, la estimación de muertes empeoró. Por eso no se usan: el historial de violencia de cada país ya contiene casi toda esa información.</p></details>`);
}
function predictWeek() {
  const M = S.models.country, D = S.models.dyad, s = M.score;
  if (!M.usable) return '<h2>Próximos 7 días</h2><p class="lead">El modelo no superó la validación con los datos actuales, así que no se publican probabilidades.</p>';
  const l = S.countries.filter((c) => c.p != null && (!ui.below || !c.highNow)).sort((a, b) => b.p - a.p).slice(0, 20);
  const o = s.onset, r = (t, a, b) => `<tr><td>${t}</td><td class="num">${a}</td><td class="num">${b}</td></tr>`, d2 = (x) => nf(2).format(x);
  return cols(`<h2>¿Dónde puede dominar la violencia en las noticias?</h2>
    <p class="note lead">Probabilidad de que, en los próximos 7 días, más del ${pct(S.high.country)} de los eventos informados en un país sean violentos. Datos hasta el ${day(S.dataThrough)}.</p>
    <div class="filters"><select data-ui="below" aria-label="Países">${options([['', 'Todos los países'], ['1', 'Solo los que hoy están por debajo del umbral']], ui.below ? '1' : '')}</select></div>
    <table><thead><tr><th>País</th><th class="num">Esta semana</th><th class="num">Riesgo</th></tr></thead><tbody>
    ${l.map((c) => { const f = S.conflicts.find((x) => x.theatre.includes(c.iso) && !x.measure.dyads) ?? S.conflicts.find((x) => x.theatre.includes(c.iso));
      return `<tr data-tip="${esc((c.drivers ?? []).map((d) => `${d.label}: ${d.value > 0 ? 'sube' : 'baja'}`).join('\n'))}"><td>${f ? `<button type="button" class="link" data-go="conflictos/${f.id}">${esc(c.name)}</button>` : `${esc(c.name)} <small class="note">sin ficha</small>`}</td><td class="num">${pct(c.share7, 1)}</td><td class="num"><b>${pct(c.p)}</b></td></tr>`; }).join('')}</tbody></table>`, `<h3>Cuánto se le puede creer</h3>
    <p class="note">Se entrenó con el pasado y se probó en los ${s.testDays} días siguientes, que no había visto. AUC: 0,5 es azar y 1 es acierto perfecto.</p>
    <table class="lead"><thead><tr><th>Prueba</th><th class="num">Países</th><th class="num">Pares</th></tr></thead><tbody>
    ${r('AUC del modelo', d2(s.auc), D.score ? d2(D.score.auc) : '–')}
    ${r('AUC de suponer que todo sigue igual', d2(Math.max(s.aucLevel, s.aucBase)), D.score ? d2(Math.max(D.score.aucLevel, D.score.aucBase)) : '–')}
    ${r('AUC donde aún no había violencia alta', d2(o.auc), D.score ? d2(D.score.onset.auc) : '–')}
    ${r('Mismo caso, suponiendo que todo sigue igual', d2(Math.max(o.aucLevel, o.aucBase)), D.score ? d2(Math.max(D.score.onset.aucLevel, D.score.onset.aucBase)) : '–')}</tbody></table>
    <p class="lead">Entre los países que estaban por debajo del umbral, lo cruzó el ${pct(o.baseRate, 1)}. En el 5 % que el modelo señaló con más riesgo, lo cruzó el ${pct(o.top5)}.</p>
    <h3>Probabilidad anunciada y resultado real</h3>
    <table><thead><tr><th>Grupo de casos</th><th class="num">Anunciado</th><th class="num">Ocurrió</th></tr></thead><tbody>${s.bins.map((b, i) => r(['Riesgo más bajo', 'Bajo', 'Medio', 'Alto', 'Riesgo más alto'][i], pct(b.predicted, 1), pct(b.observed, 1))).join('')}</tbody></table>
    <details><summary>Qué no puede hacer</summary>
      <p>La mayor parte del acierto viene de que la violencia persiste. El modelo agrega poco sobre esa regla simple, y no anticipa decisiones repentinas como un ataque sorpresa.</p>
      <p>También se probó predecir escaladas bruscas. En países dio un AUC de 0,62, casi igual al 0,61 de una regla trivial, por eso no se muestran.</p>
      <p>Mide violencia informada por la prensa, con codificación automática y mucho peso de medios en inglés. No reemplaza el análisis de expertos.</p></details>`);
}

const TYPES = { guerra: 'En guerra', rivalidad: 'Rivales', alianza: 'Alianza de defensa', socios: 'Socios', ninguno: 'Sin vínculo formal' };
const glyph = (t, x, y, k = 4) => ({ guerra: `<path class="glyph" d="M${x - k} ${y - k}L${x + k} ${y + k}M${x + k} ${y - k}L${x - k} ${y + k}"/>`, rivalidad: `<path class="glyph" d="M${x - k} ${y + k}L${x + k} ${y - k}"/>`, alianza: `<circle class="glyph fill" cx="${x}" cy="${y}" r="3"/>`, socios: `<circle class="glyph" cx="${x}" cy="${y}" r="3"/>` })[t] ?? '';
const toneColor = (v) => (v === null ? 'transparent' : `color-mix(in oklab, var(${v >= 0 ? '--sideA' : '--war'}) ${Math.round(Math.min(1, Math.abs(v) / 4) * 85)}%, var(--neutral))`);
const toneWord = (v) => (v === null ? 'pocos datos' : v >= 3 ? 'muy cooperativo' : v >= 1 ? 'más cooperativo que hostil' : v > -1 ? 'mixto' : 'hostil');
const both = (a, b) => `${a} ${/^h?[ií](?!e)/i.test(b) ? 'e' : 'y'} ${b}`;
const nameOf = (i) => S.alliances.actors.find((a) => a.iso === i)?.name ?? i;
const pairTip = (p) => `${both(nameOf(p.a), nameOf(p.b))}\n${TYPES[p.type]}\nTrato en las noticias: ${toneWord(p.tone)}${p.tone !== null ? ` (${nf(1).format(p.tone)})` : ''}`;

const countryName = (iso) => world?.features.find((f) => f.properties.iso === iso)?.properties.name ?? nameOf(iso);
// Vínculos de un país cualquiera: bloques, pactos, apoyos y rivalidades, más los grupos armados que respalda.
function ties(iso) {
  const A = S.alliances, out = { guerra: [], rivalidad: [], alianza: [], socios: [] }, seen = new Set([iso]);
  const other = (p) => (p.pair[0] === iso ? p.pair[1] : p.pair[1] === iso ? p.pair[0] : null);
  const add = (k, i, why) => { if (i && !seen.has(i)) { seen.add(i); out[k].push({ iso: i, why }); } };
  for (const r of A.rivals) add(r.level, other(r));
  for (const p of A.pacts) add('alianza', other(p), p.name);
  for (const b of A.blocs) if (b.kind === 'defensa' && b.mutual !== false && b.members.includes(iso)) for (const m of b.members) add('alianza', m, b.name);
  for (const p of A.partners) add('socios', other(p), p.name);
  // Solo los bloques chicos dicen algo sobre el vínculo entre dos países; BRICS u OPEP, no.
  for (const b of A.blocs) if (['ue', 'aukus', 'ccg', 'quad', 'g7', 'cedeao'].includes(b.id) && b.members.includes(iso)) for (const m of b.members) add('socios', m, b.name);
  out.groups = S.groups.list.filter((g) => g.at && g.backers?.some((b) => b.iso === iso && !b.past)).map((g) => ({ ...g, by: g.backers.find((b) => b.iso === iso) }));
  return out;
}
function tiesPanel(A) {
  const me = ui.actor, R = ties(me), known = new Set(A.actors.map((a) => a.iso)), opts = [...A.actors.map((a) => [a.iso, a.name]), ...(known.has(me) ? [] : [[me, countryName(me)]])].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const part = (t, l, show) => (l.length ? `<div><dt>${t}</dt><dd>${show(l)}</dd></div>` : ''), names = (l) => esc(l.map((x) => countryName(x.iso)).sort((a, b) => a.localeCompare(b, 'es')).join(', '));
  const why = (l) => l.map((x) => `${esc(countryName(x.iso))}${x.why ? ` <small>${esc(x.why)}</small>` : ''}`).join('<br>');
  const defence = Object.entries(Object.groupBy(R.alianza, (x) => x.why ?? '')).map(([k, l]) => `<b>${esc(k)}:</b> ${names(l)}`).join('<br>');
  const few = R.socios.filter((x) => !A.blocs.some((b) => b.name === x.why)), many = Object.entries(Object.groupBy(R.socios.filter((x) => !few.includes(x)), (x) => x.why)).map(([k, l]) => `<b>${esc(k)}:</b> ${names(l)}`).join('<br>');
  const any = Object.values(R).some((l) => l.length);
  return `<h2>Quién está con ${esc(countryName(me))} y quién en contra</h2>
    <p class="note lead">Elegí un país<span class="maphint"> acá o tocalo en el mapa</span>.</p>
    <div class="filters"><select data-ui="actor" aria-label="País">${options(opts, me)}</select></div>
    ${any ? `<dl class="def">${part('En guerra o con ataques directos', R.guerra, names)}${part('Rivales', R.rivalidad, names)}${part('Alianza de defensa', R.alianza, () => defence)}${part('Socios y apoyos', few, why)}${part('Comparte bloque con', many ? [1] : [], () => many)}
    ${part('Grupos armados que apoya', R.groups, (l) => l.map((g) => `<button type="button" class="link" data-group="${g.id}">${esc(g.name)}</button>${g.by.alleged || g.by.denied ? ` <em>${g.by.denied ? 'denunciado; lo niega' : 'denunciado'}</em>` : ''}`).join('<br>'))}</dl>` : '<p class="lead">Este país no tiene vínculos cargados en FWAR.</p>'}`;
}
function spheresPanel() {
  const P = S.spheres, r = P.regional.find((x) => x.iso === ui.sphere), L = (p, min) => P.countries.filter((c) => c.lead === p && Math.max(...c.pts) >= min);
  const names = (l) => esc(l.map((c) => c.name).sort((a, b) => a.localeCompare(b, 'es')).join(', '));
  const pick = `<div class="filters"><select data-ui="sphere" aria-label="Potencia">${options([['', 'Estados Unidos, China y Rusia'], ...P.regional.map((x) => [x.iso, x.name])], ui.sphere)}</select></div>`;
  if (r) return `<h2>Influencia de ${esc(r.name)}</h2>${pick}<p class="lead">${esc(r.note)}</p><table><thead><tr><th>País</th><th>Cómo influye</th></tr></thead><tbody>${r.ties.map((t) => `<tr><td>${esc(t.name)}</td><td>${VIA[t.via]}<small class="rng wrap">${esc(t.note)}</small></td></tr>`).join('')}</tbody></table><p class="note lead">Revisión manual del ${day(P.asOf.replaceAll('-', ''))}.</p>`;
  return cols(`<h2>Quién pesa más en cada país</h2>${pick}
    <p class="note lead">FWAR suma un punto por cada señal comprobable: pacto de defensa, tropas o bases, principal proveedor de armas, mayor socio comercial, afinidad al votar en la ONU y principal acreedor, siempre entre las tres potencias. <span class="maphint">Tocá un país en el mapa para ver sus señales.</span></p>
    <table><thead><tr><th>Potencia</th><th class="num">Dos señales o más</th><th class="num">Una sola</th></tr></thead><tbody>${P.powers.map((p) => `<tr><td><span class="mark" style="background:var(${POWER[p].color})"></span> ${POWER[p].name}</td><td class="num"><b>${L(p, 2).length}</b></td><td class="num">${L(p, 1).length - L(p, 2).length}</td></tr>`).join('')}<tr><td><span class="mark" style="background:var(--ink2)"></span> Disputados</td><td class="num">–</td><td class="num">${P.countries.filter((c) => !c.lead).length}</td></tr></tbody></table>
    <details><summary>Qué mide y qué no</summary><p>Armas: proveedor del 25 % o más de las importaciones de armamento pesado entre ${P.arms.replace('-', ' y ')} (${ext('https://www.sipri.org/databases/armstransfers', 'SIPRI')}). Comercio de bienes de ${P.trade} (${ext('https://comtradeplus.un.org/', 'ONU, Comtrade')}). Tropas: ${ext(P.src, 'lista de bases en el exterior')}, revisada a mano. <button type="button" class="link" data-amode="bases">Ver las bases en el mapa</button></p>
    <p>Votos: las ${P.votes.count} votaciones de la Asamblea General con el mundo dividido, de ${P.votes.from.slice(0, 4)} a ${P.votes.to.slice(0, 4)} (${ext('https://digitallibrary.un.org/record/4060887', 'Biblioteca de la ONU')}). El país típico coincide ${P.votes.median[1]} % con China, ${P.votes.median[2]} % con Rusia y ${P.votes.median[0]} % con Estados Unidos. Por eso la señal cuenta solo si un país supera eso por 10 puntos o más, y China casi nunca la recibe: votar como ella es lo habitual.</p>
    <p>Deuda: acreedores públicos y privados con el 25 % o más de la deuda pública externa en ${P.debt.year} (${ext('https://www.worldbank.org/en/programs/debt-statistics/ids', 'Banco Mundial')}). Solo hay datos de ${Object.keys(P.debt.countries).length} países de ingresos bajos y medios. No incluye préstamos del FMI ni deudas que no se informan.</p>
    <p>Una sola señal es un indicio débil: comerciar mucho con China no pone a un país bajo su influencia. Votar parecido tampoco prueba influencia: puede ser una coincidencia de intereses. No se miden inversiones. La Unión Europea, que es el mayor socio de muchos países, no se compara.</p></details>`, `${P.powers.map((p) => `<h3>${POWER[p].name}</h3><p>${names(L(p, 2))}.</p>`).join('')}
    <h3>Disputados</h3><p class="note">Las señales empatan entre dos o tres potencias.</p><p>${names(P.countries.filter((c) => !c.lead))}.</p>`);
}

// En pantallas chicas la matriz se reemplaza por la lista de vínculos de un país.
function relations(A) {
  const order = { guerra: 0, rivalidad: 1, alianza: 2, socios: 3, ninguno: 4 }, me = ui.actor;
  const l = A.pairs.filter((p) => p.a === me || p.b === me).sort((x, y) => order[x.type] - order[y.type] || (x.tone ?? 99) - (y.tone ?? 99));
  return `<div class="rel">${l.length ? '' : '<p class="note">El trato en las noticias se mide solo entre los 19 actores principales.</p>'}<ul class="list">${l.map((p) => `<li><button type="button" class="row" data-pair="${p.a}|${p.b}"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style="overflow:visible">${glyph(p.type, 7, 7)}</svg><b>${esc(nameOf(p.a === me ? p.b : p.a))}</b><span class="tone"><i style="background:${toneColor(p.tone)}"></i></span><small>${TYPES[p.type]}. Trato ${toneWord(p.tone)}</small></button></li>`).join('')}</ul></div>`;
}
function alliances() {
  const A = S.alliances, n = A.actors.length, at = new Map(A.pairs.map((p) => [`${p.a}|${p.b}`, p]));
  const pair = (i, j) => at.get(`${A.actors[i].iso}|${A.actors[j].iso}`) ?? at.get(`${A.actors[j].iso}|${A.actors[i].iso}`);
  const C = 19, L = 116, T = 24, W = L + n * C + 2;
  let cells = '';
  for (let i = 0; i < n; i++) {
    cells += `<text x="${L - 6}" y="${T + i * C + 13.5}" text-anchor="end">${esc(A.actors[i].iso === 'ARE' ? 'Emiratos' : A.actors[i].name)}</text><text x="${L + i * C + C / 2}" y="${T - 7}" text-anchor="middle" style="font-size:7.6px">${A.actors[i].iso}</text>`;
    for (let j = 0; j < n; j++) if (i !== j) { const p = pair(i, j), k = `${p.a}|${p.b}`;
      cells += `<rect class="cell${ui.pair === k ? ' sel' : ''}" x="${L + j * C}" y="${T + i * C}" width="${C}" height="${C}" style="fill:${toneColor(p.tone)}" data-pair="${k}" data-tip="${esc(pairTip(p))}"/>${glyph(p.type, L + j * C + C / 2, T + i * C + C / 2)}`; }
  }
  const sel = ui.pair && at.get(ui.pair), g = (t) => `<span><svg width="14" height="14" viewBox="0 0 14 14" style="overflow:visible">${glyph(t, 7, 7)}</svg>${TYPES[t]}</span>`;
  const sh = (title, note, l) => (l.length ? `<h3>${title}</h3><p class="note">${note}</p><table><tbody>${l.map((p) => `<tr><td><button type="button" class="link" data-pair="${p.a}|${p.b}">${esc(both(nameOf(p.a), nameOf(p.b)))}</button></td><td>${TYPES[p.type]}</td><td class="num">${signed(p.change)}</td></tr>`).join('')}</tbody></table>` : '');
  const bloc = (b) => `<tr><td><button type="button" class="link" data-bloc="${b.id}" aria-pressed="${ui.bloc === b.id}">${esc(b.name)}</button>${ui.bloc === b.id ? `<p class="note lead">${esc(b.note)}</p><p class="note lead">${esc(b.memberNames.join(', '))}.</p>${b.inConflict.length ? `<p class="lead">Con miembros en guerra: ${b.inConflict.map((id) => `<button type="button" class="link" data-go="conflictos/${id}">${esc(S.conflicts.find((c) => c.id === id).name)}</button>`).join(', ')}.</p>` : ''}` : ''}</td><td class="num">${b.members.length}</td><td class="num" data-tip="${esc(toneWord(b.tone))}">${b.tone === null ? '–' : nf(1).format(b.tone)}</td></tr>`;
  const table = (k) => `<table><thead><tr><th>Bloque</th><th class="num">Países</th><th class="num">Trato interno</th></tr></thead><tbody>${A.blocs.filter((b) => b.kind === k).map(bloc).join('')}</tbody></table>`;
  const mode = segment('amode', [['vinculos', 'Vínculos'], ['esferas', 'Esferas'], ['bases', 'Bases'], ['bloques', 'Bloques']], ui.amode, 'Qué mostrar en el mapa');
  if (ui.amode === 'esferas') return mode + spheresPanel();
  if (ui.amode === 'bases') return mode + basesPanel();
  if (ui.amode === 'bloques') return `${mode}<h2>Bloques y pactos</h2><p class="note lead maphint">Elegí uno para verlo en el mapa.</p>${cols(`<h3>Pactos de defensa</h3>${table('defensa')}`, `<h3>Bloques políticos y económicos</h3>${table('politico')}`)}
    <p class="note lead">Trato interno: promedio de −10 a 10 según las noticias de los últimos 28 días. Fichas revisadas el ${day(S.asOf.replaceAll('-', ''))}.</p>`;
  return mode + cols(tiesPanel(A), `<h2 class="sec">Cómo se tratan hoy los principales actores</h2>
    <p class="note lead">El símbolo es el vínculo formal. El color es el trato que reflejan las noticias de los últimos 28 días.</p>
    ${relations(A)}
    <div class="matrix"><svg viewBox="0 0 ${W} ${T + n * C + 2}" role="group" aria-label="Matriz de relaciones entre actores">${cells}</svg></div>
    <div class="key">${['guerra', 'rivalidad', 'alianza', 'socios'].map(g).join('')}<span>Hostil <i class="ramp" style="background:linear-gradient(90deg,var(--war),var(--neutral),var(--sideA))"></i> Cooperativo</span></div>
    ${sel ? `<h3 id="pairbox">${esc(both(nameOf(sel.a), nameOf(sel.b)))}</h3><p>${TYPES[sel.type]}. ${sel.ties.length ? `Comparten: ${esc(sel.ties.join('; '))}. ` : ''}Trato ${toneWord(sel.tone)}${sel.change !== null ? `, ${Math.abs(sel.change) < 0.3 ? 'sin cambios claros' : sel.change > 0 ? 'mejor' : 'peor'} que en los dos meses anteriores` : ''}.</p><p class="note lead">Trato desde 2015. Por encima de cero predomina la cooperación.</p><div class="chart" id="ptone"></div>` : '<p class="note lead">Elegí un casillero para ver el detalle del par.</p>'}
    ${sh('Alianzas que se enfrían', 'Aliados o socios cuyo trato empeoró frente a los dos meses anteriores.', A.shifts.cracks)}
    ${sh('Rivales que empeoran', 'Cambio en el trato, en una escala de −10 a 10.', A.shifts.worsening)}
    ${sh('Rivales que se acercan', 'Puede deberse a negociaciones y no a un cambio de fondo.', A.shifts.thaws)}
    <details><summary>Cómo se mide el trato</summary><p>Es el promedio de la escala Goldstein, que asigna a cada hecho entre dos países un valor de −10 (ataque) a 10 (cooperación). Las fichas de alianzas fueron revisadas el ${day(A.asOf ?? S.asOf.replaceAll('-', ''))}.</p></details>`);
}

const SHIPS = /\b(ships?|shipping|tankers?|vessels?|strait|hormuz|red sea|bab[ -]el|maritime|piracy|pirates?|navire|pétrolier|détroit|buques?|petroleros?|barcos?|ormuz|mar rojo|estrecho|mar[íi]tim[oa]s?|pirater[íi]a|puertos?|portacontenedores)\b/i;
const ROUTES = [['', 'Barcos'], ['trenes', 'Trenes'], ['petroleo', 'Petróleo'], ['gas', 'Gas'], ['cables', 'Cables']];
const warLinks = (ids) => { const C = ids.map((id) => S.conflicts.find((c) => c.id === id)).filter(Boolean); return C.length ? `<p>Conflictos: ${C.map((c) => `<button type="button" class="link" data-go="conflictos/${c.id}">${esc(c.name)}</button>`).join(', ')}</p>` : ''; };
function railPanel() {
  const I = SEA?.infra, K = I?.kinds[view.id], top = segment('route', ROUTES, view.id, 'Qué ver'); if (!K) return `${top}<h2>${LINES[view.id].plural}</h2><p class="lead">No se pudieron cargar los datos.</p>`;
  const sel = I.lines.find((r) => r.id === ui.rail && r.kind === view.id), mark = (x) => `<i class="rl" style="border-top:4px ${x.dash ? 'dashed' : 'solid'} var(${x.color})"></i>`;
  const item = (r) => `<li${r === sel ? ' class="on"' : ''}><button type="button" class="srow" data-rail="${r.id}" aria-pressed="${r === sel}">${mark(RAIL[r.status])}<span><b>${esc(r.name)}</b><small>${esc(r.volume)} · ${RAIL[r.status].label}</small></span></button></li>`;
  const picked = (r) => `<button type="button" class="back" data-route="${view.id}">← Todos los ${LINES[view.id].plural.toLowerCase()}</button>
    <h2>${esc(r.name)}</h2><div class="picked"><p class="note lead linest">${mark(RAIL[r.status])}${esc(r.volume)} · ${RAIL[r.status].label}</p>
    <p>${esc(r.why)}</p><p>${esc(r.note)}</p>${r.resources.length ? `<p>Recursos: ${r.resources.map((id) => `<button type="button" class="link" data-go="conflictos/recursos/${id}">${esc(resType(id).name)}</button>`).join(', ')}</p>` : ''}
    ${warLinks(r.conflicts)}<p class="note">${r.src.length > 1 ? 'Fuentes' : 'Fuente'}: ${r.src.map((u) => ext(u, esc(host(u)))).join(', ')}</p></div>
    <h2 class="sec">${LINES[view.id].plural}</h2>`;
  const rank = Object.keys(RAIL), l = I.lines.filter((r) => r.kind === view.id).sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status));
  return `${top}${sel ? picked(sel) : `<h2>${esc(K.title)}</h2>`}
    <p class="note lead">Tocá una línea, acá o en el mapa, para ver por qué importa.</p>
    ${cols(`<ul class="list">${l.map(item).join('')}</ul>`, `<h3>${esc(K.head)}</h3>
    <dl class="scale">${K.scale.map((x) => `<div><dt>${esc(x.n)}</dt><dd>${esc(x.d)} <small>${ext(x.src, esc(host(x.src)))}</small></dd></div>`).join('')}</dl>
    <p class="lead">${esc(K.text)}</p>
    <details><summary>De dónde salen los datos</summary><p>Lista cargada a mano y revisada el ${isoDay(I.asOf)}: no es completa ni en tiempo real. Los volúmenes no se pueden comparar entre sí sin cuidado, porque cada fuente mide algo distinto. Los trazados del mapa son aproximados.</p></details>`)}`;
}
// Tocar Rutas, una de sus secciones o «Todos…» vuelve a la vista general, sin nada elegido.
function openRoute(id) {
  const here = view.tab === 'mar' && (view.id ?? '') === id; ui.strait = ui.rail = null; if (!here) return go('mar', id); render(); worldView();
}
function openRail(id) {
  ui.rail = ui.rail === id ? null : id; render(); if (ui.rail) fitRail(); else worldView();
}
function openStrait(id) {
  ui.strait = ui.strait === id ? null : id; render(); const p = strait(ui.strait); if (!mapReady) return;
  if (p) map.easeTo({ center: p.at, zoom: Math.max(3, map.getZoom()) }); else worldView();
}
const lineOpen = () => LINES[view.id] && SEA?.infra?.lines.some((r) => r.id === ui.rail && r.kind === view.id);
function fitRail() {
  const L = SEA?.infra?.lines.find((r) => r.id === ui.rail)?.lines; if (!L || !mapReady || size.hidden) return;
  // Los cables del Pacífico cruzan el meridiano 180: se encuadran de un solo lado.
  const l = L.flat(), wrap = l.some((p) => Math.abs(p[0]) === 180), x = l.map((p) => (wrap && p[0] < 0 ? p[0] + 360 : p[0])), y = l.map((p) => p[1]);
  map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: small.matches ? 34 : 70, maxZoom: 5 });
}
function seaPanel() {
  if (LINES[view.id]) return railPanel();
  return segment('route', ROUTES, '', 'Qué ver') + shipsPanel();
}
function shipsPanel() {
  if (!SEA?.through) return '<h2>Tráfico marítimo</h2><p class="lead">Todavía no hay datos de barcos. Se vuelven a pedir en unas horas.</p>';
  const P = SEA.points.filter((p) => p.now !== null && p.base >= 3), hit = P.filter((p) => seaLevel(p) === 'bad' || seaLevel(p) === 'low').sort((a, b) => a.change - b.change), rest = P.filter((p) => !hit.includes(p)).sort((a, b) => b.now - a.now);
  const n1 = (x) => nf(x < 10 ? 1 : 0).format(x), sel = strait(ui.strait);
  const rowOf = (p) => `<tr data-strait="${p.id}"${p === sel ? ' class="on"' : ''}><td><button type="button" class="link" aria-pressed="${p === sel}">${esc(p.name)}</button></td><td class="num">${n1(p.now)}</td><td class="num">${n1(p.base)}</td><td class="num"><b>${change(p.change)}</b></td></tr>`;
  // El paso elegido va arriba de todo, con su propio título: así lo que se lee coincide con lo que se tocó.
  const picked = (p) => `<button type="button" class="back" data-route="">← Todos los pasos</button>
    <h2>${esc(p.name)}: ${p.now === null ? 'sin datos recientes' : `${n1(p.now)} barcos por día; en ${SEA.base} eran ${n1(p.base)}`}</h2>
    <div class="picked"><p>${esc(p.note)}${p.now === null ? '' : ` ${n1(p.tanker)} petroleros y buques tanque por día.`}</p>
    <div class="chart">${plot(p.monthly.map((m) => ({ v: m.v, tip: `${month(m.m)}: ${nf(1).format(m.v)} barcos por día` })), { kind: 'line', label: `Barcos por día en ${p.name}, por mes desde 2019`, fmt: (x) => nf().format(x), ticks: yearTicks(p.monthly.map((m) => m.m)) })}</div>
    ${warLinks(p.conflicts)}</div><h2 class="sec">Todos los pasos</h2>`;
  const table = (l) => `<table class="tap"><thead><tr><th>Paso</th><th class="num">Hoy</th><th class="num">${SEA.base}</th><th class="num">Cambio</th></tr></thead><tbody>${l.map(rowOf).join('')}</tbody></table>`;
  const I = SEA.incidents, kinds = [...new Set(I.map((i) => i.kind))], shown = I.filter((i) => !ui.ikind || i.kind === ui.ikind), all = ui.more || shown.length <= 15;
  return `${sel ? picked(sel) : `<h2>${hit.length ? `${hit.length} de ${P.length} pasos clave ${hit.length === 1 ? 'tiene' : 'tienen'} mucho menos tráfico que en ${SEA.base}` : 'Barcos por los pasos clave del mundo'}</h2>`}
    <p class="note lead">Promedio de barcos por día en las últimas cuatro semanas con datos, hasta el ${day(SEA.through)}, comparado con ${SEA.base}. Tocá un paso para ver su historia.</p>
    ${cols(`${hit.length ? `<h3>Con mucho menos tráfico</h3>${table(hit)}` : ''}
    <h3>Cerca de lo normal o con más barcos</h3>${table(rest)}`, `<h3>Incidentes con barcos</h3>
    <p class="note">${I.length} entre el ${isoDay(I.at(-1).date)} y el ${isoDay(I[0].date)}. Esta lista se carga a mano a partir de avisos navales; no es completa ni en tiempo real. Las posiciones son aproximadas.</p>
    <div class="filters"><select data-ui="ikind" aria-label="Tipo de incidente">${options([['', `Todos los incidentes (${I.length})`], ...kinds.map((k) => [k, `${INCIDENT[k]} (${I.filter((i) => i.kind === k).length})`])], ui.ikind)}</select></div>
    <ul class="news inc">${(all ? shown : shown.slice(0, 15)).map((i) => `<li><b>${esc(i.place)}</b><span>${esc(i.ship)}. ${esc(i.result)}.</span><small>${isoDay(i.date)} · ${INCIDENT[i.kind]}${i.ukmto ? ` · aviso UKMTO ${esc(i.ukmto)}` : ''} · ${ext(i.src, esc(host(i.src)))}</small></li>`).join('')}</ul>
    ${all ? '' : `<button type="button" class="btn wide" data-more="1">Ver los ${shown.length} incidentes</button>`}
    <h3>Titulares sobre el mar</h3><p class="note">Se eligen solos por palabras clave, entre las noticias de los últimos días.</p><div id="seanews"><p class="note">Cargando…</p></div>
    <details><summary>De dónde salen los datos</summary><p>Tráfico: ${ext('https://portwatch.imf.org/', 'FMI y Universidad de Oxford, PortWatch')}, a partir de señales satelitales de los barcos. Se publica cada semana. Los barcos que apagan el transmisor no se cuentan, así que en zonas de guerra el número real puede ser mayor.</p>
    <p>Incidentes: avisos de la oficina naval británica UKMTO y otros organismos, reunidos por ${ext('https://palaemonmaritime.com/', 'Palaemon Maritime')} y la prensa. Las rutas del mapa son orientativas.</p></details>`)}`;
}
async function fillSea() {
  const draw = (l) => newsList(l.filter((n) => SHIPS.test(n.title)).slice(0, 12));
  fill('#seanews', 'api/news?severity=1&limit=2000', draw);
}

const newsPanel = () => `<h2>Titulares sobre conflictos y seguridad</h2>
  <div class="filters"><select data-ui="newsConflict" aria-label="Conflicto">${options([['', 'Todos los conflictos'], ...S.conflicts.map((c) => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1], 'es'))], ui.newsConflict)}</select>
  <select data-ui="newsSev" aria-label="Tema">${options([['1', 'Todos los temas'], ['2', 'Crisis y violencia'], ['3', 'Solo violencia']], ui.newsSev)}</select></div>
  <div id="newsbox"><p class="note">Cargando…</p></div><details><summary>Medios consultados</summary><p>${S.status.feeds.map((f) => `${esc(f.source)}${f.ok ? '' : ' (sin respuesta)'}`).filter((x, i, a) => a.indexOf(x) === i).join(', ')}.</p></details>`;
async function fillNews() {
  try { const l = await get(`api/news?severity=${ui.newsSev}${ui.newsConflict ? `&conflict=${ui.newsConflict}` : ''}`); if ($('#newsbox')) $('#newsbox').innerHTML = newsList(l); }
  catch { if ($('#newsbox')) $('#newsbox').innerHTML = '<p class="note">No se pudieron cargar los titulares.</p>'; }
}

/* Informes: un texto para leer de corrido, armado con los datos del tablero. Las probabilidades salen de
   situaciones parecidas desde 1990; los textos de cada escenario están en data/outlook.json. */
const five = (p) => { const u = p.map((x) => x * 20), n = u.map(Math.floor), rest = 20 - n.reduce((a, b) => a + b, 0); u.map((x, i) => [x - n[i], i]).sort((a, b) => b[0] - a[0]).slice(0, rest).forEach(([, i]) => n[i]++); return n.map((x) => x * 5); };
// Los porcentajes hablan de muertes y los textos, de hechos: van separados, porque menos muertes no es lo mismo que una tregua.
const SCEN = [['worse', 'Si empeora'], ['same', 'Si sigue igual'], ['better', 'Si mejora']];
const TREND = [['Suben', 'haya más muertes'], ['Siguen parecidas', 'haya una cantidad parecida de muertes'], ['Bajan', 'haya menos muertes']];
const CHANCE = { alta: 'alta (probable o muy probable)', moderada: 'moderada (puede pasar o no, casi por igual)', baja: 'baja (improbable)' };
const scenOf = (c) => S.scenarios.list[c.id];
const spanText = ([a, b]) => (a.slice(0, 4) === b.slice(0, 4) ? `de ${month(a, { month: 'long' })} a ${month(b, { month: 'long' })} de ${b.slice(0, 4)}` : `de ${month(a, { month: 'long' })} de ${a.slice(0, 4)} a ${month(b, { month: 'long' })} de ${b.slice(0, 4)}`);
// Con menos del 45 % ningún camino se destaca: decir cuál va primero daría una certeza falsa.
const likely = (o, than) => { const n = five(o.p), i = n.indexOf(Math.max(...n)); return n[i] >= 45 ? `lo más probable es que ${TREND[i][1]}${i === 1 ? ` a la de ${than}` : ` que en ${than}`} (${n[i]}\u00a0% de probabilidad)` : `no hay un resultado claramente más probable`; };
const outlookText = ({ q, y }) => (q && y && Math.max(...five(q.p)) < 45 && Math.max(...five(y.p)) < 45 ? 'Ningún resultado es claramente más probable, ni a 3 ni a 12 meses.' : [q && `En los próximos tres meses, ${likely(q, 'los tres anteriores')}.`, y && `En los próximos doce, ${likely(y, 'los doce anteriores')}.`].filter(Boolean).join(' '));
const rare = (c) => { const x = scenOf(c), t = S.scenarios.test.spans; return x && Object.keys(x).some((k) => x[k].far > t[k].far95); };
const today = () => new Date(S.status.now ?? Date.now()).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
// Semana del calendario (ISO 8601): va de lunes a domingo y lleva el año en que cae su jueves.
function isoWeek(ms) {
  const d = new Date(ms), t = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), from = t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5, year = new Date(from + 3 * 864e5).getUTCFullYear();
  return { n: 1 + Math.floor((from + 3 * 864e5 - Date.UTC(year, 0, 1)) / 6048e5), year, from, to: from + 6 * 864e5 };
}
const week = () => isoWeek(S.status.now ?? Date.now()), weekName = () => { const w = week(); return `semana ${w.n} de ${w.year}`; };
const weekSpan = () => { const { from, to } = week(), f = (t, o) => new Date(t).toLocaleDateString('es', { timeZone: 'UTC', ...o }), M = { day: 'numeric', month: 'long' }; return `${f(from, f(from, { month: 'long' }) === f(to, { month: 'long' }) ? { day: 'numeric' } : M)} al ${f(to, M)}`; };
const reportName = (c) => (c ? `Informe de situación: ${shortName(c)}` : 'Informe de situación mundial');
const versus = (a, b) => { const d = b >= 50 ? a / b - 1 : null; return d === null ? '' : d > 1 ? `${nf(1).format(a / b)} veces las del año previo` : Math.abs(d) < 0.1 ? 'casi las mismas que el año previo' : `${pct(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que el año previo`; };
const people = (n) => `<b>${big(n)}</b>${n >= 1e6 ? ' de' : ''}`;
const longMonth = (m) => `${month(m, { month: 'long' })} de ${m.slice(0, 4)}`;
const inText = (n) => esc(n).replace(/^(Canal|Estrecho|Cabo|Paso|Mar|Golfo) /, (w) => `el ${w.toLowerCase()}`);

const SHORT = { ucrania: 'Ucrania', iran: 'Irán', yemen: 'Yemen', gaza: 'Gaza', libano: 'Líbano', siria: 'Siria', sudan: 'Sudán', etiopia: 'Etiopía', congo: 'Congo', sahel: 'Sahel', nigeria: 'Nigeria', somalia: 'Somalia', sursudan: 'Sudán del Sur', mozambique: 'Mozambique', camerun: 'Camerún', afpak: 'Afganistán y Pakistán', indopak: 'India y Pakistán', myanmar: 'Myanmar', tailandia: 'Tailandia y Camboya', taiwan: 'Taiwán', marchina: 'Mar de China', senkaku: 'China y Japón', corea: 'Corea', otan: 'OTAN y Rusia', cuba: 'Cuba', venezuela: 'Venezuela', colombia: 'Colombia', haiti: 'Haití', mexico: 'México', ecuador: 'Ecuador' };
const shortName = (c) => SHORT[c.id] ?? c.name;
// Al imprimir (o al generar los PDF con scripts/build-reports.mjs) la hoja mide lo que una pantalla de celular.
const PAPER = window.fwarPaper ?? null, SHEET = 390, GUT = 24;
let paper = !!PAPER;
const HOME = PAPER?.site ?? `${location.origin}${location.pathname}`;
// Datos que piden los informes. Se guardan para que al imprimir ya esté todo y no haya que esperar.
const kept = new Map(), wanted = new Set();
const need = (u) => { const k = kept.get(u); if (!k || k.at !== S.status.newsAt) wanted.add(u); return k?.data ?? null; };
const deathsOf = (c) => need(`api/deaths?isos=${c.deaths.parts.join()}`);
const wide = () => !paper && $('aside').clientWidth >= TWO;
const sheetW = () => (paper ? SHEET - 2 * GUT : Math.min(1120, $('aside').clientWidth - (wide() ? 72 : 40)));
let across = false; // el gráfico que se está armando ocupa las dos columnas
const figW = () => Math.round(wide() && !across ? (sheetW() - 56) / 2 : sheetW());

/* Mapas de los informes: SVG propio, para que salgan nítidos en el PDF. */
const mercator = ([x, y]) => [x, -Math.log(Math.tan(Math.PI / 4 + y * Math.PI / 360)) * 180 / Math.PI];
// Equal Earth: conserva las superficies, así África no se ve más chica que Groenlandia.
const equalEarth = ([x, y]) => { const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(y * Math.PI / 180)), a = t * t, b = a * a * a; return [2 * Math.sqrt(3) * (x - 15) * Math.cos(t) / (3 * (9 * 0.003796 * b * a + 7 * 0.000893 * b + 3 * -0.081106 * a + 1.340264)), -(t * (1.340264 - 0.081106 * a + b * (0.000893 + 0.003796 * a))) * 180 / Math.PI]; };
function projectWorld({ w, h, box, proj }) {
  const mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], C = [[box[0], box[1]], [box[2], box[3]], [box[0], box[3]], [box[2], box[1]], [box[0], mid[1]], [box[2], mid[1]]].map(proj), X = C.map((p) => p[0]), Y = C.map((p) => p[1]);
  const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), k = Math.min(w / (x1 - x0), h / (y1 - y0)), at = (p) => { const [x, y] = proj(p); return [(x - (x0 + x1) / 2) * k + w / 2, (y - (y0 + y1) / 2) * k + h / 2]; };
  const land = [];
  for (const f of world?.features ?? []) {
    const rings = []; let d = '';
    for (const poly of f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) for (const ring of poly) {
      const pts = []; let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
      for (const q of ring) { const p = at(q); a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); e = Math.max(e, p[1]); const l = pts.at(-1); if (!l || Math.abs(p[0] - l[0]) + Math.abs(p[1] - l[1]) > 0.9) pts.push(p); }
      if (b < 0 || a > w || e < 0 || c > h || pts.length < 3 || (b - a < 1.2 && e - c < 1.2)) continue;
      rings.push(pts); d += `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`;
    }
    if (d) land.push({ iso: f.properties.iso, name: f.properties.name, d, rings });
  }
  return { at, land };
}
const inside = ([x, y], rings) => { let on = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
const drawn = new Map();
const once = (key, f) => { if (!world) return f(); if (!drawn.has(key)) { if (drawn.size > 40) drawn.clear(); drawn.set(key, f()); } return drawn.get(key); };
// Zona de un conflicto: países en rojo, pasos marítimos y hechos de las últimas 48 horas.
function zoneMap(c, w, h, mini = false) {
  const ev = mini ? [] : need('api/events')?.features ?? [];
  return once(`${c.id}|${w}|${h}|${ev.length}|${S.status.newsAt}`, () => {
    const pad = Math.max(1.5, (c.bbox[2] - c.bbox[0]) * 0.12), box = [c.bbox[0] - pad, Math.max(-60, c.bbox[1] - pad), c.bbox[2] + pad, Math.min(78, c.bbox[3] + pad)], { at, land } = projectWorld({ w, h, box, proj: mercator });
    const hot = new Set(c.theatre), taken = [], free = (b) => b[0] > 4 && b[2] < w - 4 && b[1] > (mini ? 2 : 20) && b[3] < h - (mini ? 2 : 20) && !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    const deg = at([1, 0])[0] - at([0, 0])[0], step = [1, 2, 5, 10, 20].find((s) => s * deg >= 52) ?? 30, grid = [];
    for (let x = -180; x <= 200; x += step) { const [px] = at([x, box[1]]); if (!mini && px > 26 && px < w - 26) grid.push(`<path class="g" d="M${px.toFixed(1)} 0V${h}"/><text class="gt" x="${px.toFixed(1)}" y="${h - 7}" text-anchor="middle">${Math.abs(x)}°${x < 0 ? ' O' : x ? ' E' : ''}</text>`); }
    for (let y = -60; y <= 80; y += step) { const [, py] = at([box[0], y]); if (!mini && py > 14 && py < h - 26) taken.push([0, py - 16, 42, py + 2]) && grid.push(`<path class="g" d="M0 ${py.toFixed(1)}H${w}"/><text class="gt" x="6" y="${(py - 4).toFixed(1)}">${Math.abs(y)}°${y < 0 ? ' S' : y ? ' N' : ''}</text>`); }
    // Hechos: un punto por lugar, más grande si hubo más.
    const spots = new Map(); for (const f of ev) { const [x, y] = at(f.geometry.coordinates); if (x < 4 || x > w - 4 || y < 4 || y > h - 4) continue; const k = `${Math.round(x / 7)}|${Math.round(y / 7)}`, s = spots.get(k) ?? spots.set(k, { x, y, n: 0 }).get(k); s.n++; }
    const dots = [...spots.values()].map((s) => `<circle class="ev" cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${Math.min(8, 1.8 + Math.sqrt(s.n)).toFixed(1)}"/>`).join('');
    // Nombres: en el centro de la parte visible de cada país y solo si entran sin taparse.
    const spot = land.map((f) => { const P = []; for (let i = 0.5; i < 30; i++) for (let j = 0.5; j < 22; j++) { const p = [i * w / 30, j * h / 22]; if (p[1] > (mini ? 10 : 22) && p[1] < h - (mini ? 8 : 24) && inside(p, f.rings)) P.push(p); } if (!P.length) { const o = hot.has(f.iso) && center(f.iso); return o ? { f, n: 1, P: [at(o)] } : null; } const m = [P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length]; return { f, n: P.length, P: P.sort((a, b) => Math.hypot(a[0] - m[0], a[1] - m[1]) - Math.hypot(b[0] - m[0], b[1] - m[1])) }; }).filter((x) => x && (hot.has(x.f.iso) || x.n >= (mini ? 40 : 7))).sort((a, b) => hot.has(b.f.iso) - hot.has(a.f.iso) || b.n - a.n);
    const label = ({ f, P }) => { const on = hot.has(f.iso), L = f.name.length * (on ? 8 : 6.3); let p, x, b; for (p of on ? P : P.slice(0, 1)) { x = Math.max(8 + L / 2, Math.min(w - 8 - L / 2, p[0])); b = [x - L / 2, p[1] - 9, x + L / 2, p[1] + 7]; if (free(b)) break; b = null; } if (!b) return ''; taken.push(b); return `<text class="cn${on ? ' on' : ''}" x="${x.toFixed(1)}" y="${(p[1] + 4).toFixed(1)}" text-anchor="middle">${esc(f.name)}</text>`; };
    const own = spot.filter((x) => hot.has(x.f.iso)).map(label).join('');
    const sea = (c.context.straits ?? []).map(strait).filter(Boolean).map((p) => { const [x, y] = at(p.at); if (x < 8 || x > w - 8 || y < 8 || y > h - 8) return ''; const t = p.name, L = t.length * 6.4, right = x + L + 14 < w; const b = right ? [x - 6, y - 8, x + L + 12, y + 8] : [x - L - 12, y - 8, x + 6, y + 8]; if (taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return ''; taken.push(b); return `<path class="st" d="M${x - 5} ${y}l5 -5l5 5l-5 5z"/><text class="sn" x="${(x + (right ? 10 : -10)).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${esc(t)}</text>`; }).join('');
    const names = own + spot.filter((x) => !hot.has(x.f.iso)).map(label).join('');
    return `<svg class="rmap" viewBox="0 0 ${w} ${h}" role="img" aria-label="Mapa de la zona: ${esc(c.theatre.map(countryName).join(', '))}">${land.map((f) => `<path class="${hot.has(f.iso) ? 'hot' : 'land'}" d="${f.d}"/>`).join('')}${grid.join('')}${dots}${sea}${names}</svg>`;
  });
}
// Mundo: más rojo donde hubo más muertes, y los 10 conflictos clave con su número.
function planetMap(w, h) {
  return once(`mundo|${w}|${h}|${S.status.newsAt}`, () => {
    const { at, land } = projectWorld({ w, h, box: [-118, -36, 150, 68], proj: equalEarth }), D = new Map(S.forecast.countries.map((x) => [x.iso, x.last12])), R = w < 500 ? 7.5 : 10;
    const pins = S.conflicts.map((c) => { const [x, y] = at(c.at); return { c, x, y, ox: x, oy: y, n: c.context.top?.n }; }), top = pins.filter((p) => p.n);
    // Los números que se pisan se separan, con una línea al lugar real.
    for (let t = 0; t < 120; t++) for (const a of top) for (const b of top) if (a.n < b.n) { const dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy), m = (2 * R + 2 - d) / 2; if (m > 0) { a.x -= dx / d * m; a.y -= dy / d * m; b.x += dx / d * m; b.y += dy / d * m; } }
    return `<svg class="rmap" viewBox="0 0 ${w} ${h}" role="img" aria-label="Mapa mundial de conflictos">${land.map((f) => { const n = D.get(f.iso) ?? 0; return `<path class="land" d="${f.d}"/>${n >= 10 ? `<path class="heat" style="fill-opacity:${Math.min(0.95, heat(n) * 1.3).toFixed(2)}" d="${f.d}"/>` : ''}`; }).join('')}
      ${pins.filter((p) => !p.n).map((p) => `<svg x="${(p.x - 4).toFixed(1)}" y="${(p.y - 4).toFixed(1)}" width="8" height="8" viewBox="0 0 12 12" style="fill:${kindOf(p.c).color}" class="pn">${kindOf(p.c).shape}</svg>`).join('')}
      ${top.map((p) => `${Math.hypot(p.x - p.ox, p.y - p.oy) > 3 ? `<path class="lead" d="M${p.ox.toFixed(1)} ${p.oy.toFixed(1)}L${p.x.toFixed(1)} ${p.y.toFixed(1)}"/>` : ''}<circle class="pk" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${R}"/><text class="pt" x="${p.x.toFixed(1)}" y="${(p.y + R * 0.46).toFixed(1)}" style="font-size:${(R * 1.35).toFixed(1)}px" text-anchor="middle">${p.n}</text>`).join('')}</svg>`;
  });
}

/* Piezas de los informes. */
const reportLink = (c, t = c.name) => `<a class="link" href="${PAPER ? HOME : ''}#informes/${c.id}">${esc(t)}</a>`;
// En pantallas anchas: un gráfico va al lado del texto; con varios, el texto va arriba y los gráficos en pares.
// «split» es para listas largas junto a poco texto: todo a lo ancho y la lista en dos columnas.
const part = (title, text, fig = '', cls = '') => `<section class="rs${!fig || cls === 'split' ? '' : (fig.match(/<figure/g) ?? []).length > 1 || fig.includes('class="across"') ? ' two many' : ' two'} ${cls}"><h3>${title}</h3><div class="rt">${text}</div>${fig ? `<div class="rf">${fig}</div>` : ''}</section>`;
// Recibe funciones que dibujan. Si son impares, la última ocupa todo el ancho.
const gallery = (l) => { l = l.filter(Boolean); return l.map((f, i) => { across = l.length % 2 === 1 && i === l.length - 1; const html = f(); const out = across ? html.replace('<figure', '<figure class="across"') : html; across = false; return out; }).join(''); };
const figure = (title, note, body, foot = '') => `<figure><figcaption><b>${title}</b>${note ? `<span>${note}</span>` : ''}</figcaption>${body}${foot ? `<p class="foot">${foot}</p>` : ''}</figure>`;
const facts = (l) => `<dl class="rk">${l.map(([v, t, n]) => `<div><dd>${v}</dd><dt>${t}${n ? `<small>${n}</small>` : ''}</dt></div>`).join('')}</dl>`;
const alertBox = (html) => `<p class="ralert"><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M8 1.5 15 14H1z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6v4M8 11.6v.9" stroke="currentColor" stroke-width="1.5"/></svg><span>${html}</span></p>`;
// Barras horizontales; la rayita marca el valor de comparación.
const bars = (rows) => { const max = Math.max(...rows.flatMap((r) => [r.v, r.was ?? 0])) || 1; return `<ul class="rb">${rows.map((r) => `<li${r.tip ? ` data-tip="${esc(r.tip)}"` : ''}><span>${r.name}</span><b>${r.text}</b><i><u style="width:${Math.max(0.6, r.v / max * 100).toFixed(1)}%"></u>${r.was != null ? `<s style="left:${Math.min(99.5, r.was / max * 100).toFixed(1)}%"></s>` : ''}</i></li>`).join('')}</ul>`; };
const OUT = ['more', 'same', 'less'];
const stack = (p, min = 15) => `<i class="rx">${p.map((v, i) => (v ? `<u class="${OUT[i]}" style="flex:${v}">${v >= min ? `${v}\u00a0%` : `<small>${v}</small>`}</u>` : '')).join('')}</i>`;
const oddsTip = (n) => TREND.map(([t], i) => `${t}: ${n[i]} % de probabilidad`).join('\n');
// Una línea por resultado, con la cantidad de muertes que significa: «subir» es pasar de una vez y media lo de ahora y «bajar», no llegar a dos tercios.
const chances = (o) => { const p = five(o.p); return `<ul class="ro">${[`Suben: más de ${about(o.ref * 1.5)}`, 'Siguen parecidas', `Bajan: menos de ${about(o.ref / 1.5)}`].map((t, i) => `<li><span>${t}</span><i><u class="${OUT[i]}" style="width:${p[i]}%"></u></i><b>${p[i]}\u00a0%</b></li>`).join('')}</ul>`; };
const stackKey = `<p class="rkey">${TREND.map(([t], i) => `<span><i class="${OUT[i]}"></i>${t}</span>`).join('')}</p>`;
const spark = (M) => { const m = Math.max(...M.map((x) => x.v), 1); return `<svg class="spark" viewBox="0 0 ${M.length * 4} 34" preserveAspectRatio="none" aria-hidden="true">${M.map((x, i) => { const h = Math.max(0.6, x.v / m * 33); return `<rect x="${i * 4}" y="${(34 - h).toFixed(1)}" width="3" height="${h.toFixed(1)}"/>`; }).join('')}</svg>`; };
const fmtK = (v) => (v >= 1e4 ? `${nf().format(v / 1e3)} mil` : nf().format(v));
const longDay = (d) => new Date(`${d}T12:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
const pdfFile = (id) => `informes/${id || 'mundial'}.pdf`, pdfName = (id) => `${reportName(S.conflicts.find((c) => c.id === id)).replace(':', ' -')} - ${weekName()}.pdf`;
const hasPdf = (id) => !!S.pdf?.includes(id || 'mundial');
const oilWeeks = (from) => { const W = new Map(); for (const [d, v] of IND?.oil ?? []) if (d >= from) { const k = Math.floor(Date.parse(d) / 6048e5); (W.get(k) ?? W.set(k, []).get(k)).push([d, v]); } return [...W.values()].map((l) => ({ d: l[0][0], v: l.reduce((a, x) => a + x[1], 0) / l.length })); };

function reportPanel() {
  wanted.clear();
  const c = S.conflicts.find((x) => x.id === view.id), l = [...S.conflicts].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const pdf = hasPdf(c?.id) ? `<a class="btn main" href="${pdfFile(c?.id)}" download="${pdfName(c?.id)}">Descargar PDF</a>` : '<button type="button" class="btn main" data-print>Guardar en PDF</button>';
  return `<div class="rtools"><select id="report" aria-label="Qué informe">${options([['', 'Situación mundial'], ...l.map((x) => [x.id, x.name])], c?.id ?? '')}</select>${pdf}<button type="button" class="btn" data-share>Compartir</button></div>
    <article class="report">${!S.scenarios?.list || !S.forecast ? '<h2>Preparando los informes</h2><p>Falta terminar el pronóstico. Tarda unos segundos.</p>' : c ? conflictReport(c) : worldReport()}</article>`;
}
function cover({ map, title, brand, line, key, nums }) {
  return `<header class="cover"><div class="cmap">${map}</div><div class="cbody"><p class="cbrand"><b>${brand[0]}</b><span>${brand[1]}</span></p><h2${title.length > 38 ? ' class="long"' : ''}>${title}</h2><p class="cline">${line}</p>${facts(nums)}<p class="cfoot">Informe del ${today()}<span id="mins"></span>. ${key}</p></div></header>`;
}
const coverSize = (k) => (wide() ? [Math.round(sheetW() * 0.56), 500] : [paper ? SHEET : $('aside').clientWidth, Math.round(Math.min(420, (paper ? SHEET : $('aside').clientWidth) * k))]);

function situationText(c) {
  const d = c.deaths, F = S.forecast, out = [], calm = c.type === 'tension', names = (l) => andList(l.map((x) => esc(x.name)));
  if (d) { const pace = d.last12 ? d.last3 * 4 / d.last12 : 1; out.push(`En los 12 meses hasta ${longMonth(F.through)} se registraron <b>${deathsText(d.last12)}</b>${versus(d.last12, d.prev12) ? `, ${versus(d.last12, d.prev12)}` : ''}. Los últimos tres meses sumaron ${nf().format(d.last3)}${d.last12 < 100 ? '' : pace > 1.3 ? ': el ritmo se aceleró' : pace < 0.7 ? ': el ritmo bajó frente al resto del año' : ', un ritmo parecido al del resto del año'}. La cuenta incluye toda la violencia organizada en ${andList(d.parts.map((i) => esc(countryName(i))))}.`); }
  const P = calm ? null : sumPeople(c.theatre), fd = calm ? [] : c.theatre.map(foodOf).filter(Boolean), fn = fd.reduce((a, x) => a + x.n, 0), pr = c.theatre.map(priceOf).filter((x) => x?.food >= 10).sort((a, b) => b.food - a.food);
  const hum = [P?.total >= 1e5 ? `${P.in ? `hay ${people(P.total)} desplazados y refugiados` : `${people(P.total)} personas dejaron su país como refugiadas`}` : '', fn >= 1e5 ? `${people(fn)} personas están en crisis alimentaria${fd.length > 1 ? `, sumando ${names(fd)}` : ''}` : ''].filter(Boolean);
  if (hum.length) out.push(`Situación humanitaria${c.theatre.length > 1 ? ' en los países de la zona' : ''}: ${hum.join(' y ')}${pr.length ? `. Los alimentos subieron ${infl(pr[0].food).replace('+', '')} en un año en ${esc(pr[0].name)}` : ''}.`);
  const st = (c.context.straits ?? []).map(strait).filter((p) => p?.now != null && p.change !== null && p.change <= -0.25).slice(0, 2);
  if (st.length) out.push(`${st.map((p) => `Por ${inText(p.name)} pasan <b>${nf().format(p.now)}</b> barcos por día, ${pct(-p.change)} menos que en ${SEA.base}`).join('. ')}.`);
  const hit = sitesOf(c).filter((x) => clsOf(x) === 'hit'), fr = nearFire(c);
  if (hit.length) out.push(`Hay ${hit.length === 1 ? 'un sitio estratégico con problemas' : `${hit.length} sitios estratégicos con problemas`}: ${andList(hit.slice(0, 4).map((x) => esc(x.name)))}${hit.length > 4 ? ', entre otros' : ''}.`);
  if (fr.length) out.push(`El satélite detectó fuego esta semana cerca de ${andList(fr.slice(0, 3).map((x) => esc(x.name)))}, sin causa confirmada.`);
  return out.map((t) => `<p>${t}</p>`).join('');
}
// Lo nuevo: hechos de los últimos siete días (data/outlook.json, a mano) y qué se movió en los datos frente a los siete anteriores.
const localDay = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const newsOf = (c) => { const now = S.status.now ?? Date.now(), a = localDay(now - 7 * 864e5), b = localDay(now); return (S.scenarios.events ?? []).filter((e) => e.d > a && e.d <= b && (!c || e.id === c.id)).sort((x, y) => y.d.localeCompare(x.d)); };
const moves = (id = S.conflicts.flatMap((c) => c.context.straits ?? [])) => (SEA?.points ?? []).filter((p) => id.includes(p.id) && p.before >= 10 && Math.abs(p.week / p.before - 1) >= 0.2).sort((a, b) => Math.abs(b.week / b.before - 1) - Math.abs(a.week / a.before - 1)).slice(0, 2);
const shipText = (p) => `Por ${inText(p.name)} pasaron ${nf().format(p.week)} barcos por día, ${pct(Math.abs(p.week / p.before - 1))} ${p.week > p.before ? 'más' : 'menos'} que la semana anterior (datos hasta el ${day(SEA.through)}).`;
const eventList = (l, name) => (l.length ? `<ol class="rdate rweek">${l.map((e) => `<li><p><b>${isoDay(e.d)}</b>${name ? reportLink(S.conflicts.find((c) => c.id === e.id), SHORT[e.id]) : ''}</p><span>${esc(e.t)} <small>${ext(e.src, esc(host(e.src)))}</small></span></li>`).join('')}</ol>` : '');
const SHARE = 'De cada 100 hechos que informó la prensa sobre la zona, cuántos fueron violentos', GD = `Mide noticias, no muertes. Fuente: ${ext('https://www.gdeltproject.org/', 'GDELT')}.`;
function weekConflict(c) {
  const m = c.metrics, l = newsOf(c), ok = m?.enough && m.week, x = (v) => (v * 100).toFixed(0), sea = moves(c.context.straits ?? []);
  if (!l.length && !ok && !sea.length) return '';
  const gap = ok && Math.abs(m.share7 - m.before7), to = ok && `de ${x(m.before7)} a ${x(m.share7)} de cada 100 hechos informados`;
  const say = ok && `<p>${{ up: `La violencia <b>ocupó más lugar</b> en las noticias que la semana anterior: pasó ${to}.`, down: `La violencia <b>ocupó menos lugar</b> en las noticias que la semana anterior: pasó ${to}.`, same: gap < 0.02 || x(m.share7) === x(m.before7) ? 'El lugar de la violencia en las noticias casi no cambió frente a la semana anterior.' : `En las noticias, la violencia pasó ${to}. Con esta cantidad de noticias, la diferencia puede ser casual.` }[m.week]}</p>`;
  return part('Qué cambió en la última semana', `${eventList(l)}${say || ''}${sea.map((p) => `<p>${shipText(p)}</p>`).join('')}`, ok && (l.length || m.week !== 'same') ? figure('Hechos violentos de cada 100 informados', '', bars([{ name: 'Últimos 7 días', v: m.share7, text: x(m.share7) }, { name: '7 días anteriores', v: m.before7, text: x(m.before7) }]), GD) : '');
}
function weekWorld(top) {
  const l = newsOf(), by = (k) => S.conflicts.filter((c) => c.metrics?.enough && c.metrics.week === k).sort((a, b) => Math.abs(b.metrics.share7 - b.metrics.before7) - Math.abs(a.metrics.share7 - a.metrics.before7)), up = by('up').slice(0, 6), down = by('down').filter((c) => !l.some((e) => e.id === c.id)).slice(0, 4), names = (L) => andList(L.map((c) => reportLink(c, shortName(c))));
  const O = IND?.oil, [d, v] = O?.at(-1) ?? [], was = d && O.findLast((x) => x[0] <= new Date(Date.parse(d) - 7 * 864e5).toISOString().slice(0, 10))?.[1], r = was ? v / was - 1 : 0;
  const text = [up.length ? `La violencia ocupó más lugar en las noticias de ${names(up)}.` : 'En ningún conflicto la violencia creció con claridad en las noticias.', down.length && `Bajó en ${names(down)}.`, was && `El petróleo ${Math.abs(r) < 0.02 ? 'casi no cambió' : `${r > 0 ? 'subió' : 'bajó'} ${pct(Math.abs(r))}`} en siete días: US$\u00a0${nf().format(v)} el ${isoDay(d)}.`, ...moves().map(shipText)].filter(Boolean);
  return part('Qué cambió en la última semana', `${top}${eventList(l, true)}<div class="rnote">${text.map((t) => `<p>${t}</p>`).join('')}</div>`, up.length ? figure('Dónde creció la violencia en las noticias', `${SHARE}. La rayita es la semana anterior`, bars(up.map((c) => ({ name: reportLink(c, shortName(c)), v: c.metrics.share7, was: c.metrics.before7, text: (c.metrics.share7 * 100).toFixed(0), tip: `${(c.metrics.share7 * 100).toFixed(0)} de cada 100 en los últimos 7 días\n${(c.metrics.before7 * 100).toFixed(0)} de cada 100 en los 7 anteriores` }))), GD) : '', 'split');
}
function outlookParts(c) {
  const O = c.outlook, x = scenOf(c), sp = S.scenarios.spans, CF = `${ext(S.scenarios.src, 'CFR')}, un centro de estudios de Estados Unidos,`;
  const lower = (t) => t.replace(/^./, (w) => w.toLowerCase());
  const chart = x ? figure('¿Subirán o bajarán las muertes?', 'Probabilidad de cada resultado', `<div class="rstack">${[[x.q, 'Próximos 3 meses', 'q', 3], [x.y, 'Próximos 12 meses', 'y', 12]].filter(([o]) => o).map(([o, t, k, n]) => `<div><p><b>${t}</b><span>${spanText(sp[k])}. En los últimos ${n} con datos hubo ${nf().format(o.ref)}</span></p>${chances(o)}</div>`).join('')}</div>`, 'Un 25\u00a0% quiere decir que pasó en 25 de cada 100 situaciones parecidas desde 1990. Que bajen no significa paz: después de un pico suele venir una baja, aunque la guerra siga.') : '';
  const cfr = O.cfr ? `<p>${O.cfr[0] ? `Los especialistas que consultó ${CF} temen ${esc(O.cfr[2])}. Le dan una probabilidad <b>${CHANCE[O.cfr[0]]}</b> para 2027.` : `Entre las preocupaciones adicionales para 2027, los especialistas que consultó ${CF} señalaron el riesgo de ${esc(O.cfr[2])}.`}</p>` : '';
  const extra = x ? `${rare(c) ? '<p><b>Hay pocos antecedentes parecidos.</b> Estos porcentajes valen menos que los de otros informes.</p>' : ''}${c.deaths?.mid >= 5 && !O.alert ? `<p>Otro cálculo, que estima la cantidad, espera ${expected(c.deaths)} muertes ${spanText(sp.q)}.</p>` : ''}` : '<p>Sin probabilidades: no hay combates con muertes suficientes para compararlo con otros casos.</p>';
  const text = `${x && O.alert ? alertBox(esc(O.alert)) : ''}${x ? `<p class="big">${O.alert ? `Sin contar esos hechos: ${lower(outlookText(x))}` : outlookText(x)}</p>` : ''}${cfr}${extra}`;
  const ICON = { worse: 'M8 13V3M3.5 7.5 8 3l4.5 4.5', same: 'M3 8h10M8.5 3.5 13 8l-4.5 4.5', better: 'M8 3v10M3.5 8.5 8 13l4.5-4.5' };
  const cards = `<div class="rcards">${SCEN.map(([k, t], i) => `<section class="${OUT[i]}"><h4><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="${ICON[k]}" fill="none" stroke="currentColor" stroke-width="2"/></svg>${t}</h4><p>${esc(O[k])}</p></section>`).join('')}</div>`;
  return part('Cómo puede seguir', text, chart) + part('Tres caminos posibles', cards, '', 'flow');
}
function method() {
  const T = S.scenarios.test;
  return `<p>Las probabilidades salen de contar cómo siguieron las 300 situaciones más parecidas desde 1990, según la cantidad de muertes y su tendencia. «Suben» es que haya más de una vez y media las muertes de ahora; «bajan», que haya menos de dos tercios. El cálculo no conoce las noticias ni las negociaciones, que pueden cambiar todo en un día.</p>
    <p>Probado entre ${T.from} y ${T.to}, lo que daba como más probable ocurrió el ${pct(T.spans.q.hit)} de las veces a 3 meses y el ${pct(T.spans.y.hit)} a 12. Elegir siempre el resultado más común habría acertado el ${pct(T.spans.q.usual)} y el ${pct(T.spans.y.usual)}.</p>`;
}
function conflictReport(c) {
  const x = c.context, d = c.deaths, F = S.forecast, O = c.outlook, vo = c.theatre.flatMap(votesOf).filter((v) => v.t.length === 10).sort((a, b) => a.t.localeCompare(b.t))[0], P = c.type === 'tension' ? null : sumPeople(c.theatre);
  const sea = (x.straits ?? []).map(strait).filter((p) => p?.now != null && p.change !== null), cap = (t) => t.replace(/^./, (w) => w.toUpperCase());
  const nums = [
    d && [nf().format(d.last12), 'muertes en 12 meses', versus(d.last12, d.prev12)],
    d && [nf().format(d.last3), 'muertes en los últimos 3 meses con datos', `hasta ${longMonth(F.through)}`],
    P?.total >= 1e5 && [big(P.total), `personas dejaron su casa`, P.in ? 'dentro y fuera del país' : 'refugiadas en otros países'],
    sea[0] && [nf().format(sea[0].now), `barcos por día en ${inText(sea[0].name)}`, sea[0].change <= -0.01 ? `${pct(-sea[0].change)} menos que en ${SEA.base}` : sea[0].change >= 0.01 ? `${pct(sea[0].change)} más que en ${SEA.base}` : `igual que en ${SEA.base}`],
    O.cfr?.[0] && [cap(O.cfr[0]), 'probabilidad de que se agrave en 2027', 'según especialistas consultados por CFR'],
    O.cfr?.[1] && [cap(O.cfr[1]), 'impacto para Estados Unidos si pasa', 'según la misma encuesta'],
    c.news48 && [nf().format(c.news48), `${c.news48 === 1 ? 'titular' : 'titulares'} en 48 horas`, ''],
    ...c.theatre.map(milOf).filter((m) => m?.usd).slice(0, 2).map((m) => [nf().format(Number((m.usd / 1e6).toPrecision(2))), 'millones de dólares', `gasto militar de ${esc(m.name)} en ${m.year}`]),
  ].filter(Boolean).slice(0, 4);
  const M = d && deathsOf(c), news = need(`api/news?conflict=${c.id}&limit=200`), peak = M?.monthly.reduce((a, p) => (p.v > a.v ? p : a));
  const day0 = (ts) => new Date(ts).toLocaleDateString('es', { day: 'numeric', month: 'long' });
  const fit = wide() ? Math.max(2, Math.min(5, Math.round((c.summary.length * 9.2 / figW() * 28.5 + (c.hot ? 80 : 0) - 36) / 82))) : 4;
  const heads = figure('Últimos titulares', '', news ? (news.length ? `<ul class="rnews">${news.slice(0, fit).map((n) => `<li><a href="${href(n.url)}" target="_blank" rel="noopener noreferrer" lang="${esc(n.lang)}">${esc(n.title)}</a><small>${esc(n.source)}, ${day0(n.ts)}</small></li>`).join('')}</ul>` : '<p>No hubo titulares en los últimos diez días.</p>') : '<p>Cargando…</p>');
  const months = M && (() => figure('Muertes por mes', `Últimos tres años${peak.v >= 30 ? `. El pico fue en ${longMonth(peak.m)}: ${nf().format(peak.v)}` : ''}`, deathMonths(M)));
  const years = M && (() => figure('Muertes por año desde 1989', M.partial ? `${M.partial.slice(0, 4)} llega hasta ${month(M.partial, { month: 'long' })}` : '', `<div class="chart">${plot(M.years.map((p) => ({ v: p.v, tip: `${p.y}: ${deathsText(p.v)}` })), { label: 'Muertes por año desde 1989', fmt: fmtK, H: 120, ticks: [0, 10, 20, M.years.length - 1].map((i) => [i, M.years[i].y]) })}</div>`, `Fuente: ${ext('https://ucdp.uu.se/', 'UCDP')}. Toda la violencia organizada en ${andList(d.parts.map((i) => esc(countryName(i))))}.`));
  const pair = c.measure.dyads?.map((x) => x.join('-')).join(), T = pair && need(`api/tone?pairs=${pair}`), tone = T?.some((p) => p.v !== null) && (() => figure('Trato entre las partes en las noticias', 'Por mes desde 2015. Arriba de 0, más cooperativo; abajo, más hostil', `<div class="chart">${toneChart(T)}</div>`, `Fuente: ${ext('https://www.gdeltproject.org/', 'GDELT')}.`));
  const ships = sea[0]?.monthly?.length && (() => figure(`Barcos por día: ${esc(sea[0].name)}`, `Promedio de cada mes desde ${sea[0].monthly[0].m.slice(0, 4)}`, `<div class="chart">${plot(sea[0].monthly.map((p) => ({ v: p.v, tip: `${month(p.m)}: ${p.v === null ? 'sin datos' : `${nf().format(p.v)} barcos por día`}` })), { kind: 'line', label: `Barcos por día en ${sea[0].name}`, end: true, fmt: (v) => nf().format(v), H: 120, ticks: yearTicks(sea[0].monthly.map((p) => p.m)) })}</div>`, `Fuente: ${ext('https://portwatch.imf.org/', 'PortWatch')}.`));
  const moved = P?.total >= 1e5 ? c.theatre.map(personOf).filter((p) => p?.total >= 1e5).sort((a, b) => b.total - a.total) : [];
  const homes = moved.length > 0 && (() => (moved.length === 1 ? figure(`Personas que dejaron su casa: ${esc(moved[0].name)}`, `Dentro y fuera del país, desde ${moved[0].series[0].y}`, `<div class="chart">${plot(moved[0].series.map((s) => ({ v: s.v, tip: `${s.y}: ${big(s.v)}` })), { kind: 'line', label: 'Desplazados y refugiados', end: true, fmt: (v) => (v ? big(v).replace(/\u00a0mill.*/, '\u00a0M') : '0'), H: 120, ticks: [0, Math.floor(moved[0].series.length / 2), moved[0].series.length - 1].map((i) => [i, moved[0].series[i].y]) })}</div>`, `Fuentes: ${ext('https://www.unhcr.org/refugee-statistics/', 'ACNUR')} e ${ext('https://www.internal-displacement.org/', 'IDMC')}.`) : figure('Personas que dejaron su casa', 'Por país de origen', bars(moved.slice(0, 6).map((p) => ({ name: esc(p.name), v: p.total, text: big(p.total) }))), `Fuentes: ${ext('https://www.unhcr.org/refugee-statistics/', 'ACNUR')} e ${ext('https://www.internal-displacement.org/', 'IDMC')}.`)));
  const signs = [...O.signs.map(esc), vo && `Elecciones en ${esc(vo.name)}: ${longDay(vo.t)} (${ballot(vo.what)})`].filter(Boolean);
  const src = c.src.map((u, i) => ext(u, `${esc(host(u))}${c.src.some((v, k) => k !== i && host(v) === host(u)) ? ` (${i + 1})` : ''}`)).join(', ');
  return cover({ map: zoneMap(c, ...coverSize(0.72)), title: esc(c.name), brand: ['Informe de situación', weekName().replace('s', 'S')], line: `${kindOf(c).label}, desde ${esc(c.since)}`, key: 'En rojo, la zona del conflicto; los puntos son hechos violentos informados en 48 horas.', nums })
    + part('Qué está pasando', `${c.hot ? alertBox(`<b>La situación cambia rápido.</b> Hubo ${c.hot} titulares de violencia en 24 horas. Este resumen se revisó el ${day((c.asOf ?? S.asOf).replaceAll('-', ''))} y puede haber quedado atrás.`) : ''}<p class="big">${esc(c.summary)}</p>`, heads)
    + weekConflict(c)
    + part('Cómo está hoy', situationText(c) || '<p>No hay combates con muertes registradas. La tensión se sigue por las noticias y por los movimientos militares.</p>', gallery([months, years, ships, homes, tone]))
    + outlookParts(c)
    + `<div class="duo">${part('Qué señales mirar', `<ul class="rsign">${signs.map((t) => `<li>${t}</li>`).join('')}</ul>`)
    + part('Cómo se llegó hasta acá', `<p>${esc(x.context)}</p>${x.top ? `<p>${esc(x.top.why)}</p>` : ''}`)}</div>`
    + part('Quiénes participan', forces(c, ''), '', 'flow')
    + part('Qué recursos están en juego', `<ul class="rres">${x.resources.map((r) => `<li><b>${esc(r.n.replace(/\.$/, ''))}</b><span>${esc(r.note)}</span></li>`).join('')}</ul>`, '', 'flow')
    + part('Fuentes y método', `<p>Hechos: ${src}. Muertes: ${ext('https://ucdp.uu.se/', 'UCDP')}. El resumen se revisó el ${day((c.asOf ?? S.asOf).replaceAll('-', ''))} y los tres caminos, que son un análisis propio, el ${day(S.scenarios.asOf.replaceAll('-', ''))}. Las cifras y los titulares se actualizan solos.</p>${scenOf(c) ? method() : ''}<p>No uses este informe para decidir un viaje ni por tu seguridad. <a href="${HOME}#informes/${c.id}">Ver la versión actualizada en la web</a></p>`, '', 'fine');
}
function worldReport() {
  const F = S.forecast, D = S.conflicts.filter((c) => c.deaths), sum = (k) => F.countries.reduce((a, x) => a + x[k], 0), now = sum('last12'), was = sum('prev12'), ratio = now / was - 1, sp = S.scenarios.spans;
  const moved = D.filter((c) => Math.max(c.deaths.last12, c.deaths.prev12) >= 1000 && c.deaths.prev12 >= 100).map((c) => ({ c, r: c.deaths.last12 / c.deaths.prev12 })), up = moved.filter((m) => m.r >= 1.5).sort((a, b) => b.r - a.r).slice(0, 4), down = moved.filter((m) => m.r <= 0.67).sort((a, b) => a.r - b.r).slice(0, 4);
  const big8 = [...D].sort((a, b) => b.deaths.last12 - a.deaths.last12).slice(0, 8), big3 = big8.slice(0, 3), calm = F.countries.filter((x) => x.last3 < 25 && !filesOf(x.iso).some((c) => c.deaths)).sort((a, b) => b.p25 - a.p25).slice(0, 4);
  const times = (m) => `${reportLink(m.c, shortName(m.c))} (${m.r >= 1.5 ? `por ${nf(m.r < 10 ? 1 : 0).format(m.r)}` : `${pct(1 - m.r)} menos`})`;
  const top = S.conflicts.filter((c) => c.context.top).sort((a, b) => a.context.top.n - b.context.top.n), hot = S.conflicts.filter((c) => c.hot).sort((a, b) => b.hot - a.hot), kinds = (t) => S.conflicts.filter((c) => (KINDS[c.type] ?? KINDS.tension) === KINDS[t]).length;
  const O = IND?.oil, [ld, lv] = O?.at(-1) ?? [], yr = O?.findLast((x) => x[0] < `${+ld.slice(0, 4) - 1}${ld.slice(4)}`), sea = (SEA?.points ?? []).filter((p) => p.change !== null && p.base >= 3).sort((a, b) => a.change - b.change).slice(0, 5);
  const P = IND?.people?.list, all = P?.reduce((a, x) => a + x.total, 0), H = (IND?.food ?? []).filter((x) => !x.over).sort((a, b) => b.n - a.n).slice(0, 3), soon = (IND?.vote ?? []).filter((v) => v.t.length === 10 && Date.parse(v.t) >= Date.now() - 864e5 && Date.parse(v.t) < Date.now() + 120 * 864e5 && filesOf(v.iso).length).slice(0, 8);
  const usd = (v) => `US$\u00a0${nf().format(v)}`, diff = lv && yr ? lv / yr[1] - 1 : 0, W = need('api/deaths?isos=WLD'), Y = W?.years.filter((p) => p.y >= 2000);
  const rated = D.filter((c) => scenOf(c)?.y && !c.outlook.alert).map((c) => ({ c, p: five(scenOf(c).y.p) })).sort((a, b) => b.p[0] - a.p[0] || a.p[2] - b.p[2]), worst = rated.filter((r) => !rare(r.c)).slice(0, 3), skipped = D.filter((c) => c.outlook.alert);
  const next = (S.scenarios.events ?? []).filter((e) => e.d > localDay(S.status.now ?? Date.now())).sort((a, b) => a.d.localeCompare(b.d));
  const LV = ['baja', 'moderada', 'alta'], IM = ['alto', 'moderado', 'bajo'];
  const weeks = oilWeeks(`${new Date().getFullYear() - 2}-01-01`);
  const nums = [[about(now), 'muertes en 12 meses', `${Math.abs(ratio) < 0.03 ? 'casi las mismas que' : `${pct(Math.abs(ratio))} ${ratio > 0 ? 'más' : 'menos'} que`} en los 12 anteriores`], [kinds('guerra'), 'guerras en seguimiento', `y ${kinds('insurgencia')} insurgencias y ${kinds('tension')} crisis o tensiones`], all && [big(all), 'personas dejaron su casa', 'dentro o fuera de su país'], lv && [usd(lv), 'cuesta el barril de Brent', `${pct(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que hace un año`]].filter(Boolean);
  const card = (c) => { const x = scenOf(c), M = c.deaths && deathsOf(c); return `<section class="rbrief"><div class="bmap">${zoneMap(c, wide() ? Math.round((sheetW() - 18) / 2) : sheetW(), wide() ? 170 : paper ? (c.summary.length > 260 ? 72 : 112) : 128, true)}</div><header><i>${c.context.top.n}</i><h4>${reportLink(c)}</h4></header>
      ${c.deaths ? `<div class="rspark">${M ? spark(M.monthly) : ''}<p><b>${nf().format(c.deaths.last12)}</b> muertes en 12 meses<small>Por mes, últimos tres años</small></p></div>` : c.outlook.cfr?.[0] ? `<div class="rspark"><p><b>${c.outlook.cfr[0].replace(/^./, (w) => w.toUpperCase())}</b> probabilidad de que se agrave en 2027<small>Según especialistas consultados por CFR</small></p></div>` : ''}
      <p>${esc(c.summary)}</p>${x?.y ? (c.outlook.alert ? '<p class="foot">Sin probabilidades: los datos de muertes no incluyen los últimos hechos.</p>' : `<div class="rodds"><p><b>¿Subirán o bajarán las muertes?</b><small>Probabilidad para los próximos 12 meses${rare(c) ? ', con pocos casos parecidos' : ''}</small></p>${chances(x.y)}</div>`) : ''}
      <dl><dt>Si empeora</dt><dd>${esc(c.outlook.worse)}</dd><dt>Si mejora</dt><dd>${esc(c.outlook.better)}</dd></dl></section>`; };
  return cover({ map: planetMap(...coverSize(wide() ? 1 : 0.62)), title: 'Informe de situación mundial', brand: [weekName().replace('s', 'S'), weekSpan()], line: 'Cómo están las guerras y cómo pueden seguir', key: `Más rojo, más muertes en 12 meses. Los números son los 10 conflictos para seguir; ${mark(KINDS.insurgencia, 10)} insurgencias y ${mark(KINDS.tension, 10)} tensiones.`, nums })
    + weekWorld(`${hot.length ? alertBox(`<b>Cambia rápido:</b> ${andList(hot.map((c, i) => `${reportLink(c)} (${c.hot}${i ? '' : ' titulares de violencia en 24 horas'})`))}.`) : ''}`)
    + part('El panorama', `<p class="big">${andList(big3.map((c) => reportLink(c, shortName(c))))} concentran el ${pct(big3.reduce((a, c) => a + c.deaths.last12, 0) / now)} de las muertes por violencia organizada de los últimos 12 meses con datos.</p>
      ${up.length ? `<p>Frente al año previo, las muertes se multiplicaron en ${andList(up.map(times))}.</p>` : ''}${down.length ? `<p>Bajaron en ${andList(down.map(times))}, aunque eso no siempre es paz.</p>` : ''}
      ${worst.length ? `<p>En los próximos 12 meses, las muertes tienen más probabilidad de subir en ${andList(worst.map((r) => `${reportLink(r.c, shortName(r.c))} (${r.p[0]}\u00a0%)`))}.</p>` : ''}`,
    Y ? figure('Muertes por violencia organizada en el mundo', `Por año desde 2000${W.partial ? `. ${W.partial.slice(0, 4)} llega hasta ${month(W.partial, { month: 'long' })}` : ''}`, `<div class="chart">${plot(Y.map((p) => ({ v: p.v, tip: `${p.y}: ${deathsText(p.v)}` })), { label: 'Muertes por año en el mundo', fmt: fmtK, H: 170, ticks: [2000, 2005, 2010, 2015, 2020, 2025].map((y) => [y - 2000, y]) })}</div>`, `Fuente: ${ext('https://ucdp.uu.se/', 'UCDP')}.`) : '')
    + part('Dónde muere más gente', `<p>Cada barra muestra las muertes de los 12 meses hasta ${longMonth(F.through)}. La rayita marca los 12 meses anteriores: si la barra la pasa, la violencia creció.</p>${calm.length ? `<p>Entre los países hoy con poca violencia, los que tienen más probabilidad de un brote, con 25 muertes o más en tres meses, son ${andList(calm.map((x) => `${esc(x.name)} (${pct(x.p25)})`))}.</p>` : ''}`,
      figure('Muertes en 12 meses por conflicto', 'La rayita es el año previo', bars(big8.map((c) => ({ name: reportLink(c, shortName(c)), v: c.deaths.last12, was: c.deaths.prev12, text: nf().format(c.deaths.last12), tip: `${nf().format(c.deaths.last12)} en 12 meses\n${nf().format(c.deaths.prev12)} en los 12 anteriores` }))), `Fuente: ${ext('https://ucdp.uu.se/', 'UCDP')}. Cuenta toda la violencia organizada en los países de cada conflicto.`), 'split')
    + part('Los 10 conflictos para seguir', `<p class="rlead">Una ficha para cada uno: qué pasa, qué probabilidad hay de que las muertes suban o bajen en los próximos 12 meses y hacia dónde puede ir. Un 25\u00a0% quiere decir que pasó en 25 de cada 100 situaciones parecidas. El nombre lleva al informe completo.</p><div class="rbriefs">${top.map(card).join('')}</div>`, '', 'flow cards')
    + part('Cómo puede seguir cada guerra', `<p class="rlead">Probabilidad de que las muertes suban o bajen en los próximos 12 meses. ${rated.length ? `En ${esc(shortName(rated[0].c))}, por ejemplo, hay ${rated[0].p[0]}\u00a0% de que suban.` : ''}</p>${stackKey}<ul class="rodd">${rated.map(({ c, p }) => `<li data-tip="${esc(oddsTip(p))}"><span>${reportLink(c, shortName(c))}${rare(c) ? ' *' : ''}</span>${stack(p)}</li>`).join('')}</ul><p class="foot">${rated.some((r) => rare(r.c)) ? '* Pocos antecedentes parecidos: vale menos. ' : ''}${skipped.length ? `No está ${andList(skipped.map((c) => esc(shortName(c))))}: sus datos no incluyen los últimos hechos.` : ''}</p>`, '', 'flow')
    + part('Qué temen los especialistas', `<p class="rlead">Qué tan probable es que cada crisis se agrave en 2027 y cuánto afectaría a Estados Unidos, según la ${ext(S.scenarios.src, 'encuesta de CFR')}, un centro de estudios de ese país, a unos 650 especialistas.</p>
      <table class="rmx"><thead><tr><th>Impacto</th>${LV.map((l) => `<th>Probabilidad ${l}</th>`).join('')}</tr></thead><tbody>${IM.map((m, i) => `<tr><th>${m.replace(/^./, (w) => w.toUpperCase())}</th>${LV.map((l, j) => `<td class="h${j - i + 2}">${S.conflicts.filter((c) => c.outlook.cfr?.[0] === l && c.outlook.cfr[1] === m).map((c) => reportLink(c, shortName(c))).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table>`, '', 'flow')
    + (O?.length ? part('Energía y comercio', `<p>El barril de Brent cuesta <b>${usd(lv)}</b>, ${pct(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que hace un año. Último dato: ${isoDay(ld)}.</p>${sea.length ? `<p>Los pasos marítimos con mayor caída son ${andList(sea.slice(0, 3).map((p) => `${inText(p.name)} (${pct(-p.change)} menos)`))}, frente a ${SEA.base}.</p>` : ''}`,
      figure('Precio del petróleo Brent', `Dólares por barril, promedio semanal desde ${weeks[0].d.slice(0, 4)}`, `<div class="chart">${plot(weeks.map((p) => ({ v: p.v, tip: `Semana del ${isoDay(p.d)} ${p.d.slice(0, 4)}: ${usd(p.v)}` })), { kind: 'line', label: 'Precio del Brent por semana', end: true, fmt: (v) => nf().format(v), H: wide() ? 250 : 130, ticks: weeks.flatMap((p, i) => (!i || p.d.slice(0, 4) !== weeks[i - 1].d.slice(0, 4) ? [[i, p.d.slice(0, 4)]] : [])) })}</div>`)
      + (sea.length ? figure('Barcos por día en los pasos más afectados', `La rayita es el promedio de ${SEA.base}`, bars(sea.map((p) => ({ name: esc(p.name), v: p.now, was: p.base, text: nf().format(p.now), tip: `${nf().format(p.now)} ahora\n${nf().format(p.base)} en ${SEA.base}` }))), `Fuente: ${ext('https://portwatch.imf.org/', 'PortWatch')}.`) : '')) : '')
    + (P ? part('La gente', `<p>Unos ${people(all)} personas tuvieron que dejar su casa por guerras, persecución o crisis.</p>${H.length ? `<p>La crisis alimentaria golpea más en ${andList(H.map((x) => `${esc(x.name)} (${big(x.n)}${x.n >= 1e6 ? ' de' : ''} personas)`))}.</p>` : ''}`,
      figure('Personas que dejaron su casa', 'Por país de origen, dentro y fuera de sus fronteras', bars(P.slice(0, 8).map((x) => ({ name: esc(x.name), v: x.total, text: big(x.total) }))), `Fuentes: ${ext('https://www.unhcr.org/refugee-statistics/', 'ACNUR')} e ${ext('https://www.internal-displacement.org/', 'IDMC')}.`), 'split') : '')
    + (soon.length || next.length ? part('Fechas para seguir', `<ol class="rdate">${next.map((e) => `<li><b>${voteDay(e.d)}</b><span>${esc(e.t)}</span><small>${reportLink(S.conflicts.find((c) => c.id === e.id), `Informe: ${SHORT[e.id]}`)}</small></li>`).join('')}${soon.map((v) => `<li><b>${voteDay(v.t)}</b><span>Elecciones en ${esc(v.name)} (${ballot(v.what)})</span><small>${reportLink(filesOf(v.iso)[0], `Informe: ${shortName(filesOf(v.iso)[0])}`)}</small></li>`).join('')}</ol>`, '', 'flow') : '')
    + part('Fuentes y método', `${method()}<p>Muertes: ${ext('https://ucdp.uu.se/', 'UCDP')}, hasta ${longMonth(F.through)}. «Si empeora» y «Si mejora» son un análisis propio, revisado el ${day(S.scenarios.asOf.replaceAll('-', ''))}. Las cifras se actualizan solas.</p><p><a href="${HOME}#informes">Ver la versión actualizada en la web</a></p>`, '', 'fine');
}
// Después de dibujar: pide lo que falte y vuelve a dibujar una sola vez, con todo.
let pending = null;
function fillReport() {
  const el = $('.report'), c = S.conflicts.find((x) => x.id === view.id); if (!el || !$('#mins')) return;
  const name = `${reportName(c)}, ${weekName()}`; document.title = name;
  // Pie de las hojas impresas.
  const foot = $('#pagefoot') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'pagefoot' }));
  foot.textContent = `@page brief { @bottom-left { content: ${JSON.stringify(name)}; } }`;
  // Unas 200 palabras por minuto.
  $('#mins').textContent = `, ${Math.max(1, Math.round(el.innerText.split(/\s+/).length / 200))} minutos de lectura`.replace(' 1 minutos', ' 1 minuto');
  if (!wanted.size) { pending = null; return; }
  const at = S.status.newsAt;
  pending = Promise.all([...wanted].map((u) => get(u).catch(() => null).then((data) => kept.set(u, { at, data: data ?? kept.get(u)?.data ?? null })))).then(() => { if (view.tab === 'informes') render(true); });
}
async function reportReady(id) {
  if (view.tab !== 'informes' || (view.id ?? '') !== id) { const turn = new Promise((ok) => addEventListener('hashchange', () => ok(), { once: true })); location.hash = id ? `informes/${id}` : 'informes'; await turn; }
  while (pending) await pending;
  await Promise.all([document.fonts.ready, ...[...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); })]);
  return !!world && !!$('.cover') && document.title;
}
if (PAPER) window.fwarReport = reportReady;
function printReport() { print(); }
async function shareReport(btn) {
  const c = S.conflicts.find((x) => x.id === view.id), url = `${HOME}#informes${c ? `/${c.id}` : ''}`, title = `${reportName(c)}, ${weekName()}`, say = (t) => { const was = btn.textContent; btn.textContent = t; setTimeout(() => { btn.textContent = was; }, 2200); };
  try {
    if (navigator.canShare && hasPdf(c?.id)) {
      const file = new File([await (await fetch(pdfFile(c?.id))).blob()], pdfName(c?.id), { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) return await navigator.share({ files: [file], title });
    }
    if (navigator.share) return await navigator.share({ title, url });
  } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); say('Enlace copiado'); } catch { say('No se pudo compartir'); }
}
// Imprimir desde el navegador da el mismo documento que el PDF: oscuro y del tamaño de un celular.
let themed = null;
addEventListener('beforeprint', () => { if (view.tab !== 'informes' || PAPER) return; const r = document.documentElement; themed = r.dataset.theme; r.dataset.theme = 'dark'; paper = true; render(true); });
addEventListener('afterprint', () => { if (!themed) return; document.documentElement.dataset.theme = themed; themed = null; paper = false; render(true); });

function render(keep = false) {
  const p = $('#panel'), top = p.scrollTop;
  // Antes de dibujar: los gráficos del informe toman el ancho ya sin el mapa.
  if (S?.ready && view.tab !== 'informes' && document.title !== TITLE) document.title = TITLE;
  document.querySelectorAll('#tabs button').forEach((b) => { const on = b.dataset.tab === view.tab; b.setAttribute('aria-selected', on); b.tabIndex = on || (view.tab === 'bitacora' && b.dataset.tab === 'conflictos') ? 0 : -1; });
  // La bitácora se abre desde el encabezado: no es una de las secciones.
  const log = view.tab === 'bitacora'; $('#log').toggleAttribute('aria-current', log); p.setAttribute('aria-labelledby', log ? 'log' : `tab-${view.tab}`);
  if (!S?.ready) {
    const y = S?.status?.sync;
    p.innerHTML = `<h2>Preparando la historia</h2><p class="lead">La primera vez se descargan 180 días de eventos mundiales. Tarda unos minutos y después queda guardado.</p>${y?.total ? `<p class="lead">${nf().format(y.done)} de ${nf().format(y.total)} archivos</p>` : ''}`;
    return;
  }
  const c = view.tab === 'conflictos' && S.conflicts.find((x) => x.id === view.id);
  p.innerHTML = c ? conflictDetail(c) : { conflictos: { actores: actorList, todos: conflictList, recursos: resourceList, indicadores: indicatorPanel }[view.id] ?? keyList, predictor, alianzas: alliances, mar: seaPanel, informes: reportPanel, noticias: newsPanel, bitacora: logPanel }[view.tab]();
  if (c) fillConflict(c); if (view.tab === 'conflictos' && view.id === 'indicadores' && view.sub === 'internet') fill('#netc', `api/net?isos=${ui.netc}`, netChart); if (view.tab === 'noticias') fillNews(); if (view.tab === 'informes') fillReport(); if (view.tab === 'mar' && !LINES[view.id] && SEA?.through) fillSea();
  if (view.tab === 'alianzas' && ui.amode === 'vinculos' && ui.pair && S.alliances.pairs.some((p) => `${p.a}|${p.b}` === ui.pair)) fill('#ptone', `api/tone?pairs=${ui.pair.replace('|', '-')}`, toneChart);
  if (view.tab === 'predictor' && ui.span === 'meses' && ui.country) fill('#cdeaths', `api/deaths?isos=${ui.country}`, deathCharts);
  document.body.classList.toggle('doc', view.tab === 'informes');
  document.body.classList.toggle('nomap', !['conflictos', 'alianzas', 'mar'].includes(view.tab));
  p.scrollTop = keep ? top : 0;
  paint();
}
function status() {
  const s = S?.status; if (!s) return;
  $('#status').innerHTML = s.sync.running && s.sync.total > 20 ? `Descargando eventos: ${nf().format(s.sync.done)} de ${nf().format(s.sync.total)}` : s.newsAt ? `Noticias <span class="wide">actualizadas </span>${ago(s.newsAt)}` : 'Buscando noticias…';
}

/* ---------- Navegación ---------- */
// Mapa: grande, achicado u oculto. En el celular, achicado es lo habitual.
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* navegación privada */ } } };
// Tema: el botón guarda la elección. Si coincide con la del sistema, se vuelve a seguir al sistema.
const system = matchMedia('(prefers-color-scheme: dark)'), ICON = {
  light: '<circle cx="8" cy="8" r="3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.1 3.1l1.4 1.4M11.5 11.5l1.4 1.4M12.9 3.1l-1.4 1.4M4.5 11.5l-1.4 1.4"/>', dark: '<path d="M13.5 9.8A6 6 0 0 1 6.2 2.5a6 6 0 1 0 7.3 7.3z"/>' };
function themeButton() {
  const to = dark ? 'light' : 'dark', text = `Tema ${dark ? 'claro' : 'oscuro'}`;
  $('#theme').innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[to]}</svg><span class="wide">${text}</span>`;
  $('#theme').setAttribute('aria-label', text); $('#theme').title = text;
}
// El mapa base de cada tema es otro: se arma de nuevo con la misma vista. Los cambios van de a uno.
let mapDark = dark, building = Promise.resolve();
const mapFailed = (e) => { console.error(e); $('#status').textContent = 'El mapa no pudo cargarse. El resto del monitor funciona.'; };
const rebuildMap = async () => {
  if (mapDark === dark) return;
  mapDark = dark; const camera = map && mapReady && !map.isMoving() && { center: map.getCenter(), zoom: map.getZoom() };
  mapReady = false; map?.remove(); map = null; pins.clear(); await initMap(camera || undefined);
};
function applyTheme(choice) {
  const was = dark; dark = fwarTheme(choice) === 'dark'; themeButton();
  if (was !== dark) building = building.then(rebuildMap).catch(mapFailed);
}
const size = { hidden: store.get('fwar-mapa') === 'oculto', big: !small.matches && store.get('fwar-mapa') !== 'chico' };
function applySize() {
  document.body.classList.toggle('hidemap', size.hidden); document.body.classList.toggle('bigmap', size.big && !size.hidden);
  $('#hide').textContent = size.hidden ? 'Mostrar mapa' : 'Ocultar mapa'; $('#expand').innerHTML = `${size.big ? 'Achicar' : 'Agrandar'}<span class="wide"> mapa</span>`;
}
function resizeMap(change) {
  Object.assign(size, change); applySize(); closePopups();
  if (!small.matches) store.set('fwar-mapa', size.hidden ? 'oculto' : size.big ? 'grande' : 'chico'); else if ('hidden' in change) store.set('fwar-mapa', size.hidden ? 'oculto' : '');
  render(true); reframe();
}
// Después de un cambio de tamaño, el mapa vuelve a encuadrar lo que se estaba mirando.
function reframe() {
  if (!mapReady || size.hidden) return;
  map.resize();
  if (view.tab === 'mar' && lineOpen()) return fitRail();
  const at = ui.site ? site(ui.site)?.at : view.tab === 'mar' ? strait(ui.strait)?.at : view.id === 'actores' ? S.groups.list.find((g) => String(g.id) === view.sub)?.at : null;
  if (isConflict(view.id) && !ui.site) focusConflict(view.id); else if (at) map.easeTo({ center: at, zoom: Math.max(2.6, map.getZoom()) }); else worldView();
}
const go = (...path) => { location.hash = path.filter((x) => x !== undefined && x !== null && x !== '').join('/'); };
const TABS = ['conflictos', 'predictor', 'alianzas', 'mar', 'informes', 'noticias', 'bitacora'];
const parse = () => { const [tab, id, sub] = location.hash.slice(1).split('/'); return { tab: TABS.includes(tab) ? tab : 'conflictos', id: id || null, sub: sub || null }; };
function setGround(k) { ui.ground = k; try { localStorage.setItem('fondo', k); } catch { /* sin permiso para guardar */ } paint(); }
const closePopups = () => document.querySelectorAll('.maplibregl-popup-close-button').forEach((b) => b.click());
const isConflict = (id) => S?.conflicts?.some((c) => c.id === id);
function route() {
  closePopups();
  const had = view; view = parse();
  if (view.tab === 'conflictos' && !isConflict(view.id)) ui.list = SUBS.includes(view.id) ? view.id : '';
  // Abrir o cerrar un grupo de la lista no mueve la lectura.
  const same = had.tab === view.tab && had.id === view.id && ['actores', 'recursos'].includes(view.id);
  if (!same) ui.site = ui.base = ui.haz = ui.fire = null;
  render(same);
  if (view.tab === 'informes') return; // el informe trae su propio mapa
  if (had.tab === 'informes' && mapReady) map.resize();
  if (view.id === 'actores' && view.sub) {
    const g = S?.groups?.list.find((x) => String(x.id) === view.sub);
    $(`[data-group="${CSS.escape(view.sub)}"][aria-expanded]`)?.scrollIntoView({ block: same ? 'nearest' : 'start' });
    if (g?.at && mapReady) map.easeTo({ center: g.at, zoom: Math.max(map.getZoom(), 2.6) });
  } else if (view.id === 'recursos' && (same || view.sub)) { $('[data-res][aria-expanded=true]')?.scrollIntoView({ block: same ? 'nearest' : 'start' }); worldView(); }
  else if (view.id === 'indicadores') worldView();
  else if (view.tab === 'mar' && lineOpen()) fitRail();
  else if (view.tab === 'predictor' && ui.span === 'recursos' && ui.supply) $('[data-supply] [aria-expanded=true]')?.scrollIntoView({ block: 'center' });
  else if (isConflict(view.id)) focusConflict(view.id); else if (had.id || had.tab !== view.tab) worldView();
}
addEventListener('hashchange', route);
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-go],[data-tab],[data-pair],[data-bloc],[data-span],[data-country],[data-list],[data-group],[data-amode],[data-strait],[data-strait-go],[data-more],[data-res],[data-site],[data-base],[data-haz],[data-fire],[data-sat],[data-basefit],[data-route],[data-rail],[data-rail-go],[data-supply],[data-supply-go],[data-ind],[data-people],[data-log],[data-print],[data-share]'); if (!t) return;
  if (t.hasAttribute('data-print')) return printReport();
  if (t.hasAttribute('data-share')) return shareReport(t);
  if (t.dataset.go) go(...t.dataset.go.split('/'));
  else if (t.dataset.tab === 'mar') openRoute('');
  else if (t.dataset.tab) go(t.dataset.tab);
  else if (t.dataset.list !== undefined) go('conflictos', t.dataset.list);
  else if (t.dataset.group) { if (!S.groups.list.some((g) => String(g.id) === t.dataset.group && (!ui.gkind || g.kind === ui.gkind))) ui.gkind = ''; go('conflictos', 'actores', view.sub === t.dataset.group && t.hasAttribute('aria-expanded') ? null : t.dataset.group); }
  else if (t.dataset.res) { ui.rstate = ''; go('conflictos', 'recursos', view.sub === t.dataset.res ? null : t.dataset.res); }
  else if (t.dataset.site) { const s = ui.site === t.dataset.site ? null : site(t.dataset.site); ui.site = s?.id ?? null; render(true); $(`[data-site="${t.dataset.site}"]`)?.focus({ preventScroll: true }); if (s && mapReady && !size.hidden) map.easeTo({ center: s.at, zoom: Math.max(4, map.getZoom()) }); }
  else if (t.dataset.fire) { const f = ui.fire === t.dataset.fire ? null : IND.fire.spots.find((x) => x.id === t.dataset.fire); ui.fire = f?.id ?? null; render(true); $(`[data-fire="${CSS.escape(t.dataset.fire)}"]`)?.focus({ preventScroll: true }); closePopups(); if (f && mapReady && !size.hidden) { map.easeTo({ center: f.at, zoom: Math.max(5, map.getZoom()) }); if (!small.matches) firePopup([{ properties: { id: f.id } }]); } }
  else if (t.dataset.haz) { const h = ui.haz === t.dataset.haz ? null : hazList().find((x) => x.id === t.dataset.haz); ui.haz = h?.id ?? null; render(true); $(`[data-haz="${t.dataset.haz}"]`)?.focus({ preventScroll: true }); if (h && mapReady && !size.hidden && hazAt(h)) { closePopups(); map.easeTo({ center: hazAt(h), zoom: h.k === 'DR' ? 2.6 : Math.max(4, map.getZoom()) }); if (!small.matches) hazPopup([{ properties: { id: h.id } }]); } }
  else if (t.dataset.sat) { setGround('clear'); closePopups(); if (mapReady) map.easeTo({ center: t.dataset.sat.split(',').map(Number), zoom: 12.5 }); }
  else if ('basefit' in t.dataset) {
    const c = S.conflicts.find((x) => x.id === view.id), P = [c.at, ...S.spheres.bases.bases.filter((b) => b.conflicts.includes(c.id)).map((b) => b.at)], X = P.map((p) => p[0]), Y = P.map((p) => p[1]);
    if (mapReady) map.fitBounds([[Math.min(...X), Math.min(...Y)], [Math.max(...X), Math.max(...Y)]], { padding: small.matches ? 40 : 70, maxZoom: 7 });
  }
  else if (t.dataset.base) { const b = ui.base === t.dataset.base ? null : base(t.dataset.base); ui.base = b?.id ?? null; render(true); $(`[data-base="${t.dataset.base}"]`)?.focus({ preventScroll: true }); if (b && mapReady && !size.hidden) map.easeTo({ center: b.at, zoom: Math.max(4, map.getZoom()) }); }
  else if (t.dataset.amode) { ui.amode = t.dataset.amode; closePopups(); render(); worldView(); }
  else if (t.dataset.strait) openStrait(+t.dataset.strait);
  else if (t.dataset.route !== undefined) openRoute(t.dataset.route);
  else if (t.dataset.log !== undefined) go('bitacora', t.dataset.log);
  else if (t.dataset.ind !== undefined) go('conflictos', 'indicadores', t.dataset.ind);
  else if (t.dataset.people) { ui.ind = ui.ind === t.dataset.people ? null : t.dataset.people; render(true); }
  else if (t.dataset.rail) openRail(t.dataset.rail);
  else if (t.dataset.railGo) { ui.rail = t.dataset.railGo; go('mar', SEA.infra.lines.find((r) => r.id === ui.rail).kind); }
  else if (t.dataset.supply) { ui.supply = ui.supply === t.dataset.supply ? null : t.dataset.supply; render(true); }
  else if (t.dataset.supplyGo) { ui.supply = t.dataset.supplyGo; ui.span = 'recursos'; go('predictor'); }
  else if (t.dataset.straitGo) { ui.strait = +t.dataset.straitGo; go('mar'); }
  else if (t.dataset.more) { ui.more = true; render(true); }
  else if (t.dataset.span) { ui.span = t.dataset.span; render(); }
  else if (t.dataset.country) { ui.country = ui.country === t.dataset.country ? null : t.dataset.country; render(true); }
  else if (t.dataset.pair) { ui.pair = t.dataset.pair; render(true); if (small.matches) $('#pairbox')?.scrollIntoView({ block: 'start' }); }
  else { ui.bloc = ui.bloc === t.dataset.bloc ? null : t.dataset.bloc; render(true); if (ui.bloc) worldView(); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'report') return go('informes', e.target.value);
  const k = e.target.dataset.ui;
  if (k) { ui[k] = k === 'below' ? !!e.target.value : e.target.value; render(true); $(`[data-ui="${k}"]`)?.focus(); }
  if (['showRes', 'showEvents', 'showHeat', 'showSea', 'showPipes', 'showCables', 'showBases', 'showHaz', 'showFire'].includes(e.target.id)) paint();
  if (e.target.id === 'ground') setGround(e.target.value);
});
$('#tabs').addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
  const b = [...document.querySelectorAll('#tabs button')], n = b[(b.indexOf(document.activeElement) + d + b.length) % b.length];
  n.focus(); go(n.dataset.tab);
});
$('#layers').addEventListener('click', (e) => { const on = $('.mapwrap').classList.toggle('open'); e.target.setAttribute('aria-expanded', on); });
$('#expand').addEventListener('click', () => resizeMap({ big: !size.big }));
$('#theme').addEventListener('click', () => { const to = dark ? 'light' : 'dark'; store.set('fwar-tema', (to === 'dark') === system.matches ? '' : to); applyTheme(to); });
system.addEventListener('change', () => { if (!paper) applyTheme(); }); // al imprimir, el navegador pasa solo al tema claro: se ignora
$('#hide').addEventListener('click', () => resizeMap({ hidden: !size.hidden }));
// Al girar el celular o cambiar la ventana, los gráficos se redibujan al ancho nuevo.
let paneW = 0, paneT;
new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (Math.abs(w - paneW) < 24) return; const first = !paneW; paneW = w; if (!first) { clearTimeout(paneT); paneT = setTimeout(() => { if (S?.ready && !document.activeElement?.matches?.('select')) render(true); }, 180); } }).observe($('aside'));
small.addEventListener('change', () => { size.big = !small.matches && store.get('fwar-mapa') !== 'chico'; applySize(); });
$('#home').addEventListener('click', () => { ui.bloc = null; ui.strait = null; ui.rail = null; ui.site = ui.base = ui.haz = ui.fire = null; if (isConflict(view.id)) go('conflictos', ui.list); else { worldView(); render(true); } });

async function refresh() {
  try {
    const old = S; S = await get('api/state');
    // Si se publicó una versión nueva de la página, se recarga una sola vez.
    if (WEB && S.build && S.build !== document.documentElement.dataset.web && sessionStorage.getItem('fwar-build') !== S.build) { sessionStorage.setItem('fwar-build', S.build); location.reload(); return; }
    status();
    const changed = !old?.ready || old.status.newsAt !== S.status.newsAt || old.status.gdeltAt !== S.status.gdeltAt || old.status.forecastAt !== S.status.forecastAt;
    if (changed && !document.activeElement?.matches?.('select')) { await loadSea(); render(true); loadEvents().catch(() => {}); }
  } catch { $('#status').textContent = WEB ? 'Sin conexión' : 'Sin conexión con el servidor de FWAR'; }
  setTimeout(refresh, S?.ready && S.status.newsAt && !S.status.sync.running ? (WEB ? 6e5 : 6e4) : 3000);
}
applySize(); themeButton();
view = parse(); if (SUBS.includes(view.id)) ui.list = view.id;
// Los nombres de los países vienen con sus bordes: sin ellos, el panel mostraría códigos. Si tardan, se dibuja igual y se corrige al llegar.
const borders = get('api/world').then((w) => { world = w; if (S?.ready) render(true); }).catch(() => {});
await Promise.race([borders, new Promise((r) => setTimeout(r, 1500))]);
await refresh();
if (!PAPER) building = building.then(() => { mapDark = dark; return initMap(); }).catch(mapFailed);
