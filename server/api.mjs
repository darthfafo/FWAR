// Datos que usan tanto el servidor como la versión web (scripts/build-site.mjs).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { countries } from './series.mjs';
const require = createRequire(import.meta.url);

// Letra de los informes, en node_modules. Se sirve desde vendor/fonts/.
export const FONTS = ['barlow/files/barlow-latin-400', 'barlow/files/barlow-latin-500', 'barlow/files/barlow-latin-600', 'barlow-semi-condensed/files/barlow-semi-condensed-latin-600'].map((f) => `node_modules/@fontsource/${f}-normal.woff2`);

// Mapa mundial con código ISO3 en cada país.
export function worldMap() {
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
  // Tres decimales (unos 100 m) alcanzan para esta escala y reducen la descarga.
  const r = (c) => (typeof c[0] === 'number' ? c.map((x) => Math.round(x * 1e3) / 1e3) : c.map(r));
  for (const f of world.features) f.geometry.coordinates = r(f.geometry.coordinates);
  return world;
}

export function news(db, { conflict, severity = 1, limit = 80 }) {
  const rows = conflict ? db.prepare('SELECT * FROM news WHERE severity >= ? AND EXISTS (SELECT 1 FROM json_each(conflicts) WHERE value = ?) ORDER BY ts DESC LIMIT ?').all(severity, conflict, limit)
    : db.prepare('SELECT * FROM news WHERE severity >= ? ORDER BY ts DESC LIMIT ?').all(severity, limit);
  return rows.map((r) => ({ ...r, conflicts: JSON.parse(r.conflicts) }));
}

export const events = (db) => ({ type: 'FeatureCollection', features: db.prepare(`SELECT lat, lon, place, code, a1, a2, url, ts, MAX(mentions) mentions FROM events WHERE ts > strftime('%Y%m%d%H%M%S','now','-48 hours') GROUP BY url, place`).all()
  .map(({ lat, lon, ...p }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: p })) });
