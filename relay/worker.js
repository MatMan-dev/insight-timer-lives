// Cloudflare Worker: tells the page which Insight Timer lives are on right now.
// The page can't ask Insight Timer directly (the browser blocks it), so this relays the
// same public feed the page is built from and returns only what's live.
// Answers are cached for 60 seconds, so Insight Timer gets at most a few requests a minute
// however many people have the page open.
const LANGS = ['en', 'es', 'pt', 'de', 'fr', 'it', 'nl', 'ru', 'pl', 'sv', 'hi', 'ja', 'zh'];
const FEED = l => `https://filtering.insighttimer-api.net/api/v1/events/filter?content_langs=${l}&device_lang=${l}&limit=200&occurrence_types=live&type=LIVE_STREAM&offset=0`;
const ALLOWED = 'https://matman-dev.github.io';
const UUID = /^[0-9a-f-]{8,64}$/i;

// GitHub's own schedule for the page rebuild often runs hours late, so Cloudflare's cron
// (set in wrangler.toml) asks GitHub to rebuild every 30 minutes. Needs a GH_TOKEN secret.
const REBUILD = 'https://api.github.com/repos/MatMan-dev/insight-timer-lives/actions/workflows/update.yml/dispatches';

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
