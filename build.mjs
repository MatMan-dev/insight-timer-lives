// Builds docs/index.html: an unofficial page listing every upcoming Insight Timer live session.
// Runs on GitHub Actions every 30 minutes. No dependencies (Node 20+).
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';

const FEED = 'https://filtering.insighttimer-api.net/api/v1/events/filter?content_langs=en&device_lang=en&limit=200&occurrence_types=future,live&type=LIVE_STREAM&offset=';
const DAYS_AHEAD = 4;
const MAX_PAGES = 4;

const UUID = /^[0-9a-f-]{8,64}$/i;
const SAFE_ID = /^[A-Za-z0-9_-]{6,200}$/;
const SAFE_USER = /^[A-Za-z0-9._-]{1,80}$/;

async function getPage(offset) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(FEED + offset, { headers: { 'accept': 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j)) throw new Error('unexpected response');
      return j;
    } catch (e) {
      console.error(`offset ${offset} attempt ${attempt}: ${e.message}`);
      if (attempt === 3) throw e;
      await new Promise(r => setTimeout(r, 5000 * attempt));
    }
  }
}

const now = Date.now();
const horizon = now + DAYS_AHEAD * 86400e3;
const raw = [];
for (let p = 0; p < MAX_PAGES; p++) {
  const page = await getPage(p * 200);
  raw.push(...page);
  const lastStart = page.length ? (((page.at(-1).item_summary?.event_summary?._next_occurrences || [])[0] || {}).start_date || {}).epoch : 0;
  if (page.length < 200 || lastStart > horizon) break;
}

const seen = new Set();
const events = [];
for (const x of raw) {
  const e = x?.item_summary?.event_summary;
  if (!e || !UUID.test(e.id || '') || seen.has(e.id)) continue;
  const o = (e._next_occurrences || [])[0] || {};
  const s = o.start_date?.epoch, end = o.end_date?.epoch;
  if (!s || s > horizon || (end && end < now)) continue;
  seen.add(e.id);
  const owner = e.owner || {};
  const still = typeof e.video_trailer_first_frame === 'string' && e.video_trailer_first_frame.startsWith('https://events.insighttimer.com/') ? e.video_trailer_first_frame : '';
  events.push({
    id: e.id,
    ti: String(e.title || '').slice(0, 200),
    d: String(e.description || '').replace(/\s+/g, ' ').trim().slice(0, 220),
    s, e: end || s + 3600e3,
    k: String(((o.broadcast_summary || {}).content_types || ['OTHER'])[0] || 'OTHER').toUpperCase(),
    n: Number(e.number_of_attendees) || 0,
    w: String(owner.name || '').slice(0, 80),
    u: SAFE_USER.test(owner.username || '') ? owner.username : '',
    a: owner.has_avatar && SAFE_ID.test(owner.id || '') ? owner.id : '',
    im: still,
  });
}
events.sort((a, b) => a.s - b.s);
if (events.length < 5) { console.error('Too few events (' + events.length + '), keeping the previous page.'); process.exit(1); }

const data = JSON.stringify({ updated: now, events }).replace(/</g, '\\u003c');
const template = readFileSync(new URL('./template.html', import.meta.url), 'utf8');
const html = template.replace('/*__DATA__*/null', () => data);
mkdirSync(new URL('./docs/', import.meta.url), { recursive: true });
writeFileSync(new URL('./docs/index.html', import.meta.url), html);
// Changes once a day, so the daily commit keeps GitHub from pausing the schedule.
writeFileSync(new URL('./docs/last-updated.txt', import.meta.url), new Date(now).toISOString().slice(0, 10) + '\n');
console.log(`Wrote ${events.length} sessions.`);
