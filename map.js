// The world map page (?view=map): a dot for each town whose teachers have lives coming up, and the lives nearest the
// visitor. template.html loads this only when that page is opened, and it uses that page's own helpers ($, link, card,
// current, status, townForm, km, far, here, setHere, getJson).
const WORLD = 20000;      // the width world.json was drawn at
const LEFT = -169;        // and the longitude of its left edge (see scripts/make-world.mjs)
const MAX_ZOOM = 24;
const FIRST = 12;         // cards shown before "Show more"
let mapRefresh = null;    // the page's every-minute refresh calls this

function mapPage() {
  const wrap = $('section', 'world'), view = $('div', 'mapview'), canvas = $('canvas'), dots = $('div', 'dots');
  const tools = $('div', 'row maptools'), finder = $('div', 'mapfind'), results = $('section', 'mapresults');
  canvas.setAttribute('aria-hidden', 'true');
  view.setAttribute('role', 'group'); view.setAttribute('aria-label', 'World map of live sessions');
  const zoomer = (text, name, by) => { const b = $('button', '', text); b.type = 'button'; b.setAttribute('aria-label', name); b.onclick = () => glide(cx, cy, zoom * by); return b; };
  const zooms = $('div', 'zooms'); zooms.append(zoomer('+', 'Zoom in', 2), zoomer('−', 'Zoom out', .5));
  view.append(canvas, dots, zooms);
  wrap.append(tools, finder, view, results);
  libPage.append(wrap);

  // ---- What's on, and where ----
  let PLACE = {}, spots = [], unplaced = 0;
  let mode = P.has('near') ? 'near' : 'view';   // 'view': lives in the part of the map on screen; 'near': closest first; 'spot': one dot
  let picked = null, liveOnly = false, shown = FIRST;
  const flat = (lat, lon) => [((lon - LEFT + 360) % 360) / 360, .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
  const spotOf = h => { const [x, y] = flat(h.lat, h.lon); return {x, y}; };
  const isLive = (e, now) => { const st = status(e, now); return st ? st === 'live' : e.s <= now; };
  function gather() {
    const now = Date.now(), by = new Map(); unplaced = 0;
    for (const e of current(now)) {
      if (status(e, now) === 'ended') continue;
      const live = isLive(e, now);
      if (liveOnly && !live) continue;
      const p = PLACE[e.u];
      if (!p) { unplaced++; continue; }
      const key = p[1] + ',' + p[2];
      if (!by.has(key)) { const [x, y] = flat(p[1], p[2]); by.set(key, {key, town: p[0], lat: p[1], lon: p[2], x, y, events: [], live: 0}); }
      const s = by.get(key); s.events.push(e); if (live) s.live++;
    }
    spots = [...by.values()].sort((a, b) => b.events.length - a.events.length || (a.key < b.key ? -1 : 1));
  }

  // ---- The map ----
  let W = 0, H = 0, cx = .5, cy = .4, zoom = 1, land = null, borders = null, moving = 0;
  const scale = () => W * zoom;                                  // pixels across the whole world
  const at = p => [(p.x - cx) * scale() + W / 2, (p.y - cy) * scale() + H / 2];
  const TOP = .12, BOTTOM = .7;                                  // the Arctic, and just below New Zealand
  function hold() {                                              // keep the map filling its frame
    zoom = Math.max(1, Math.min(MAX_ZOOM, zoom));
    const hx = .5 / zoom, hy = H / 2 / scale();
    cx = Math.max(hx, Math.min(1 - hx, cx));
    cy = BOTTOM - TOP < 2 * hy ? (TOP + BOTTOM) / 2 : Math.max(TOP + hy, Math.min(BOTTOM - hy, cy));
  }
  function paint() {
    const r = Math.min(2, devicePixelRatio || 1), c = canvas.getContext('2d'), k = scale() / WORLD;
    if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) { canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#d5e4e3'; c.fillRect(0, 0, canvas.width, canvas.height);
    if (!land) return;
    c.setTransform(k * r, 0, 0, k * r, (W / 2 - cx * scale()) * r, (H / 2 - cy * scale()) * r);
    c.fillStyle = '#fbf9f5'; c.fill(land);
    c.lineJoin = 'round'; c.strokeStyle = '#a9c3be'; c.lineWidth = .8 / k; c.stroke(land);
    c.strokeStyle = '#d9d3c9'; c.stroke(borders);
  }
  // Towns too close together to tap separately share one dot, which opens up when the map zooms in.
  function groups() {
    const out = [], reach = 34;
    for (const s of spots) {
      const [x, y] = at(s);
      const g = out.find(o => Math.hypot(o.x - x, o.y - y) < reach);
      if (g) { g.spots.push(s); g.n += s.events.length; g.live += s.live; } else out.push({x, y, lead: s, spots: [s], n: s.events.length, live: s.live});
    }
    return out;
  }
  const nodes = new Map();
  const lives = n => n + (n === 1 ? ' live' : ' lives');
  function place() {
    const gs = groups(), used = new Set(), labels = [];
    if (here && zoom >= 1.5) { const [x, y] = at(spotOf(here)); labels.push([x - 20, y - 36, x + 20, y + 10]); }
    for (const g of gs) {
      if (g.x < -30 || g.y < -30 || g.x > W + 30 || g.y > H + 30) continue;
      used.add(g.lead.key);
      let b = nodes.get(g.lead.key);
      if (!b) { b = $('button', 'dot'); b.type = 'button'; b.append($('i'), $('em')); nodes.set(g.lead.key, b); dots.append(b); }
      const size = g.n === 1 ? 18 : Math.min(42, 21 + Math.sqrt(g.n) * 3.2), others = g.spots.length - 1;
      b.style.transform = `translate(${g.x.toFixed(1)}px,${g.y.toFixed(1)}px)`;
      b.firstChild.style.cssText = `width:${size}px;height:${size}px`;
      b.firstChild.textContent = g.n > 1 ? g.n : '';
      b.className = 'dot' + (g.live === g.n ? ' on' : g.live ? ' some' : '') + (mode === 'spot' && g.spots.some(s => picked.has(s.key)) ? ' picked' : '');
      const name = g.lead.town.split(',')[0] + (others ? ' +' + others : '');
      b.setAttribute('aria-label', g.lead.town + (others ? ' and ' + others + (others === 1 ? ' more town' : ' more towns') : '') + ': ' + lives(g.n) + (g.live ? ', ' + g.live + ' on now' : ''));
      b.title = b.getAttribute('aria-label');
      b.onclick = () => open(g);
      // A town's name shows once there's room for it.
      const half = name.length * 3.6 + 4, box = [g.x - half, g.y + size / 2, g.x + half, g.y + size / 2 + 17];
      const clear = zoom > 2.5 && box[0] > 0 && box[2] < W && !labels.some(l => l[0] < box[2] && l[2] > box[0] && l[1] < box[3] && l[3] > box[1])
        && !gs.some(o => o !== g && o.x > box[0] - 14 && o.x < box[2] + 14 && o.y > box[1] - 12 && o.y < box[3] + 12);
      b.lastChild.textContent = clear ? name : ''; b.lastChild.style.top = size / 2 + 1 + 'px';
      if (clear) labels.push(box);
    }
    for (const [k, b] of nodes) if (!used.has(k)) { b.remove(); nodes.delete(k); }
    you.hidden = !here || zoom < 1.5;   // on the whole world it would only cover the dots
    if (here) { const q = at(spotOf(here)); you.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; }
  }
  const you = $('div', 'you'); you.append($('span', '', 'You')); you.hidden = true; dots.append(you);
  function draw() { hold(); paint(); place(); zooms.firstChild.disabled = zoom >= MAX_ZOOM; zooms.lastChild.disabled = zoom <= 1; view.classList.toggle('zoomed', zoom > 1.01); }
  let queued = 0;
  const later = () => { queued ||= requestAnimationFrame(() => { queued = 0; draw(); }); };
  let settle = 0;
  const moved = () => { clearTimeout(settle); settle = setTimeout(() => { if (mode === 'view') { shown = FIRST; listUp(); } }, 180); };
  function glide(x, y, z) {
    cancelAnimationFrame(moving);
    const from = [cx, cy, Math.log(zoom)], to = [x, y, Math.log(Math.max(1, Math.min(MAX_ZOOM, z)))];
    if (mode === 'spot') mode = 'view';
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { cx = x; cy = y; zoom = Math.exp(to[2]); draw(); moved(); return; }
    let t0 = 0;
    const step = t => {
      t0 ||= t; const p = Math.min(1, (t - t0) / 450), k = 1 - (1 - p) ** 3, z0 = Math.exp(from[2]), z1 = Math.exp(to[2]);
      zoom = Math.exp(from[2] + (to[2] - from[2]) * k);
      // Move across in step with the zoom, so the place being opened stays in view.
      const m = Math.abs(z1 - z0) < 1e-6 ? k : (1 / z0 - 1 / zoom) / (1 / z0 - 1 / z1);
      cx = from[0] + (to[0] - from[0]) * m; cy = from[1] + (to[1] - from[1]) * m;
      draw(); if (p < 1) moving = requestAnimationFrame(step); else moved();
    };
    moving = requestAnimationFrame(step);
  }
  function fit(points, closest) {
    const xs = points.map(p => p.x), ys = points.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    glide((x0 + x1) / 2, (y0 + y1) / 2, Math.min(closest, .72 / Math.max(x1 - x0, 1e-6), .66 * H / W / Math.max(y1 - y0, 1e-6)));
  }
  function open(g) {
    const spread = Math.max(...g.spots.map(s => Math.hypot(s.x - g.lead.x, s.y - g.lead.y))) * W * MAX_ZOOM;
    if (g.spots.length > 1 && spread > 40 && zoom < MAX_ZOOM * .95) { mode = 'view'; fit(g.spots, MAX_ZOOM); return; }
    mode = 'spot'; picked = new Set(g.spots.map(s => s.key)); shown = FIRST; draw(); listUp();
  }

  // Dragging and pinching. While the whole world shows, one finger still scrolls the page up and down.
  const fingers = new Map(); let dragged = false, pinch = null;
  view.addEventListener('pointerdown', e => {
    if (e.target.closest('.zooms')) return;
    cancelAnimationFrame(moving); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) dragged = false;
    pinch = null;
  });
  addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId); if (!was) return;
    if (!dragged && fingers.size === 1 && Math.hypot(e.clientX - was[0], e.clientY - was[1]) < 5) return;
    if (!dragged) { dragged = true; if (mode === 'spot') mode = 'view'; }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) { cx -= (e.clientX - was[0]) / scale(); cy -= (e.clientY - was[1]) / scale(); }
    else {
      const [a, b] = [...fingers.values()], r = view.getBoundingClientRect();
      const now = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2 - r.left, y: (a[1] + b[1]) / 2 - r.top};
      if (pinch) { cx -= (now.x - pinch.x) / scale(); cy -= (now.y - pinch.y) / scale(); zoomAt(now.x, now.y, now.d / Math.max(1, pinch.d)); }
      pinch = now;
    }
    later();
  });
  const lift = e => { if (fingers.delete(e.pointerId)) { pinch = null; if (dragged) moved(); } };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  view.addEventListener('click', e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  view.addEventListener('dblclick', e => { if (e.target !== canvas) return; const r = view.getBoundingClientRect(), x = (e.clientX - r.left - W / 2) / scale() + cx, y = (e.clientY - r.top - H / 2) / scale() + cy; glide(x, y, zoom * 2.5); });
  function zoomAt(px, py, by) {
    const z = Math.max(1, Math.min(MAX_ZOOM, zoom * by)), dx = (px - W / 2) / W, dy = (py - H / 2) / W;
    cx += dx / zoom - dx / z; cy += dy / zoom - dy / z; zoom = z;
  }
  // A plain scroll wheel scrolls the page; a trackpad pinch (or Ctrl and the wheel) zooms the map.
  view.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); if (mode === 'spot') mode = 'view';
    const r = view.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * .01)); later(); moved();
  }, {passive: false});
  const measure = () => { const w = view.clientWidth, h = view.clientHeight; if (w && (w !== W || h !== H)) { W = w; H = h; draw(); } };
  measure(); new ResizeObserver(measure).observe(view);

  // ---- The buttons above the map ----
  const near = $('button', 'go', 'Nearest to me'), chips = $('div', 'row');
  near.type = 'button';
  near.onclick = () => here ? showNear() : askTown();
  const pickLive = [['All lives', false], ['On now', true]].map(([t, v]) => { const b = $('button', 'chip', t); b.type = 'button'; b.onclick = () => { liveOnly = v; shown = FIRST; gather(); if (mode === 'spot') mode = 'view'; draw(); listUp(); }; return [b, v]; });
  chips.append(...pickLive.map(([b]) => b)); tools.append(near, chips);
  function askTown() {
    const f = townForm(h => { setHere(h); finder.textContent = ''; showNear(); });
    finder.textContent = ''; finder.append(f.box);
    // One tap is enough for anyone whose browser knows where they are; the town box is there for everyone else.
    const b = f.box.querySelector('.go.alt');
    if (b) b.click(); else f.focus();
  }
  function showNear() {
    mode = 'near'; shown = FIRST; listUp();
    const close = [...spots].sort((a, b) => km(a.lat, a.lon) - km(b.lat, b.lon)).slice(0, 5);
    fit([spotOf(here), ...close], 12);
  }

  // ---- The lives under the map ----
  function townLine(s, more) {
    const m = $('div', 'meta town1', s.town);
    if (mode === 'near') m.append($('b', '', far(km(s.lat, s.lon))));
    if (more) m.append(more);
    return m;
  }
  function listUp() {
    const now = Date.now(); let rows = [], title = '', note = '';
    const inView = s => { const [x, y] = at(s); return x >= 0 && y >= 0 && x <= W && y <= H; };
    const soonest = (a, b) => isLive(b.e, now) - isLive(a.e, now) || a.e.s - b.e.s;
    if (mode === 'near' && here) {
      // One card for each teacher, so somebody with a busy week doesn't fill the list.
      const me = here.n === 'My area' ? 'you' : here.n.split(',')[0];
      title = 'Lives nearest to ' + me;
      for (const s of spots) {
        const by = new Map(); s.events.forEach(e => by.set(e.u, [...(by.get(e.u) || []), e]));
        for (const es of by.values()) { es.sort((a, b) => soonest({e: a}, {e: b})); rows.push({s, e: es[0], more: es.length - 1, d: km(s.lat, s.lon)}); }
      }
      rows.sort((a, b) => a.d - b.d || soonest(a, b));
      note = 'Closest teacher first, with their next live.';
    } else {
      const from = mode === 'spot' ? spots.filter(s => picked.has(s.key)) : spots.filter(inView);
      rows = from.flatMap(s => s.events.map(e => ({s, e}))).sort(soonest);
      const what = lives(rows.length) + (liveOnly ? ' on now' : '');
      title = mode === 'spot' ? (from[0] ? from[0].town + (from.length > 1 ? ' and nearby' : '') : 'Nothing here now') : zoom > 1.01 ? what + ' in this part of the map' : what + ' from ' + spots.length + (spots.length === 1 ? ' town' : ' towns');
    }
    pickLive.forEach(([b, v]) => { b.classList.toggle('on', v === liveOnly); b.setAttribute('aria-pressed', v === liveOnly); });
    results.textContent = '';
    const head = $('div', 'maphead'), h = $('h2', '', title); h.setAttribute('role', 'status'); head.append(h);
    const act = (text, go) => { const b = $('button', 'more', text); b.type = 'button'; b.onclick = go; head.append(b); };
    if (mode === 'near') act('Change town', () => { setHere(null); mode = 'view'; draw(); listUp(); askTown(); });
    if (mode !== 'view' || zoom > 1.01) act('Whole world', () => { mode = 'view'; glide(.5, .4, 1); });
    results.append(head);
    if (note && rows.length) results.append($('p', 'hint', note));
    if (rows.length) {
      const g = $('div', 'grid');
      rows.slice(0, shown).forEach(({s, e, more}) => {
        const live = isLive(e, now), c = card(e, live, status(e, now), true);
        c.querySelector('.who').after(townLine(s, more ? link('', '?teacher=' + encodeURIComponent(e.u), more + (more === 1 ? ' more live' : ' more lives')) : null));
        g.append(c);
      });
      results.append(g);
    } else results.append($('p', 'empty', liveOnly ? 'No lives on now here. Tap “All lives” to see what’s coming up.' : 'No lives here in the next few days. Zoom out to see more.'));
    if (rows.length > shown) { const b = $('button', 'go alt', 'Show more'); b.type = 'button'; b.onclick = () => { const n = shown; shown += 24; listUp(); results.querySelectorAll('.card .main')[n]?.focus({preventScroll: true}); }; results.append(b); }
    if (unplaced) {
      const p = $('p', 'hint', 'Not on the map: ' + lives(unplaced) + (liveOnly ? ' on now' : '') + ' from teachers whose profile doesn’t name a town. ');
      p.append(link('', location.pathname, 'See every live session')); results.append(p);
    }
  }

  mapRefresh = () => { gather(); draw(); if (!results.contains(document.activeElement)) listUp(); };
  Promise.all([getJson('map-places.json'), getJson('world.json')]).then(([p, w]) => {
    PLACE = p; land = new Path2D(w.land); borders = new Path2D(w.borders);
    gather(); draw();
    if (mode === 'near') { if (here) showNear(); else { mode = 'view'; listUp(); askTown(); } } else listUp();
  }).catch(() => { results.append($('p', 'empty', 'The map didn’t load. Check your connection and try again.')); });
}
