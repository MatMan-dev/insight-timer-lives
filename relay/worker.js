// Cloudflare Worker: tells the page which Insight Timer lives are on right now.
// The page can't ask Insight Timer directly (the browser blocks it), so this relays the
// same public feed the page is built from and returns only what's live.
// Answers are cached for 60 seconds, so Insight Timer gets at most a few requests a minute
// however many people have the page open.
import { DurableObject } from 'cloudflare:workers';
import NOW_PAGE from './now.html';

const LANGS = ['en', 'es', 'pt', 'de', 'fr', 'it', 'nl', 'ru', 'pl', 'sv', 'hi', 'ja', 'zh'];
const FEED = l => `https://filtering.insighttimer-api.net/api/v1/events/filter?content_langs=${l}&device_lang=${l}&limit=200&occurrence_types=live&type=LIVE_STREAM&offset=0`;
const ALLOWED = 'https://matman-dev.github.io';
const UUID = /^[0-9a-f-]{8,64}$/i;

// "On the page now": each open page sends a random number with its live check. The number is made fresh on
// every page load and never saved in the browser, so it says nothing about who someone is. See relay/README.md.
const PAGE_ID = /^[0-9a-f]{16}$/;
const HERE_FOR = 150e3;   // pages check in every minute; after missing two, count them as gone
const MOST = 1000;        // most pages counted at once, in case someone sends junk
// Fingerprint (SHA-256) of the private key for /now. The key itself is long and random and isn't in this repo.
const NOW_KEY_HASH = 'af8b81c88c4393fad9126da71af7e693e4ce103c3708cd026ae5e2b89c1b0741';

// GitHub's own schedule for the page rebuild often runs hours late, so Cloudflare's cron
// (set in wrangler.toml) asks GitHub to rebuild every 30 minutes. Needs a GH_TOKEN secret.
const REBUILD = 'https://api.github.com/repos/MatMan-dev/insight-timer-lives/actions/workflows/update.yml/dispatches';

// One shared counter. Check-ins go in its small database because Cloudflare clears its memory whenever
// it's idle for a few seconds. Old ones are deleted within minutes, so no visit history builds up here.
export class Visitors extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS pages (id TEXT PRIMARY KEY, at INTEGER NOT NULL, country TEXT NOT NULL) WITHOUT ROWID');
  }

  async checkIn(id, country) {
    const { n } = this.sql.exec('SELECT COUNT(*) AS n FROM pages WHERE id <> ?', id).one();
    if (n >= MOST) return;
    this.sql.exec('INSERT OR REPLACE INTO pages (id, at, country) VALUES (?, ?, ?)', id, Date.now(), country);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + HERE_FOR);
  }

  // Clears out pages that have gone, and comes back later while any are left.
  async alarm() {
    this.sql.exec('DELETE FROM pages WHERE at < ?', Date.now() - HERE_FOR);
    if (this.sql.exec('SELECT COUNT(*) AS n FROM pages').one().n) await this.ctx.storage.setAlarm(Date.now() + HERE_FOR);
  }

  now() {
    const rows = this.sql.exec('SELECT country, COUNT(*) AS n FROM pages WHERE at >= ? GROUP BY country', Date.now() - HERE_FOR).toArray();
    return { total: rows.reduce((t, r) => t + r.n, 0), countries: Object.fromEntries(rows.map(r => [r.country, r.n])) };
  }
}

const visitors = env => env.VISITORS.get(env.VISITORS.idFromName('site'));

async function checkIn(env, id, country) {
  try { await visitors(env).checkIn(id, country); } catch (err) { console.log('Visitor count failed', String(err)); }
}

async function keyIsRight(request) {
  const key = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('') === NOW_KEY_HASH;
}

const PRIVATE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' };

export default {
  async scheduled(event, env, ctx) {
    if (!env.GH_TOKEN) return;
    const r = await fetch(REBUILD, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GH_TOKEN}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'insight-timer-lives-worker',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    if (!r.ok) console.log('Rebuild request failed', r.status, await r.text());
  },

  async fetch(request, env, ctx) {
    const cors = { 'access-control-allow-origin': ALLOWED, 'vary': 'origin' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'access-control-allow-methods': 'GET' } });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    // The owner's private count. The page is just a shell; the numbers need the key.
    const url = new URL(request.url);
    if (url.pathname === '/now') return new Response(NOW_PAGE, { headers: { ...PRIVATE, 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname === '/now.json') {
      if (!await keyIsRight(request)) return new Response('Not allowed', { status: 403, headers: PRIVATE });
      try {
        return Response.json(await visitors(env).now(), { headers: PRIVATE });
      } catch (err) {
        return new Response('Count unavailable', { status: 503, headers: PRIVATE });
      }
    }

    // Counted in the background, so a problem here can't slow or break the live check.
    const id = url.searchParams.get('p') || '';
    if (PAGE_ID.test(id)) ctx.waitUntil(checkIn(env, id, request.cf?.country || 'XX'));

    const cache = caches.default;
    const key = new Request(new URL('/live', request.url).toString());
    const hit = await cache.match(key);
    if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), ...cors } });

    const live = {};
    let enOk = false;
    await Promise.all(LANGS.map(async l => {
      try {
        const r = await fetch(FEED(l), { headers: { accept: 'application/json' } });
        if (!r.ok) return;
        const j = await r.json();
        if (!Array.isArray(j)) return;
        if (l === 'en') enOk = true;
        for (const x of j) {
          const e = x?.item_summary?.event_summary;
          if (!e || !UUID.test(e.id || '')) continue;
          // The feed only lists live sessions here (it stopped marking has_started/has_ended in Dec 2026).
          // The first occurrence is the one on now; skip anything not due within 15 minutes, just in case.
          const s = (e._next_occurrences || [])[0]?.start_date?.epoch;
          if (s && s <= Date.now() + 15 * 60e3) live[e.id] = s;
        }
      } catch (err) { /* one language failing shouldn't stop the rest */ }
    }));
    // Without English (most sessions) the answer would wrongly mark lives as ended, so the page
    // falls back to its schedule instead.
    if (!enOk) return new Response(JSON.stringify({ error: 'feed unavailable' }), { status: 502, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });

    const res = new Response(JSON.stringify({ t: Date.now(), live }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
    });
    ctx.waitUntil(cache.put(key, res.clone()));
    return new Response(res.body, { headers: { ...Object.fromEntries(res.headers), ...cors } });
  },
};
