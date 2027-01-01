import * as maplibregl from './vendor/maplibre-gl.mjs';

const $ = (s, r = document) => r.querySelector(s);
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
const load = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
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
const dark = matchMedia('(prefers-color-scheme: dark)').matches;

const KINDS = {
  guerra: { label: 'Guerra', plural: 'Guerras', color: 'var(--war)', shape: '<circle cx="6" cy="6" r="5"/>' },
  insurgencia: { label: 'Insurgencia o violencia armada', plural: 'Insurgencias y violencia armada', color: 'var(--insurgency)', shape: '<path d="M6 .8 11.6 11H.4z"/>' },
  tension: { label: 'Crisis o tensión', plural: 'Crisis y tensiones', color: 'var(--tension)', shape: '<path d="M6 .2 11.8 6 6 11.8.2 6z"/>' },
};
const kindOf = (c) => KINDS[c.type] ?? KINDS.tension;
const mark = (c, size = 12) => `<span class="mark" style="width:${size}px;height:${size}px"><svg viewBox="0 0 12 12" width="${size}" height="${size}" aria-hidden="true" style="fill:${c.color};stroke:var(--surface);stroke-width:.8">${c.shape}</svg></span>`;

const CAMEO = { 18: 'Agresión', 180: 'Uso de la fuerza', 181: 'Secuestro o toma de rehenes', 182: 'Agresión física', 183: 'Atentado con explosivos', 184: 'Uso de escudos humanos', 185: 'Intento de asesinato', 186: 'Asesinato',
  19: 'Combate', 190: 'Uso de fuerza militar', 191: 'Bloqueo o restricción de movimiento', 192: 'Ocupación de territorio', 193: 'Combate con armas ligeras', 194: 'Artillería o tanques', 195: 'Ataque aéreo', 196: 'Violación de un alto el fuego',
  20: 'Violencia masiva', 200: 'Violencia masiva', 201: 'Expulsión masiva', 202: 'Matanza', 203: 'Limpieza étnica', 204: 'Armas de destrucción masiva' };
const cameo = (c) => CAMEO[c.slice(0, 3)] ?? CAMEO[c.slice(0, 2)] ?? 'Hecho violento';

let S = null, map = null, mapReady = false, view = { tab: 'conflictos', id: null };
const ui = { kind: '', sort: 'deaths', below: false, calm: '', span: 'meses', country: null, actor: 'USA', newsConflict: '', newsSev: '1', pair: null, bloc: null };
const small = matchMedia('(max-width: 860px)');
const pins = new Map();

/* ---------- Mapa ---------- */
async function initMap() {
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
  map = new maplibregl.Map({ container: 'map', style, center: [30, 22], zoom: small.matches ? 0.7 : 1.4, minZoom: 0.4, attributionControl: { compact: true }, locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar', 'Map.Title': 'Mapa', 'Popup.Close': 'Cerrar', 'AttributionControl.ToggleAttribution': 'Ver atribución' } });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.dragRotate.disable(); map.touchZoomRotate.disableRotation();
  await new Promise((r) => map.once('style.load', r));
  map.once('idle', () => $('#map .maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  const firstLabel = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  map.addSource('world', { type: 'geojson', data: await get('api/world') });
  map.addLayer({ id: 'heat', type: 'fill', source: 'world', paint: { 'fill-color': 'transparent', 'fill-opacity': 0 } }, firstLabel);
  map.addLayer({ id: 'borders', type: 'line', source: 'world', paint: { 'line-color': dark ? '#4a4e4d' : '#b3b8b6', 'line-width': 0.6 } }, firstLabel);
  map.addSource('events', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 34, clusterMaxZoom: 8 });
  const ink = dark ? '#efefef' : '#191919', bg = dark ? '#191919' : '#ffffff';
  map.addLayer({ id: 'ev-cluster', type: 'circle', source: 'events', filter: ['has', 'point_count'], paint: { 'circle-color': ink, 'circle-opacity': 0.28, 'circle-stroke-color': bg, 'circle-stroke-width': 1, 'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'point_count']], 1, 5, 20, 24] } });
  map.addLayer({ id: 'ev-point', type: 'circle', source: 'events', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': ink, 'circle-opacity': 0.7, 'circle-radius': 4, 'circle-stroke-color': bg, 'circle-stroke-width': 1.5 } });
  map.on('click', 'ev-cluster', async (e) => {
    const f = e.features[0], src = map.getSource('events');
    // Varias notas sobre un mismo lugar no se separan al acercarse: se listan.
    const leaves = await src.getClusterLeaves(f.properties.cluster_id, 30, 0);
    const spots = new Set(leaves.map((l) => l.geometry.coordinates.join()));
    if (spots.size === 1) return popup(f.geometry.coordinates, leaves);
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(Math.max(await src.getClusterExpansionZoom(f.properties.cluster_id), map.getZoom() + 1.5), 12) });
  });
  map.on('click', 'ev-point', (e) => popup(e.features[0].geometry.coordinates, e.features));
  for (const l of ['ev-cluster', 'ev-point']) {
    map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; });
  }
  map.on('click', (e) => {
    if (map.queryRenderedFeatures(e.point, { layers: ['ev-cluster', 'ev-point'] }).length) return;
    const f = map.queryRenderedFeatures(e.point, { layers: ['heat'] })[0]; if (f?.properties.iso) countryPopup(e.lngLat, f.properties);
  });
  const zoomed = () => $('#map').classList.toggle('zoomed', map.getZoom() > 3.4);
  map.on('zoom', zoomed); zoomed();
  mapReady = true;
  await loadEvents(); paint(); if (view.id) focusConflict(view.id);
}
function popup(at, feats) {
  const p0 = feats[0].properties;
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(at).setHTML(`<b>${esc(p0.place.split(',')[0])}</b><ul class="news">${feats.slice(0, 5).map(({ properties: p }) =>
    `<li><a href="${href(p.url)}" target="_blank" rel="noopener noreferrer">${esc(cameo(p.code))}</a><small>${esc(host(p.url))}</small></li>`).join('')}</ul><small class="note">Clasificación automática de GDELT: conviene abrir la nota.</small>`).addTo(map);
}
function countryPopup(at, { iso, name }) {
  if (!S?.ready) return;
  const d = S.forecast?.countries.find((c) => c.iso === iso), f = S.conflicts.filter((c) => c.theatre.includes(iso));
  new maplibregl.Popup({ maxWidth: '280px' }).setLngLat(at).setHTML(`<b>${esc(name)}</b><p>${d?.last12 ? `${nf().format(d.last12)} muertes en 12 meses` : 'Sin muertes registradas en 12 meses'}</p>${d ? `<p>Próximos 3 meses: ${d.mid < 5 ? 'pocas o ninguna' : `unas ${about(d.mid)}`}</p>` : ''}
    ${f.map((c) => `<p><button type="button" class="link" data-go="conflictos/${c.id}">${esc(c.name)}</button></p>`).join('')}`).addTo(map);
}
const loadEvents = async () => { if (mapReady) map.getSource('events').setData(await get('api/events')); };

// Escala logarítmica: de 10 muertes a 50.000 o más.
const heat = (n) => 0.06 + 0.6 * Math.min(1, Math.log10(n / 10) / Math.log10(5000));
function paint() {
  if (!mapReady || !S?.ready) return;
  const c = view.tab === 'conflictos' && S.conflicts.find((x) => x.id === view.id);
  const bloc = view.tab === 'alianzas' && S.alliances.blocs.find((b) => b.id === ui.bloc);
  const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
  const color = ['match', ['get', 'iso']], op = ['match', ['get', 'iso']], seen = new Set();
  const put = (isos, col, o) => isos.forEach((i) => { if (!seen.has(i)) { seen.add(i); color.push(i, col); op.push(i, o); } });
  if (c) {
    const i = (l) => l.map((x) => x.iso);
    put(i(c.a), v('--sideA'), 0.55); put(i(c.b), v('--sideB'), 0.55); put(i(c.backA), v('--sideA'), 0.2); put(i(c.backB), v('--sideB'), 0.2);
  } else if (bloc) put(bloc.members, v('--sideA'), 0.5);
  else if ($('#showHeat').checked) for (const k of S.forecast?.countries ?? []) if (k.last12 >= 10) put([k.iso], v('--war'), heat(k.last12));
  map.setPaintProperty('heat', 'fill-color', seen.size ? [...color, 'rgba(0,0,0,0)'] : 'rgba(0,0,0,0)');
  map.setPaintProperty('heat', 'fill-opacity', seen.size ? [...op, 0] : 0);
  for (const l of ['ev-cluster', 'ev-point']) map.setLayoutProperty(l, 'visibility', $('#showEvents').checked ? 'visible' : 'none');
  for (const k of S.conflicts) {
    if (!pins.has(k.id)) {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'pin'; el.setAttribute('aria-label', `${k.name}: ${kindOf(k).label}`);
      el.innerHTML = `${mark(kindOf(k), k.type === 'guerra' ? 18 : 14)}<span class="lbl">${esc(k.name)}</span>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); go('conflictos', k.id); });
      pins.set(k.id, el); new maplibregl.Marker({ element: el, anchor: 'left', offset: [small.matches ? -18 : -12, 0] }).setLngLat(k.at).addTo(map);
    }
    pins.get(k.id).classList.toggle('sel', k.id === view.id);
  }
  const row = (sw, t) => `<div>${sw}<span>${esc(t)}</span></div>`, sq = (col, o = 1) => `<span class="mark" style="background:${col};opacity:${o}"></span>`;
  $('#legend').innerHTML = (c ? row(sq('var(--sideA)', 0.7), [...c.a.map((x) => x.name)].join(', ')) + (c.b.length || c.armedB ? row(sq(c.b.length ? 'var(--sideB)' : 'none', 0.7), [...c.b.map((x) => x.name), c.armedB].filter(Boolean).join(', ')) : '') + row('<span class="mark"></span>', 'Tono claro: apoyo externo')
    : bloc ? row(sq('var(--sideA)', 0.7), bloc.name) : Object.values(KINDS).map((k) => row(mark(k), k.plural)).join(''))
    + (!c && !bloc && $('#showHeat').checked ? row('<span class="mark" style="width:44px;background:linear-gradient(90deg,transparent,var(--war));opacity:.65"></span>', 'Muertes en 12 meses: de 10 a más de 50.000') : '');
}
function focusConflict(id) {
  const c = S?.conflicts?.find((x) => x.id === id);
  if (mapReady && c) map.fitBounds([[c.bbox[0], c.bbox[1]], [c.bbox[2], c.bbox[3]]], { padding: small.matches ? { top: 56, bottom: 16, left: 24, right: 24 } : 50, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400, maxZoom: 7 });
}
const worldView = () => map?.flyTo({ center: [30, 22], zoom: small.matches ? 0.7 : 1.4 });

/* ---------- Gráficos ---------- */
function lineChart(data, high) {
  const pts = data.filter((d) => d.v !== null && d.n >= 20);
  if (pts.length < 10) return '<p class="note">No hay suficientes eventos para dibujar la evolución.</p>';
  const W = 420, H = 150, L = 38, R = 8, T = 10, B = 22, max = Math.max(high * 1.25, ...pts.map((d) => d.v));
  const x = (i) => L + (i / (data.length - 1)) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
  let d = '', pen = false;
  data.forEach((p, i) => { const ok = p.v !== null && p.n >= 20; if (ok) d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`; pen = ok; });
  const ticks = [0, Math.floor(data.length / 2), data.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución de la proporción de eventos violentos" data-chart='${esc(JSON.stringify(data))}'>
    <line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>
    <line x1="${L}" x2="${W - R}" y1="${y(high)}" y2="${y(high)}" stroke="var(--ink2)" stroke-dasharray="3 3"/>
    <text x="${L - 5}" y="${y(high) + 4}" text-anchor="end">${pct(high)}</text><text x="${L - 5}" y="${y(0) + 4}" text-anchor="end">0 %</text>
    ${ticks.map((i, k) => `<text x="${x(i)}" y="${H - 5}" text-anchor="${['start', 'middle', 'end'][k]}">${day(data[i].day)}</text>`).join('')}
    <path d="${d}" fill="none" stroke="var(--war)" stroke-width="2" stroke-linejoin="round"/>
    <line class="cross" y1="${T}" y2="${H - B}" stroke="var(--ink2)" visibility="hidden"/></svg>`;
}
// Gráfico de barras (muertes) o de línea (trato) con una etiqueta por punto en data-pts.
function plot(pts, { kind, label, ticks, fmt, lo = 0, H = 150 }) {
  const vals = pts.filter((p) => p.v !== null).map((p) => p.v); if (!vals.length) return '<p class="note">No hay datos para este gráfico.</p>';
  const W = 420, L = 44, R = 6, T = 10, B = 22, max = Math.max(...vals, lo + 1e-9), min = Math.min(lo, ...vals), step = (W - L - R) / pts.length;
  const x = (i) => L + (i + 0.5) * step, y = (v) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B), w = Math.max(1, step - Math.min(2, step * 0.3));
  let d = '', pen = false; if (kind === 'line') pts.forEach((p, i) => { if (p.v !== null) d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`; pen = p.v !== null; });
  const marks = kind === 'line' ? `<path d="${d}" fill="none" stroke="var(--sideA)" stroke-width="2" stroke-linejoin="round"/>`
    : pts.map((p, i) => { const h = y(0) - y(p.v), r = Math.min(2, w / 2, h); return h > 0.2 ? `<path d="M${(x(i) - w / 2).toFixed(1)} ${y(0)}v${(-(h - r)).toFixed(1)}q0 ${-r} ${r} ${-r}h${(w - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}v${(h - r).toFixed(1)}z" fill="var(--war)"/>` : ''; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" data-pts='${esc(JSON.stringify(pts.map((p) => p.tip)))}' data-l="${L}" data-step="${step}">
    <line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="${min < 0 ? 'var(--ink2)' : 'var(--line)'}"${min < 0 ? ' stroke-dasharray="3 3"' : ''}/>
    <text x="${L - 5}" y="${y(0) + 4}" text-anchor="end">${fmt(0)}</text><text x="${L - 5}" y="${T + 4}" text-anchor="end">${fmt(max)}</text>${min < 0 && y(min) - y(0) > 14 ? `<text x="${L - 5}" y="${y(min) + 4}" text-anchor="end">${fmt(min)}</text>` : ''}
    ${ticks.map(([i, t], k) => `<text x="${x(i)}" y="${H - 5}" text-anchor="${k === 0 ? 'start' : k === ticks.length - 1 ? 'end' : 'middle'}">${t}</text>`).join('')}
    ${marks}<line class="cross" y1="${T}" y2="${H - B}" stroke="var(--ink2)" visibility="hidden"/></svg>`;
}
const deathsText = (v) => `${nf().format(v)} ${v === 1 ? 'muerte' : 'muertes'}`;
function deathCharts(d) {
  const Y = d.years, M = d.monthly, short = (v) => (v >= 1e4 ? `${nf().format(v / 1e3)} mil` : nf().format(v));
  return `<div class="chart">${plot(Y.map((p) => ({ v: p.v, tip: `${p.y}${d.partial && p === Y.at(-1) ? ` (hasta ${month(d.partial, { month: 'long' })})` : ''}: ${deathsText(p.v)}` })), { label: 'Muertes por año desde 1989', fmt: short, ticks: [[0, Y[0].y], [Math.floor(Y.length / 2), Y[Math.floor(Y.length / 2)].y], [Y.length - 1, Y.at(-1).y]] })}</div>
    <p class="note lead">Por mes, últimos tres años</p>
    <div class="chart">${plot(M.map((p) => ({ v: p.v, tip: `${month(p.m)}: ${deathsText(p.v)}` })), { label: 'Muertes por mes', fmt: short, H: 120, ticks: [[0, month(M[0].m)], [18, month(M[18].m)], [M.length - 1, month(M.at(-1).m)]] })}</div>`;
}
const toneChart = (t) => plot(t.map((p) => ({ v: p.v, tip: `${month(p.m)}: ${p.v === null ? 'datos insuficientes' : `${toneWord(p.v)} (${nf(1).format(p.v)})`}` })), { kind: 'line', label: 'Trato entre las partes desde 2015', fmt: (v) => nf(v ? 1 : 0).format(v), ticks: [[0, t[0]?.m.slice(0, 4)], [Math.floor(t.length / 2), t[Math.floor(t.length / 2)]?.m.slice(0, 4)], [t.length - 1, t.at(-1)?.m.slice(0, 4)]] });

const hover = (e) => {
  const tip = $('#tip'), svg = e.target.closest?.('svg[data-chart]'), t = e.target.closest?.('[data-tip]'), bars = e.target.closest?.('svg[data-pts]');
  let text = t?.dataset.tip;
  document.querySelectorAll('.cross').forEach((l) => l.setAttribute('visibility', 'hidden'));
  if (svg) {
    const data = JSON.parse(svg.dataset.chart), r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * 420;
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((px - 38) / 374) * (data.length - 1)))), cx = 38 + (i / (data.length - 1)) * 374;
    const l = $('.cross', svg); l.setAttribute('x1', cx); l.setAttribute('x2', cx); l.setAttribute('visibility', 'visible');
    text = `${day(data[i].day)}: ${data[i].v === null || data[i].n < 20 ? 'datos insuficientes' : pct(data[i].v, 1)}\n${nf().format(data[i].n)} eventos en la semana`;
  } else if (bars) {
    const pts = JSON.parse(bars.dataset.pts), r = bars.getBoundingClientRect(), L = +bars.dataset.l, step = +bars.dataset.step;
    const i = Math.max(0, Math.min(pts.length - 1, Math.floor((((e.clientX - r.left) / r.width) * 420 - L) / step))), cx = L + (i + 0.5) * step;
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

function conflictList() {
  const group = (c) => (KINDS[c.type] ? c.type : 'tension');
  const val = { deaths: (c) => c.deaths?.last12 ?? (c.metrics?.enough ? c.metrics.intensity / 1e3 : -1), next: (c) => c.deaths?.mid ?? -1, intensity: (c) => (c.metrics?.enough ? c.metrics.intensity : -1), news: (c) => c.news48 }[ui.sort];
  const l = S.conflicts.filter((c) => !ui.kind || group(c) === ui.kind).sort((a, b) => val(b) - val(a));
  const n = (k) => S.conflicts.filter((c) => group(c) === k).length;
  const item = (c) => `<li><button type="button" class="row" data-go="conflictos/${c.id}">${mark(kindOf(c))}<b>${esc(c.name)}</b>${c.deaths ? `<span class="toll"><b>${nf().format(c.deaths.last12)}</b> muertes</span>` : meter(c.metrics)}
      <small>${c.deaths ? `Próximos 3 meses: ${c.deaths.mid < 5 ? 'pocas o ninguna' : `unas ${about(c.deaths.mid)}`}` : c.metrics?.p != null ? `Riesgo a 7 días: ${pct(c.metrics.p)}` : 'Sin pronóstico'}${c.news48 ? ` · ${c.news48} ${c.news48 === 1 ? 'titular' : 'titulares'}` : ''}</small></button></li>`;
  return `<h2>${n('guerra')} guerras y ${S.conflicts.length - n('guerra')} focos de violencia o tensión</h2>
    <p class="note lead">Las muertes son las registradas por la Universidad de Uppsala en los últimos 12 meses${S.forecast ? `, hasta ${month(S.forecast.through, { month: 'long', year: 'numeric' })}` : ''}, e incluyen toda la violencia organizada de la zona. En las tensiones entre países, la barra mide hostilidad en las noticias de esta semana.</p>
    <div class="filters"><select data-ui="kind" aria-label="Tipo">${options([['', 'Todos los tipos'], ...Object.entries(KINDS).map(([k, v]) => [k, v.plural])], ui.kind)}</select>
    <select data-ui="sort" aria-label="Orden">${options([['deaths', 'Más muertes'], ['next', 'Más esperadas'], ['intensity', 'Más en las noticias'], ['news', 'Más titulares en 48 h']], ui.sort)}</select></div>
    ${Object.entries(KINDS).map(([k, v]) => { const g = l.filter((c) => group(c) === k); return g.length ? `<h3>${v.plural}</h3><ul class="list">${g.map(item).join('')}</ul>` : ''; }).join('')}
    <details><summary>Fuentes de los datos</summary>
      <p>Muertes: <a href="https://ucdp.uu.se/" target="_blank" rel="noopener noreferrer">Uppsala Conflict Data Program</a> (CC BY 4.0), resumidas por país y mes. Hechos y trato entre países: <a href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer">The GDELT Project</a>. Países: GeoNames (CC BY 4.0) y Natural Earth. Los titulares pertenecen a cada medio.</p>
      <p>Los pronósticos son estimaciones estadísticas. No sirven para decidir viajes ni cuestiones de seguridad personal.</p>
      <p><a href="https://github.com/darthfafo/FWAR" target="_blank" rel="noopener noreferrer">Código y método completo</a></p></details>`;
}

function tollBlock(c) {
  const d = c.deaths, F = S.forecast; if (!d || !F) return '';
  const parts = d.parts.map((i) => F.countries.find((x) => x.iso === i)).filter(Boolean), one = parts.length === 1 && parts[0];
  const diff = d.prev12 >= 50 ? (d.last12 - d.prev12) / d.prev12 : null;
  const trend = diff === null ? '' : diff > 1 ? `${nf(1).format(d.last12 / d.prev12)} veces las del año previo` : Math.abs(diff) < 0.1 ? 'Casi igual que el año previo' : `${pct(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que el año previo`;
  return `<dl class="kv"><div><dt>Muertes en 12 meses</dt><dd>${nf().format(d.last12)}<small>${trend}</small></dd></div>
    <div><dt>Próximos 3 meses</dt><dd>${d.mid < 5 ? 'Pocas o ninguna' : `Unas ${about(d.mid)}`}<small>${one && d.mid >= 5 ? `Margen: ${range(one)}. ` : ''}${nf().format(d.last3)} en los últimos 3 meses con datos</small></dd></div></dl>
    ${parts.length > 1 ? `<table class="lead"><thead><tr><th>País</th><th class="num">12 meses</th><th class="num">Próximos 3</th></tr></thead><tbody>${parts.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${nf().format(p.last12)}</td><td class="num">${about(p.mid)}<small class="rng">${range(p)}</small></td></tr>`).join('')}</tbody></table>` : ''}
    <h3>Muertes por año desde 1989</h3><p class="note">Toda la violencia organizada en ${esc(d.parts.map((i) => F.countries.find((x) => x.iso === i)?.name ?? i).join(', '))}. Los datos de ${F.through.slice(0, 4)} son preliminares. Un hecho que dura varios meses se cuenta en el mes en que terminó.</p><div id="deaths"></div>`;
}
const range = (p) => `${about(p.lo)} a ${about(p.hi)}`;

function conflictDetail(c) {
  const m = c.metrics, high = S.high[m?.kind ?? 'country'], names = (l) => l.map((x) => x.name).join(', ');
  const unit = m?.kind === 'dyad' ? 'hechos hostiles entre las partes' : 'hechos violentos en la zona';
  const side = (col, l, armed, back) => `<div style="--c:${col}"><h4>${esc([names(l), armed].filter(Boolean).join(', ')) || 'Sin parte estatal'}</h4>${back.length ? `<p>Con apoyo de ${esc(names(back))}</p>` : ''}</div>`;
  return `<button type="button" class="back" data-go="conflictos">← Todos los conflictos</button>
    <h2>${esc(c.name)}</h2><p class="note">${kindOf(c).label}, desde ${esc(c.since)}</p>
    <p class="lead">${esc(c.summary)}</p>
    <div class="sides">${side('var(--sideA)', c.a, null, c.backA)}${side('var(--sideB)', c.b, c.armedB, c.backB)}</div>
    ${tollBlock(c)}
    <dl class="kv"><div><dt>${m?.kind === 'dyad' ? 'Hostilidad' : 'Violencia'} informada</dt><dd>${m?.enough ? `${m.intensity} / 100` : 'Pocos datos'}<small>${m?.enough ? `${pct(m.share7, 1)} ${m.kind === 'dyad' ? 'de los eventos entre las partes' : 'de los eventos'} esta semana; media del mes: ${pct(m.share28, 1)}` : 'La prensa que lee GDELT casi no cubre esta zona'}</small></dd></div>
    <div><dt>Riesgo a 7 días</dt><dd>${m?.p != null ? pct(m.p) : 'Sin pronóstico'}<small>${m?.p != null ? `Probabilidad de que los ${unit} superen el ${pct(high)} del total` : 'Faltan eventos para calcularlo'}</small></dd></div></dl>
    ${m?.drivers?.length ? `<h3>Qué mueve el riesgo a 7 días</h3><ul class="drivers">${m.drivers.map((d) => `<li><span>${esc(d.label)}</span><span>${d.value > 0 ? 'sube el riesgo' : 'baja el riesgo'}${Math.abs(d.value) > 1 ? ' mucho' : ''}</span></li>`).join('')}</ul>` : ''}
    ${m?.kind === 'dyad' || c.measure.dyads ? '<h3>Trato entre las partes desde 2015</h3><p class="note">Por encima de cero predomina la cooperación; por debajo, la hostilidad.</p><div class="chart" id="tone"></div>' : ''}
    <h3>${c.measure.dyads ? 'Peso de la hostilidad en las noticias' : 'Peso de la violencia en las noticias'}</h3><p class="note">Media de 7 días. La línea punteada marca el umbral de violencia alta.</p><div class="chart" id="chart"></div>
    <h3>Últimos titulares</h3><div id="cnews"><p class="note">Cargando…</p></div>
    <h3>Fuentes de la ficha</h3><ul class="srcs">${c.src.map((u) => `<li><a href="${href(u)}" target="_blank" rel="noopener noreferrer">${esc(host(u))}</a></li>`).join('')}</ul>
    <p class="note lead">Texto revisado el ${day(S.asOf.replaceAll('-', ''))}. ${c.cfr === 'Mención' ? 'CFR lo menciona como preocupación adicional para 2027.' : c.cfr ? `Prioridad ${esc(c.cfr)} de III en la encuesta de CFR para 2027.` : ''}</p>`;
}
async function fill(sel, url, draw) {
  const el = $(sel); if (!el) return;
  try { el.innerHTML = draw(await get(url)); } catch { el.innerHTML = '<p class="note">No se pudieron cargar los datos.</p>'; }
}
async function fillConflict(c) {
  const k = c.measure, q = k.dyads ? `kind=dyad&keys=${k.dyads.map((d) => d.join('-')).join()}` : `kind=country&keys=${k.countries.join()}`;
  const [s, n] = await Promise.allSettled([get(`api/series?${q}`), get(`api/news?conflict=${c.id}&limit=12`)]);
  if (view.id !== c.id || !$('#chart')) return;
  if (c.deaths) fill('#deaths', `api/deaths?isos=${c.deaths.parts.join()}`, deathCharts);
  if (k.dyads) fill('#tone', `api/tone?pairs=${k.dyads.map((d) => d.join('-')).join()}`, toneChart);
  $('#chart').innerHTML = s.status === 'fulfilled' ? lineChart(s.value, S.high[k.dyads ? 'dyad' : 'country']) : '<p class="note">No se pudo cargar la serie.</p>';
  $('#cnews').innerHTML = n.status === 'fulfilled' ? newsList(n.value) : '<p class="note">No se pudieron cargar los titulares.</p>';
}

function predictor() {
  const seg = `<div class="seg" role="group" aria-label="Plazo">${[['meses', 'Próximos 3 meses'], ['semana', 'Próximos 7 días']].map(([k, t]) => `<button type="button" data-span="${k}" aria-pressed="${ui.span === k}">${t}</button>`).join('')}</div>`;
  return seg + (ui.span === 'meses' ? predictDeaths() : predictWeek());
}
function predictDeaths() {
  const F = S.forecast; if (!F) return '<h2>Calculando el pronóstico</h2><p class="lead">Se está entrenando el modelo con la historia desde 1994. Tarda unos segundos.</p>';
  const V = F.validation, calm = ui.calm === '1', d2 = (x) => nf(2).format(x), r = (...c) => `<tr>${c.map((x, i) => `<td${i ? ' class="num"' : ''}>${x}</td>`).join('')}</tr>`;
  const l = F.countries.filter((c) => (calm ? c.last3 < 25 : c.mid >= 5)).sort((a, b) => (calm ? b.p25 - a.p25 : b.mid - a.mid)).slice(0, 20);
  const open = (c) => { const f = S.conflicts.filter((x) => x.theatre.includes(c.iso));
    return `<tr class="open"><td colspan="3"><p>${nf().format(c.last12)} muertes en 12 meses; ${nf().format(c.prev12)} en los 12 anteriores.</p>
      <p>Probabilidad de 25 muertes o más: <b>${pct(c.p25)}</b>. De 250 o más: <b>${pct(c.p250)}</b>.</p>
      ${c.drivers.length ? `<ul class="drivers">${c.drivers.map((d) => `<li><span>${esc(d.label)}</span><span>${d.value > 0 ? 'sube el riesgo' : 'baja el riesgo'}</span></li>`).join('')}</ul>` : ''}
      <div id="cdeaths"></div>${f.map((x) => `<p><button type="button" class="link" data-go="conflictos/${x.id}">Ver ficha: ${esc(x.name)}</button></p>`).join('')}</td></tr>`; };
  return `<h2>${calm ? '¿Dónde puede empezar o volver la violencia?' : '¿Dónde se esperan más muertes?'}</h2>
    <p class="note lead">De ${month(F.from, { month: 'long' })} a ${month(F.to, { month: 'long', year: 'numeric' })}. ${calm ? 'Países con menos de 25 muertes en los últimos 3 meses con datos, y su probabilidad de llegar a 25 o más.' : 'Muertes por violencia organizada, con el margen en el que cayó cerca del 80 % de los casos pasados.'} Datos hasta ${month(F.through, { month: 'long', year: 'numeric' })}.</p>
    <div class="filters"><select data-ui="calm" aria-label="Qué países">${options([['', 'Más muertes esperadas'], ['1', 'Países hoy en calma']], ui.calm)}</select></div>
    <table class="tap"><thead><tr><th>País</th><th class="num">Últimos 3 meses</th><th class="num">${calm ? 'Riesgo' : 'Próximos 3 meses'}</th></tr></thead><tbody>
    ${l.map((c) => `<tr data-country="${c.iso}"><td><button type="button" class="link" aria-expanded="${ui.country === c.iso}">${esc(c.name)}</button></td><td class="num">${nf().format(c.last3)}</td><td class="num">${calm ? `<b>${pct(c.p25)}</b>` : `<b>${about(c.mid)}</b><small class="rng">${range(c)}</small>`}</td></tr>${ui.country === c.iso ? open(c) : ''}`).join('')}</tbody></table>
    <h3>Cuánto se le puede creer</h3>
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
      <p>Se probó sumar 11 años de noticias al modelo. No mejoró el acierto a tres meses, por eso no se usan acá.</p>
      <p>Cuenta muertes directas registradas. No incluye hambre ni enfermedades causadas por la guerra, y queda por debajo del total real.</p></details>`;
}
function predictWeek() {
  const M = S.models.country, D = S.models.dyad, s = M.score;
  if (!M.usable) return '<h2>Próximos 7 días</h2><p class="lead">El modelo no superó la validación con los datos actuales, así que no se publican probabilidades.</p>';
  const l = S.countries.filter((c) => c.p != null && (!ui.below || !c.highNow)).sort((a, b) => b.p - a.p).slice(0, 20);
  const o = s.onset, r = (t, a, b) => `<tr><td>${t}</td><td class="num">${a}</td><td class="num">${b}</td></tr>`, d2 = (x) => nf(2).format(x);
  return `<h2>¿Dónde puede dominar la violencia en las noticias?</h2>
    <p class="note lead">Probabilidad de que, en los próximos 7 días, más del ${pct(S.high.country)} de los eventos informados en un país sean violentos. Datos hasta el ${day(S.dataThrough)}.</p>
    <div class="filters"><select data-ui="below" aria-label="Países">${options([['', 'Todos los países'], ['1', 'Solo los que hoy están por debajo del umbral']], ui.below ? '1' : '')}</select></div>
    <table><thead><tr><th>País</th><th class="num">Esta semana</th><th class="num">Riesgo</th></tr></thead><tbody>
    ${l.map((c) => { const f = S.conflicts.find((x) => x.theatre.includes(c.iso) && !x.measure.dyads) ?? S.conflicts.find((x) => x.theatre.includes(c.iso));
      return `<tr data-tip="${esc((c.drivers ?? []).map((d) => `${d.label}: ${d.value > 0 ? 'sube' : 'baja'}`).join('\n'))}"><td>${f ? `<button type="button" class="link" data-go="conflictos/${f.id}">${esc(c.name)}</button>` : `${esc(c.name)} <small class="note">sin ficha</small>`}</td><td class="num">${pct(c.share7, 1)}</td><td class="num"><b>${pct(c.p)}</b></td></tr>`; }).join('')}</tbody></table>
    <h3>Cuánto se le puede creer</h3>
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
      <p>Mide violencia informada por la prensa, con codificación automática y mucho peso de medios en inglés. No reemplaza el análisis de expertos.</p></details>`;
}

const TYPES = { guerra: 'En guerra', rivalidad: 'Rivales', alianza: 'Alianza de defensa', socios: 'Socios', ninguno: 'Sin vínculo formal' };
const glyph = (t, x, y, k = 4) => ({ guerra: `<path class="glyph" d="M${x - k} ${y - k}L${x + k} ${y + k}M${x + k} ${y - k}L${x - k} ${y + k}"/>`, rivalidad: `<path class="glyph" d="M${x - k} ${y + k}L${x + k} ${y - k}"/>`, alianza: `<circle class="glyph fill" cx="${x}" cy="${y}" r="3"/>`, socios: `<circle class="glyph" cx="${x}" cy="${y}" r="3"/>` })[t] ?? '';
const toneColor = (v) => (v === null ? 'transparent' : `color-mix(in oklab, var(${v >= 0 ? '--sideA' : '--war'}) ${Math.round(Math.min(1, Math.abs(v) / 4) * 85)}%, var(--neutral))`);
const toneWord = (v) => (v === null ? 'pocos datos' : v >= 3 ? 'muy cooperativo' : v >= 1 ? 'más cooperativo que hostil' : v > -1 ? 'mixto' : 'hostil');
const both = (a, b) => `${a} ${/^h?[ií](?!e)/i.test(b) ? 'e' : 'y'} ${b}`;
const nameOf = (i) => S.alliances.actors.find((a) => a.iso === i)?.name ?? i;
const pairTip = (p) => `${both(nameOf(p.a), nameOf(p.b))}\n${TYPES[p.type]}\nTrato en las noticias: ${toneWord(p.tone)}${p.tone !== null ? ` (${nf(1).format(p.tone)})` : ''}`;

// En pantallas chicas la matriz se reemplaza por la lista de vínculos de un país.
function relations(A) {
  const order = { guerra: 0, rivalidad: 1, alianza: 2, socios: 3, ninguno: 4 }, me = ui.actor;
  const l = A.pairs.filter((p) => p.a === me || p.b === me).sort((x, y) => order[x.type] - order[y.type] || (x.tone ?? 99) - (y.tone ?? 99));
  return `<div class="rel"><div class="filters"><select data-ui="actor" aria-label="País">${options(A.actors.map((a) => [a.iso, a.name]).sort((a, b) => a[1].localeCompare(b[1], 'es')), me)}</select></div>
    <ul class="list">${l.map((p) => `<li><button type="button" class="row" data-pair="${p.a}|${p.b}"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style="overflow:visible">${glyph(p.type, 7, 7)}</svg><b>${esc(nameOf(p.a === me ? p.b : p.a))}</b><span class="tone"><i style="background:${toneColor(p.tone)}"></i></span><small>${TYPES[p.type]}. Trato ${toneWord(p.tone)}</small></button></li>`).join('')}</ul></div>`;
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
  return `<h2>Quién está con quién, y cómo se tratan hoy</h2>
    <p class="note lead">El símbolo es el vínculo formal. El color es el trato que reflejan las noticias de los últimos 28 días.</p>
    ${relations(A)}
    <div class="matrix"><svg viewBox="0 0 ${W} ${T + n * C + 2}" role="group" aria-label="Matriz de relaciones entre actores">${cells}</svg></div>
    <div class="key">${['guerra', 'rivalidad', 'alianza', 'socios'].map(g).join('')}<span>Hostil <i class="ramp" style="background:linear-gradient(90deg,var(--war),var(--neutral),var(--sideA))"></i> Cooperativo</span></div>
    ${sel ? `<h3 id="pairbox">${esc(both(nameOf(sel.a), nameOf(sel.b)))}</h3><p>${TYPES[sel.type]}. ${sel.ties.length ? `Comparten: ${esc(sel.ties.join('; '))}. ` : ''}Trato ${toneWord(sel.tone)}${sel.change !== null ? `, ${Math.abs(sel.change) < 0.3 ? 'sin cambios claros' : sel.change > 0 ? 'mejor' : 'peor'} que en los dos meses anteriores` : ''}.</p><p class="note lead">Trato desde 2015. Por encima de cero predomina la cooperación.</p><div class="chart" id="ptone"></div>` : '<p class="note lead">Elegí un casillero para ver el detalle del par.</p>'}
    ${sh('Alianzas que se enfrían', 'Aliados o socios cuyo trato empeoró frente a los dos meses anteriores.', A.shifts.cracks)}
    ${sh('Rivales que empeoran', 'Cambio en el trato, en una escala de −10 a 10.', A.shifts.worsening)}
    ${sh('Rivales que se acercan', 'Puede deberse a negociaciones y no a un cambio de fondo.', A.shifts.thaws)}
    <h3>Pactos de defensa</h3><p class="note">Elegí un bloque para verlo en el mapa.</p>${table('defensa')}
    <h3>Bloques políticos y económicos</h3>${table('politico')}
    <details><summary>Cómo se mide el trato</summary><p>Es el promedio de la escala Goldstein, que asigna a cada hecho entre dos países un valor de −10 (ataque) a 10 (cooperación). Las fichas de alianzas fueron revisadas el ${day(A.asOf ?? S.asOf.replaceAll('-', ''))}.</p></details>`;
}

const newsPanel = () => `<h2>Titulares sobre conflictos y seguridad</h2>
  <div class="filters"><select data-ui="newsConflict" aria-label="Conflicto">${options([['', 'Todos los conflictos'], ...S.conflicts.map((c) => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1], 'es'))], ui.newsConflict)}</select>
  <select data-ui="newsSev" aria-label="Tema">${options([['1', 'Todos los temas'], ['2', 'Crisis y violencia'], ['3', 'Solo violencia']], ui.newsSev)}</select></div>
  <div id="newsbox"><p class="note">Cargando…</p></div><details><summary>Medios consultados</summary><p>${S.status.feeds.map((f) => `${esc(f.source)}${f.ok ? '' : ' (sin respuesta)'}`).filter((x, i, a) => a.indexOf(x) === i).join(', ')}.</p></details>`;
async function fillNews() {
  try { const l = await get(`api/news?severity=${ui.newsSev}${ui.newsConflict ? `&conflict=${ui.newsConflict}` : ''}`); if ($('#newsbox')) $('#newsbox').innerHTML = newsList(l); }
  catch { if ($('#newsbox')) $('#newsbox').innerHTML = '<p class="note">No se pudieron cargar los titulares.</p>'; }
}

function render(keep = false) {
  const p = $('#panel'), top = p.scrollTop;
  document.querySelectorAll('#tabs button').forEach((b) => { const on = b.dataset.tab === view.tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  p.setAttribute('aria-labelledby', `tab-${view.tab}`);
  if (!S?.ready) {
    const y = S?.status?.sync;
    p.innerHTML = `<h2>Preparando la historia</h2><p class="lead">La primera vez se descargan 180 días de eventos mundiales. Tarda unos minutos y después queda guardado.</p>${y?.total ? `<p class="lead">${nf().format(y.done)} de ${nf().format(y.total)} archivos</p>` : ''}`;
    return;
  }
  const c = view.tab === 'conflictos' && S.conflicts.find((x) => x.id === view.id);
  p.innerHTML = c ? conflictDetail(c) : { conflictos: conflictList, predictor, alianzas: alliances, noticias: newsPanel }[view.tab]();
  if (c) fillConflict(c); if (view.tab === 'noticias') fillNews();
  if (view.tab === 'alianzas' && ui.pair && S.alliances.pairs.some((p) => `${p.a}|${p.b}` === ui.pair)) fill('#ptone', `api/tone?pairs=${ui.pair.replace('|', '-')}`, toneChart);
  if (view.tab === 'predictor' && ui.span === 'meses' && ui.country) fill('#cdeaths', `api/deaths?isos=${ui.country}`, deathCharts);
  document.body.classList.toggle('nomap', !(view.tab === 'conflictos' || (view.tab === 'alianzas' && ui.bloc)));
  p.scrollTop = keep ? top : 0;
  paint();
}
function status() {
  const s = S?.status; if (!s) return;
  $('#status').textContent = s.sync.running && s.sync.total > 20 ? `Descargando eventos: ${nf().format(s.sync.done)} de ${nf().format(s.sync.total)}` : s.newsAt ? `Noticias actualizadas ${ago(s.newsAt)}` : 'Buscando noticias…';
}

/* ---------- Navegación ---------- */
const go = (tab, id) => { location.hash = id ? `${tab}/${id}` : tab; };
function route() {
  const [tab, id] = location.hash.slice(1).split('/');
  const had = view.id;
  view = { tab: ['conflictos', 'predictor', 'alianzas', 'noticias'].includes(tab) ? tab : 'conflictos', id: id || null };
  render();
  if (view.id) focusConflict(view.id); else if (had) worldView();
}
addEventListener('hashchange', route);
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-go],[data-tab],[data-pair],[data-bloc],[data-span],[data-country]'); if (!t) return;
  if (t.dataset.go) go(...t.dataset.go.split('/'));
  else if (t.dataset.tab) go(t.dataset.tab);
  else if (t.dataset.span) { ui.span = t.dataset.span; render(); }
  else if (t.dataset.country) { ui.country = ui.country === t.dataset.country ? null : t.dataset.country; render(true); }
  else if (t.dataset.pair) { ui.pair = t.dataset.pair; render(true); if (small.matches) $('#pairbox')?.scrollIntoView({ block: 'start' }); }
  else { ui.bloc = ui.bloc === t.dataset.bloc ? null : t.dataset.bloc; render(true); if (ui.bloc) worldView(); }
});
document.addEventListener('change', (e) => {
  const k = e.target.dataset.ui;
  if (k) { ui[k] = k === 'below' ? !!e.target.value : e.target.value; render(true); $(`[data-ui="${k}"]`)?.focus(); }
  if (['showEvents', 'showHeat'].includes(e.target.id)) paint();
});
$('#tabs').addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
  const b = [...document.querySelectorAll('#tabs button')], n = b[(b.indexOf(document.activeElement) + d + b.length) % b.length];
  n.focus(); go(n.dataset.tab);
});
$('#layers').addEventListener('click', (e) => { const on = $('.mapwrap').classList.toggle('open'); e.target.setAttribute('aria-expanded', on); });
$('#expand').addEventListener('click', (e) => { const on = document.body.classList.toggle('bigmap'); e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Achicar mapa' : 'Ampliar mapa'; });
$('#home').addEventListener('click', () => { ui.bloc = null; if (view.id) go('conflictos'); else { worldView(); render(true); } });

async function refresh() {
  try {
    const old = S; S = await get('api/state'); status();
    const changed = !old?.ready || old.status.newsAt !== S.status.newsAt || old.status.gdeltAt !== S.status.gdeltAt || old.status.forecastAt !== S.status.forecastAt;
    if (changed && !document.activeElement?.matches?.('select')) { render(true); loadEvents().catch(() => {}); }
  } catch { $('#status').textContent = WEB ? 'Sin conexión' : 'Sin conexión con el servidor de FWAR'; }
  setTimeout(refresh, S?.ready && S.status.newsAt && !S.status.sync.running ? (WEB ? 6e5 : 6e4) : 3000);
}
const [tab0, id0] = location.hash.slice(1).split('/');
if (tab0) view = { tab: tab0 in { conflictos: 1, predictor: 1, alianzas: 1, noticias: 1 } ? tab0 : 'conflictos', id: id0 || null };
await refresh();
initMap().catch((e) => { console.error(e); $('#status').textContent = 'El mapa no pudo cargarse. El resto del monitor funciona.'; });
