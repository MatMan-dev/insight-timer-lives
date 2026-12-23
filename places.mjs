// Turns the town a teacher shows on their Insight Timer profile into a tidy name and a map position.
import { readFileSync, existsSync } from 'node:fs';

// normPlace and placeKey must match the copies in template.html, which look towns up in the same files.
export const normPlace = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[’'.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\bsaint\b/g, 'st');
export const placeKey = t => { const k = normPlace(t).replace(/ /g, '').slice(0, 2); return /^[a-z]{2}$/.test(k) ? k : 'other'; };

const dir = new URL('./places/', import.meta.url);
const cache = {};
const load = k => cache[k] ||= existsSync(new URL(k + '.json', dir)) ? JSON.parse(readFileSync(new URL(k + '.json', dir), 'utf8')) : [];
const COUNTRY = {};
// Some profiles name the country in the teacher's own language.
const countryNames = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'el', 'ru', 'pl', 'sv', 'da', 'nb', 'fi', 'tr', 'ja', 'zh', 'hi'].map(l => new Intl.DisplayNames([l], { type: 'region' }));
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
  const cc = String.fromCharCode(a, b);
  for (const names of countryNames) { const n = names.of(cc); if (n && n !== cc) COUNTRY[normPlace(n)] ||= cc; }
}
Object.assign(COUNTRY, { usa: 'US', us: 'US', uk: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB', turkey: 'TR', 'czech republic': 'CZ' });

const STREET = /\b(rd|road|street|ave|avenue|blvd|boulevard|lane|ln|drive|dr|highway|hwy|soi|str|strasse|straße|calle|rue)\.?$|\bst\.?$/i;
// "Wappingers Falls, NY 12590, USA" becomes "Wappingers Falls, NY, USA". A few teachers' profiles hold a full
// street address, so postcodes, house numbers and street names never reach the page.
export function tidyPlace(raw) {
  const parts = String(raw || '').split(',').map(p => p.trim()).filter(Boolean);
  const clean = parts.map((p, i) => {
    const t = p.replace(/\S*\d\S*/g, ' ').replace(/\s+/g, ' ').trim();
    return i < parts.length - 1 && STREET.test(t) ? '' : t;
  }).filter(Boolean);
  return clean.slice(-3).join(', ').slice(0, 80);
}

const find = (name, cc, region) => {
  const n = normPlace(name), r = normPlace(region);
  const hits = load(placeKey(name)).filter(p => normPlace(p[0]) === n && (!cc || p[2] === cc));
  return (r && hits.find(p => normPlace(p[1]) === r)) || hits[0];
};

// [name, latitude, longitude], or null when the profile gives no town: a whole country or state would
// otherwise put the teacher at its middle, next to people they're nowhere near.
export function teacherPlace(region) {
  const name = tidyPlace(region?.name);
  if (!name) return null;
  const parts = name.split(', ');
  const cc = COUNTRY[normPlace(parts.at(-1))];
  const town = find(parts[0], cc, parts.length > 2 ? parts[1] : '');
  if (parts.length === 1 && cc && !town) return null;
  if (parts.length <= 2 && cc) {
    const regions = load('regions')[cc] || {}, first = normPlace(parts[0]);
    const isRegion = Object.entries(regions).some(([k, v]) => normPlace(v) === first || normPlace(k) === first);
    if (isRegion && (cc === 'GB' ? !town : first !== 'new york')) return null;
  }
  const { lat, lon } = region.location || {};
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return [name, +lat.toFixed(2), +lon.toFixed(2)];
  return town ? [name, town[3], town[4]] : null;
}
