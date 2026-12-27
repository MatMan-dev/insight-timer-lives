// The world map never shows a teacher's town. This turns a town into its country, or its state in the US, placed at
// the middle of that country's or state's towns, so the position says nothing about where the teacher lives.
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('./places/', import.meta.url);
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const middle = list => list.sort((a, b) => a - b)[list.length >> 1];

// places: teacher -> [town, latitude, longitude]. Returns {areas: {key: [name, latitude, longitude]}, at: {teacher: key}}.
export function toAreas(places) {
  const towns = readdirSync(dir).filter(f => f !== 'regions.json').flatMap(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
  const states = JSON.parse(readFileSync(new URL('regions.json', dir), 'utf8')).US;
  const keyOf = ([, region, cc]) => cc === 'US' ? 'US-' + region : cc;
  const at = {}, areas = {};
  for (const [u, [town, lat, lon]] of Object.entries(places)) {
    // Profiles usually name the state, which beats the nearest town for people by a state line.
    const state = (town.match(/, ([A-Z]{2}), USA$/) || [])[1];
    if (states[state]) { at[u] = 'US-' + state; continue; }
    const narrow = Math.cos(lat * Math.PI / 180);
    let best = null, least = Infinity;
    for (const t of towns) { const d = (t[3] - lat) ** 2 + ((t[4] - lon) * narrow) ** 2; if (d < least) { least = d; best = t; } }
    if (least < 4) at[u] = keyOf(best);
  }
  const used = new Set(Object.values(at)), inside = {};
  for (const t of towns) { const k = keyOf(t); if (used.has(k)) (inside[k] ||= []).push(t); }
  for (const [k, list] of Object.entries(inside)) {
    const name = k.startsWith('US-') ? states[k.slice(3)] + ', USA' : names.of(k);
    areas[k] = [name, middle(list.map(t => t[3])), middle(list.map(t => t[4]))];
  }
  return { areas, at };
}
