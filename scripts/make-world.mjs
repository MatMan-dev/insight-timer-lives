// Makes world.json: the land and country borders the world map draws. Run once; only needed again to change the detail.
//   npm install --no-save world-atlas@2 topojson-client@3 topojson-simplify@3 && node scripts/make-world.mjs
// The shapes come from Natural Earth (public domain), packaged by world-atlas (ISC licence).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature, mesh } from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';

const source = createRequire(import.meta.url).resolve('world-atlas/countries-50m.json');
const topo = simplify(presimplify(JSON.parse(readFileSync(source, 'utf8'))), 0.012);
const SIZE = 20000;   // the world is this wide, in the same flat (Mercator) shape map.js uses
const LEFT = -169;    // the map's left edge, in the Bering Strait, so New Zealand isn't on the right-hand edge
const x = lon => Math.round((lon - LEFT) / 360 * SIZE);
const y = lat => Math.round(SIZE / 2 - Math.log(Math.tan(Math.PI / 4 + Math.max(-60, Math.min(84, lat)) * Math.PI / 360)) / (2 * Math.PI) * SIZE);

// An SVG path of small steps, which browsers draw as it is.
function path(line, closed) {
  // Shapes that cross the 180° line jump from one side of the world to the other: carry on past the edge instead.
  let turn = 0;
  line = line.map(([lon, lat], i) => { if (i) { const d = lon - line[i - 1][0]; if (d > 180) turn -= 360; else if (d < -180) turn += 360; } return [lon + turn, lat]; });
  let [px, py] = [x(line[0][0]), y(line[0][1])], n = 0, out = `M${px} ${py}l`;
  const steps = [];
  for (const [lon, lat] of line.slice(1)) {
    const dx = x(lon) - px, dy = y(lat) - py;
    if (!dx && !dy) continue;
    steps.push(dx + (dy < 0 ? '' : ' ') + dy); px += dx; py += dy; n++;
  }
  if (n < (closed ? 3 : 1)) return '';
  // Anything over an edge is drawn on the other side too.
  const xs = line.map(p => x(p[0])), rest = steps.join(' ').replace(/ -/g, '-') + (closed ? 'z' : ''), [, x0, y0] = out.match(/M(-?\d+) (-?\d+)/);
  const from = shift => `M${+x0 + shift} ${y0}l${rest}`;
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return (hi > 0 && lo < SIZE ? from(0) : '') + (lo < 0 ? from(SIZE) : '') + (hi > SIZE ? from(-SIZE) : '');
}
const all = topo.objects.countries;
all.geometries = all.geometries.filter(g => g.properties.name !== 'Antarctica');
const land = feature(topo, all).features.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat().map(r => path(r, true)).join('');
const borders = mesh(topo, all, (a, b) => a !== b).coordinates.map(l => path(l, false)).join('');
writeFileSync(new URL('../world.json', import.meta.url), JSON.stringify({ land, borders }) + '\n');
