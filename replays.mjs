// Replays from every teacher, for the Replays page, the Ask the Expert page and each teacher's page.
// Teachers have 30 days after a live to publish its replay, and it stays up until they take it down, so twice a day
// only the last RECENT days are asked for again. Once a week the whole list is, to drop ones taken down since.
const REFRESH = 12 * 3600e3, FULL = 7 * 86400e3, RECENT = 40 * 86400e3;
const MAX_PAGES = 200;
const UUID = /^[0-9a-f-]{8,64}$/i;
const SAFE_ID = /^[A-Za-z0-9_-]{6,200}$/;
const SAFE_USER = /^[A-Za-z0-9._-]{1,80}$/;

// One replay in the short form the page uses, or null. `im` is the end of the picture's address: 'v1' or 'v2r'.
export function toReplay(x) {
  const e = x?.item_summary?.event_summary, o = (e?._next_occurrences || [])[0];
  const s = o?.start_date?.epoch, end = o?.end_date?.epoch;
  if (!e || !UUID.test(e.id || '') || !e.is_replayable || !s) return null;
  const owner = e.owner || {}, b = o.broadcast_summary || {};
  const still = String(e.video_trailer_first_frame || '').match(/\/still_images\/trailer\/(v\d{1,3})\/(r?)original\.jpeg$/);
  const lang = e.lang?.iso_639_1;
  return {
    id: e.id, ti: String(e.title || '').slice(0, 200), s, m: end > s ? Math.round((end - s) / 60e3) : undefined,
    k: String((b.content_types || [])[0] || b.content_type || 'OTHER').toUpperCase(),
    w: String(owner.name || '').slice(0, 80), u: SAFE_USER.test(owner.username || '') ? owner.username : '',
    a: owner.has_avatar && SAFE_ID.test(owner.id || '') ? owner.id : undefined,
    im: still ? still[1] + still[2] : undefined,
    p: e.is_premium_replay ? 1 : undefined,   // needs Insight Timer's paid Plus plan
    x: e.is_ask_the_expert ? 1 : undefined,
    lg: lang && lang !== 'en' ? String(lang).slice(0, 5) : undefined,
  };
}

// getPage(offset) gives one page of 200 from the feed, oldest first. Returns {at, list} with the newest first.
export async function getReplays(getPage, publishedUrl, now) {
  let old = null;
  try {
    const r = await fetch(publishedUrl + '?' + now), j = r.ok ? await r.json() : null;
    if (Array.isArray(j?.list) && j.list.length) old = j;
  } catch (e) { console.error('published replays not read: ' + e.message); }
  if (old && now - old.at < REFRESH) return old;
  const full = !old || now - (old.full || 0) >= FULL;
  try {
    // The feed is in date order, so skip the older ones we have, less a page in case some were taken down.
    const from = full ? 0 : Math.max(0, old.list.filter(r => r.s < now - RECENT).length - 200);
    const found = new Map();
    let first = Infinity;
    for (let p = 0; p < MAX_PAGES; p++) {
      const page = await getPage(from + p * 200);
      for (const x of page) { const r = toReplay(x); if (r) { found.set(r.id, r); first = Math.min(first, r.s); } }
      if (page.length < 200) break;
    }
    if (!found.size) throw new Error('none in the feed');
    if (!full) for (const r of old.list) if (r.s < first && !found.has(r.id)) found.set(r.id, r);
    return { at: now, full: full ? now : old.full, list: [...found.values()].sort((a, b) => b.s - a.s) };
  } catch (e) {
    console.error('replays not refreshed, keeping the last list: ' + e.message);
    return old || { at: 0, list: [] };
  }
}
