// Makes places/: the world's towns (population about 1,000 and up), split by the first two letters of the
// name so the page only loads the few it needs. Run by hand, rarely; the results are committed.
//   npm install cities.json all-the-cities --prefix /tmp/places
//   node scripts/make-places.mjs /tmp/places/node_modules
// Data: GeoNames (geonames.org), CC BY 4.0.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { normPlace, placeKey } from '../places.mjs';

const from = resolve(process.argv[2] || 'node_modules');
const json = f => JSON.parse(readFileSync(`${from}/cities.json/${f}.json`, 'utf8'));
const populations = new Map();
const spot = (name, cc, lat, lon) => [name, cc, Number(lat).toFixed(2), Number(lon).toFixed(2)].join('|');
for (const c of createRequire(import.meta.url)(from + '/all-the-cities')) {
  const [lon, lat] = c.loc.coordinates, k = spot(c.name, c.country, lat, lon);
  populations.set(k, Math.max(populations.get(k) || 0, c.population));
}
const admin1 = Object.fromEntries(json('admin1').map(a => [a.code, a.name]));
const admin2 = Object.fromEntries(json('admin2').map(a => [a.code, a.name]));
// Countries where people write the state's initials. GeoNames only uses them itself for the US.
const SHORT = {
  CA: { Alberta: 'AB', 'British Columbia': 'BC', Manitoba: 'MB', 'New Brunswick': 'NB', 'Newfoundland and Labrador': 'NL', 'Northwest Territories': 'NT', 'Nova Scotia': 'NS', Nunavut: 'NU', Ontario: 'ON', 'Prince Edward Island': 'PE', Quebec: 'QC', 'Québec': 'QC', Saskatchewan: 'SK', Yukon: 'YT' },
  AU: { 'Australian Capital Territory': 'ACT', 'New South Wales': 'NSW', 'Northern Territory': 'NT', Queensland: 'QLD', 'South Australia': 'SA', Tasmania: 'TAS', Victoria: 'VIC', 'Western Australia': 'WA' },
};
const regions = { US: {}, CA: {}, AU: {}, GB: {} };
const shards = {};
for (const c of json('cities')) {
  const full = admin1[`${c.country}.${c.admin1}`] || '';
  let region = full;
  if (c.country === 'US') { region = c.admin1; regions.US[region] = full; }
  else if (SHORT[c.country]) { region = SHORT[c.country][full] || full; regions[c.country][region] = full; }
  else if (c.country === 'GB') { region = (admin2[`GB.${c.admin1}.${c.admin2}`] || full).replace(/^(?:City and |Metropolitan |Royal )?(?:Borough|County|City|District) of | (?:County Borough|Council|City)$/gi, ''); regions.GB[region] = full; }
  if (normPlace(region) === normPlace(c.name)) region = c.country === 'GB' ? full : c.country === 'US' ? region : '';
  const key = placeKey(c.name);
  (shards[key] ||= []).push([populations.get(spot(c.name, c.country, c.lat, c.lng)) || 0, [c.name, region, c.country, +Number(c.lat).toFixed(2), +Number(c.lng).toFixed(2)]]);
}
const dir = new URL('../places/', import.meta.url);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
for (const [k, list] of Object.entries(shards)) {
  // Biggest first, so the town people most likely mean comes up first.
  writeFileSync(new URL(k + '.json', dir), '[' + list.sort((a, b) => b[0] - a[0]).map(x => JSON.stringify(x[1])).join(',\n') + ']\n');
}
writeFileSync(new URL('regions.json', dir), JSON.stringify(regions) + '\n');
console.log(Object.keys(shards).length + ' files');
