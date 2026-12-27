// Builds docs/: an unofficial page listing every upcoming Insight Timer live session,
// plus calendar feeds (per teacher, per type) and a one-off .ics file per session.
// Runs on GitHub Actions every 30 minutes. No dependencies (Node 20+).
import { writeFileSync, mkdirSync, readFileSync, existsSync, rmSync, cpSync } from 'node:fs';
import { teacherPlace } from './places.mjs';
import { toAreas } from './areas.mjs';
import { practices, inTheirWords } from './about.mjs';
import { getReplays } from './replays.mjs';

const LANGS = ['en', 'es', 'pt', 'de', 'fr', 'it', 'nl', 'ru', 'pl', 'sv', 'hi', 'ja', 'zh'];
// One request covers every language at once, to keep the load on Insight Timer light.
const FEED = (offset, types = 'future,live') => `https://filtering.insighttimer-api.net/api/v1/events/filter?content_langs=${LANGS}&device_lang=en&limit=200&occurrence_types=${types}&type=LIVE_STREAM&offset=${offset}`;
// Ask the Expert, Insight Timer's own series: the feed marks its sessions, and lists them weeks ahead.
const EXPERTS = `${FEED(0)}&is_ask_the_expert=true`;
// Finished sessions that can still be watched.
const REPLAYS = offset => `${FEED(offset, 'past')}&is_replayable=true`;
const PAGE_DAYS = 4;     // what the web page shows
const CAL_DAYS = 7;      // what calendar feeds include
const MAX_PAGES = 7;

const UUID = /^[0-9a-f-]{8,64}$/i;
const SAFE_ID = /^[A-Za-z0-9_-]{6,200}$/;
const SAFE_USER = /^[A-Za-z0-9._-]{1,80}$/;
const TYPE_FILES = { YOGA: 'yoga', GUIDED: 'meditation', MUSIC: 'music', TALK: 'talk' };
const TYPE_NAMES = { yoga: 'yoga classes', meditation: 'meditations', music: 'music sessions', talk: 'talks' };
const SITE = 'https://matman-dev.github.io/insight-timer-lives/';
// Insight Timer's own labels, used for the subcategory filters: the hashtags it puts on each
// session (kept only if the page has a filter for them), plus its topic flags for talks.
const SUB_TAGS = new Set([
  'lectures', 'readings', 'podcasts', 'interviews',
  'hathayoga', 'vinyasayoga', 'restorativeyoga', 'yinyoga', 'iyengaryoga', 'poweryoga', 'kundaliniyoga', 'ashtanga', 'pranayama', 'qigong', 'pilates',
  'mindfulness', 'visualization', 'breathwork', 'concentration', 'gentlerepetition', 'selfobservation', 'sleep', 'stressanxiety',
  'soundhealing', 'instrumentalmusic', 'chantingmantras', 'drumming', 'binauralbeats', 'ambientmusic', 'naturesounds',
]);
// Topic for talks: Insight Timer used to send is_* flags; since Dec 2026 it sends them as tags instead.
const TALK_TOPICS = [['is_spirituality', 'parentspirituality', 'spirituality'], ['is_secular', 'secular', 'secular'], ['is_science', 'parentscience', 'science'], ['is_newage', 'newage', 'newage'], ['is_religion', 'religion', 'religion']];
const tagsOf = e => Array.isArray(e.tags) ? e.tags : Array.isArray(e.hashtags) ? e.hashtags : [];
const subLabels = (e, kind) => {
  const tags = tagsOf(e);
  const g = tags.filter(t => typeof t === 'string' && SUB_TAGS.has(t));
  if (kind === 'TALK') for (const [flag, tag, v] of TALK_TOPICS) if ((e[flag] === true || tags.includes(tag)) && !g.includes(v)) g.push(v);
  return g.length ? g : undefined;
};
const out = p => new URL('./docs/' + p, import.meta.url);

async function getUrl(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'accept': 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j)) throw new Error('unexpected response');
      return j;
    } catch (e) {
      console.error(`${url.slice(url.indexOf('?'))} attempt ${attempt}: ${e.message}`);
      if (attempt === 3) throw e;
      await new Promise(r => setTimeout(r, 5000 * attempt));
    }
  }
}

const now = Date.now();
const calHorizon = now + CAL_DAYS * 86400e3;
const pageHorizon = now + PAGE_DAYS * 86400e3;
const raw = [];
for (let p = 0; p < MAX_PAGES; p++) {
  const page = await getUrl(FEED(p * 200));
  raw.push(...page);
  const lastStart = page.length ? (((page.at(-1).item_summary?.event_summary?._next_occurrences || [])[0] || {}).start_date || {}).epoch : 0;
  if (page.length < 200 || lastStart > calHorizon) break;
}
const langNames = {};
for (const x of raw) {
  const lg = x?.item_summary?.event_summary?.lang, l = lg?.iso_639_1;
  if (l !== 'en' && LANGS.includes(l)) langNames[l] = String(lg.name || l).slice(0, 30);
}

try { raw.unshift(...await getUrl(EXPERTS)); } catch (e) { console.error('Ask the Expert skipped: ' + e.message); }

// Which sessions are live right now. The feed stopped sending has_started/has_ended per session
// in Dec 2026, so ask for live sessions only; that list includes teachers running over.
const liveIds = new Set();
try {
  for (const x of await getUrl(FEED(0, 'live'))) {
    const e = x?.item_summary?.event_summary;
    if (e && UUID.test(e.id || '')) { liveIds.add(e.id); raw.push(x); }
  }
} catch (e) { console.error('live list skipped: ' + e.message); }
const seen = new Set();
const all = [];
const fullDesc = {};   // full descriptions, loaded by the page only when someone opens one
const placeOf = {};    // the town on each teacher's profile, which comes with their sessions (no extra requests)
const handles = {};    // each teacher's page name exactly as Insight Timer writes it (its addresses are case-sensitive)
for (const x of raw) {
  const e = x?.item_summary?.event_summary;
  if (!e || !UUID.test(e.id || '')) continue;
  const owner = e.owner || {};
  if (SAFE_USER.test(owner.username || '')) {
    handles[owner.username.toLowerCase()] = owner.username;
    placeOf[owner.username.toLowerCase()] = teacherPlace(owner.region);
  }
  if (!fullDesc[e.id]) fullDesc[e.id] = String(e.description || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);
  const still = typeof e.video_trailer_first_frame === 'string' && e.video_trailer_first_frame.startsWith('https://events.insighttimer.com/') ? e.video_trailer_first_frame : '';
  for (const o of (e._next_occurrences || [])) {
    const s = o?.start_date?.epoch, end = o?.end_date?.epoch;
    const liveNow = !!(o?.has_started && !o?.has_ended) || (liveIds.has(e.id) && s <= now + 15 * 60e3);
    if (!s || (s > calHorizon && !e.is_ask_the_expert) || (end && end < now && !liveNow)) continue;
    const key = e.id + '-' + s;
    if (seen.has(key)) continue;
    seen.add(key);
    all.push({
      id: e.id,
      ti: String(e.title || '').slice(0, 200),
      d: String(e.description || '').replace(/\s+/g, ' ').trim().slice(0, 220),
      s, e: end || s + 3600e3,
      k: String(((o.broadcast_summary || {}).content_types || ['OTHER'])[0] || 'OTHER').toUpperCase(),
      n: Number(e.number_of_attendees) || 0,
      w: String(owner.name || '').slice(0, 80),
      u: SAFE_USER.test(owner.username || '') ? owner.username.toLowerCase() : '',
      a: owner.has_avatar && SAFE_ID.test(owner.id || '') ? owner.id : '',
      im: still,
      L: liveNow ? 1 : 0,
      x: e.is_ask_the_expert ? 1 : undefined,
      g: subLabels(e, String(((o.broadcast_summary || {}).content_types || [])[0] || '').toUpperCase()),
      lg: (e.lang?.iso_639_1 && e.lang.iso_639_1 !== 'en') ? String(e.lang.iso_639_1).slice(0, 5) : '',
    });
  }
}
all.sort((a, b) => a.s - b.s);
const events = all.filter(e => e.s <= pageHorizon);
const later = all.filter(e => e.x && e.s > pageHorizon);   // Ask the Expert further ahead, for its own page
if (events.length < 5) { console.error('Too few events (' + events.length + '), keeping the previous page.'); process.exit(1); }

const replays = await getReplays(offset => getUrl(REPLAYS(offset)), SITE + 'replays.json', now);
const replayCount = {};
for (const r of replays.list) if (r.u) replayCount[r.u.toLowerCase()] = (replayCount[r.u.toLowerCase()] || 0) + 1;

// Teachers we've ever seen, so a subscribed calendar never disappears.
const teachersFile = new URL('./teachers.json', import.meta.url);
const teachers = existsSync(teachersFile) ? JSON.parse(readFileSync(teachersFile, 'utf8')) : {};
for (const r of replays.list) if (r.u && r.w) { teachers[r.u.toLowerCase()] ||= r.w; handles[r.u.toLowerCase()] ||= r.u; }
for (const e of all) if (e.u && e.w) teachers[e.u] = e.w;
const sortedTeachers = Object.fromEntries(Object.entries(teachers).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(teachersFile, JSON.stringify(sortedTeachers, null, 1) + '\n');

const handlesFile = new URL('./teacher-handles.json', import.meta.url);
const allHandles = { ...(existsSync(handlesFile) ? JSON.parse(readFileSync(handlesFile, 'utf8')) : {}), ...handles };
const sortedHandles = Object.fromEntries(Object.entries(allHandles).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(handlesFile, JSON.stringify(sortedHandles, null, 1) + '\n');

// Each teacher's town, and the names of sessions they've run lately, so a topic can show the nearest
// people who teach it even when they have nothing on this week.
const placesFile = new URL('./teacher-places.json', import.meta.url);
const teacherInfo = existsSync(placesFile) ? JSON.parse(readFileSync(placesFile, 'utf8')) : {};
let newTeacher = false;
for (const [u, place] of Object.entries(placeOf)) {
  if (!teachers[u]) continue;
  if (!teacherInfo[u]) newTeacher = true;
  const titles = new Map((teacherInfo[u]?.t || []).map(([k, ti]) => [ti, k]));
  for (const e of all) if (e.u === u) { titles.delete(e.ti); titles.set(e.ti, e.k); }
  const mine = all.filter(e => e.u === u), t = [...titles].slice(-12).map(([ti, k]) => [k, ti]);
  const about = practices(teachers[u], t.map(([, ti]) => ({ ti, d: mine.find(e => e.ti === ti)?.d })));
  teacherInfo[u] = {
    p: place, t,
    w: [...new Set([...about, ...(teacherInfo[u]?.w || [])])].slice(0, 5),   // what they do
    q: inTheirWords(teachers[u], mine.map(e => fullDesc[e.id] || '')) || teacherInfo[u]?.q || '',   // who they say they are
    a: mine.find(e => e.a)?.a || teacherInfo[u]?.a || '',   // their picture
  };
}
const today = new Date(now).toISOString().slice(0, 10);
const lastFile = out('last-updated.txt');
// Saved once a day or when someone new appears, not on every run, to keep the commits few.
if (newTeacher || !existsSync(lastFile) || readFileSync(lastFile, 'utf8').trim() !== today) {
  writeFileSync(placesFile, '{\n' + Object.keys(teacherInfo).sort().map(u => JSON.stringify(u) + ':' + JSON.stringify(teacherInfo[u])).join(',\n') + '\n}\n');
}
for (const [u, x] of Object.entries(teacherInfo)) x.w ||= practices(teachers[u] || '', x.t.map(([, ti]) => ({ ti })));   // saved before there was an about.mjs
// Drop places saved before the rules in places.mjs knew they were only a country.
for (const x of Object.values(teacherInfo)) if (x.p && !x.p[0].includes(',') && !teacherPlace({ name: x.p[0] })) x.p = null;
const places = Object.fromEntries(Object.entries(teacherInfo).filter(([, x]) => x.p).map(([u, x]) => [u, x.p]));

// ---- iCalendar helpers ----
const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const fold = line => { const c = Array.from(line); const parts = []; for (let i = 0; i < c.length; i += 70) parts.push((i ? ' ' : '') + c.slice(i, i + 70).join('')); return parts.join('\r\n'); };
const dt = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const vevent = (e, alarm) => [
  'BEGIN:VEVENT', `UID:${e.id}-${e.s}@insight-timer-lives`, `DTSTAMP:${dt(now)}`, `DTSTART:${dt(e.s)}`, `DTEND:${dt(e.e)}`,
  `SUMMARY:${esc(e.ti + (e.w ? ' – ' + e.w : ''))}`, `URL:https://insighttimer.com/events/${e.id}`, `LOCATION:${esc('https://insighttimer.com/events/' + e.id)}`,
  `DESCRIPTION:${esc('Join live (free): https://insighttimer.com/events/' + e.id + '\n\n' + e.d + '\n\nFrom ' + SITE)}`,
  ...(alarm ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Live session starting soon', 'TRIGGER:-PT10M', 'END:VALARM'] : []),
  'END:VEVENT'].map(fold).join('\r\n');
const calendar = (name, evs, alarm) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//insight-timer-lives//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
  fold(`X-WR-CALNAME:${esc(name)}`), 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', ...evs.map(e => vevent(e, alarm)), 'END:VCALENDAR'].join('\r\n') + '\r\n';

rmSync(out('cal/'), { recursive: true, force: true });
rmSync(out('e/'), { recursive: true, force: true });
mkdirSync(out('cal/'), { recursive: true });
mkdirSync(out('e/'), { recursive: true });
for (const [u, name] of Object.entries(teachers)) {
  writeFileSync(out(`cal/${u}.ics`), calendar(`${name} – Insight Timer lives`, all.filter(e => e.u === u), false));
}
for (const [k, f] of Object.entries(TYPE_FILES)) {
  writeFileSync(out(`cal/${f}.ics`), calendar(`Insight Timer live ${TYPE_NAMES[f]}`, all.filter(e => e.k === k), false));
}
writeFileSync(out('cal/ask-the-expert.ics'), calendar('Insight Timer: Ask the Expert', all.filter(e => e.x), false));
for (const e of [...events, ...later]) writeFileSync(out(`e/${e.id}-${e.s}.ics`), calendar(e.ti, [e], true));

const template = readFileSync(new URL('./template.html', import.meta.url), 'utf8');
// Town data is only published while the page's "Teachers near you" is switched on.
const nearOn = /^const NEAR_ON = true;/m.test(template), mapOn = /^const MAP_ON = true;/m.test(template);
const data = JSON.stringify({ updated: now, events, later, replays: Object.fromEntries([...events, ...later].filter(e => replayCount[e.u]).map(e => [e.u, replayCount[e.u]])), teachers: sortedTeachers, handles: sortedHandles, places: nearOn ? places : undefined, langs: langNames }).replace(/</g, '\\u003c');
const library = JSON.stringify(JSON.parse(readFileSync(new URL('./library.json', import.meta.url), 'utf8'))).replace(/</g, '\\u003c');
const pageIds = new Set([...events, ...later].map(e => e.id));
writeFileSync(out('desc.json'), JSON.stringify(Object.fromEntries(Object.entries(fullDesc).filter(([id, d]) => d && pageIds.has(id)))));
// Loaded by the page only on the Replays, Ask the Expert and teacher pages.
writeFileSync(out('replays.json'), JSON.stringify(replays));
// Teachers' photo ids, newest source last. Loaded by the page only when someone looks for a teacher.
const faces = {};
for (const r of [...replays.list].reverse()) if (r.u && r.a) faces[r.u.toLowerCase()] = r.a;
for (const [u, x] of Object.entries(teacherInfo)) if (x.a) faces[u] = x.a;
for (const e of all) if (e.u && e.a) faces[e.u] = e.a;
writeFileSync(out('faces.json'), JSON.stringify(Object.fromEntries(Object.keys(sortedTeachers).filter(u => faces[u]).map(u => [u, faces[u]]))));
// Loaded by the page only when someone looks for teachers near a town.
if (nearOn) writeFileSync(out('teacher-info.json'), JSON.stringify(Object.fromEntries(Object.entries(teacherInfo).filter(([, x]) => x.p).map(([u, { p, ...x }]) => [u, x]))));
// The world map: loaded only by its own page, with only the country or US state of
// teachers who have lives coming up. Their towns are never published.
if (mapOn) {
  writeFileSync(out('map-areas.json'), JSON.stringify(toAreas(Object.fromEntries([...new Set(events.map(e => e.u))].filter(u => places[u]).map(u => [u, places[u]])))));
  for (const f of ['map.js', 'world.json']) cpSync(new URL('./' + f, import.meta.url), out(f));
}
if (nearOn) cpSync(new URL('./places/', import.meta.url), out('places/'), { recursive: true });
writeFileSync(out('index.html'), template.replace('/*__DATA__*/null', () => data).replace('/*__LIBRARY__*/[]', () => library));
// Changes once a day, so the daily commit keeps GitHub from pausing the schedule.
writeFileSync(out('last-updated.txt'), today + '\n');
console.log(`Wrote ${events.length} sessions on the page, ${all.length} in calendars, ${replays.list.length} replays (${now - replays.at < 60e3 ? 'fresh' : 'reused'}), ${Object.keys(teachers).length} teacher feeds.`);
