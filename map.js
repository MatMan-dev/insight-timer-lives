// The world map page (?view=map): a dot for each country, or US state, whose teachers have lives coming up. It never
// shows anyone's town (see areas.mjs). template.html loads this only when that page is opened, and it uses that page's
// own helpers ($, link, card, current, status, getJson).
const WORLD = 20000;      // the width world.json was drawn at
const LEFT = -169;        // and the longitude of its left edge (see scripts/make-world.mjs)
const MAX_ZOOM = 14;
const FIRST = 8;          // cards shown before "Show more"
let mapRefresh = null;    // the page's every-minute refresh calls this

function mapPage() {
  const view = $('div', 'mapview'), canvas = $('canvas'), dots = $('div', 'dots'), results = $('section', 'mapresults');
  canvas.setAttribute('aria-hidden', 'true');
  view.setAttribute('role', 'group'); view.setAttribute('aria-label', 'World map of live sessions');
  const button = (cls, text, name, go) => { const b = $('button', cls, text); b.type = 'button'; b.setAttribute('aria-label', name); b.onclick = go; return b; };
  const zooms = $('div', 'zooms'), nearer = button('', '+', 'Zoom in', () => glide(cx, cy, zoom * 2)), wider = button('', '−', 'Zoom out', () => glide(cx, cy, zoom / 2));
  const whole = button('whole', '‹ World', 'Back to the whole world', () => { picked = null; list(); glide(.5, .4, 1); });
  const key = $('div', 'mapkey'); key.append($('span', 'now', 'Live now'), $('span', '', 'Coming up'));
  zooms.append(nearer, wider); view.append(canvas, dots, key, whole, zooms);
  libPage.append(view, results);

  // ---- What's on, and where ----
  let DATA_AT = {areas: {}, at: {}}, spots = [], picked = null, shown = FIRST;   // picked: the areas chosen, or null
  const flat = (lat, lon) => [((lon - LEFT + 360) % 360) / 360, .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
  const isLive = (e, now) => { const st = status(e, now); return st ? st === 'live' : e.s <= now; };
  const soonest = now => (a, b) => isLive(b, now) - isLive(a, now) || a.s - b.s;
  const inUSA = s => s.key.startsWith('US-');
  function gather() {
    const now = Date.now(), by = new Map();
    for (const e of current(now)) {
      const k = DATA_AT.at[e.u], a = DATA_AT.areas[k];
      if (!a || status(e, now) === 'ended') continue;
      if (!by.has(k)) { const [x, y] = flat(a[1], a[2]); by.set(k, {key: k, name: a[0], x, y, events: [], live: 0}); }
      const s = by.get(k); s.events.push(e); if (isLive(e, now)) s.live++;
    }
    spots = [...by.values()].sort((a, b) => b.events.length - a.events.length || (a.key < b.key ? -1 : 1));
  }

  // ---- The map ----
  let W = 0, H = 0, cx = .5, cy = .4, zoom = 1, land = null, borders = null, moving = 0;
  const TOP = .13, BOTTOM = .69;                                 // the Arctic, and just below New Zealand
  const scale = () => W * zoom;                                  // pixels across the whole world
  const at = p => [(p.x - cx) * scale() + W / 2, (p.y - cy) * scale() + H / 2];
  function hold() {                                              // keep the map filling its frame
    zoom = Math.max(1, Math.min(MAX_ZOOM, zoom));
    const hx = .5 / zoom, hy = H / 2 / scale();
    cx = Math.max(hx, Math.min(1 - hx, cx));
    cy = BOTTOM - TOP < 2 * hy ? (TOP + BOTTOM) / 2 : Math.max(TOP + hy, Math.min(BOTTOM - hy, cy));
  }
  function paint() {
    const r = Math.min(2, devicePixelRatio || 1), c = canvas.getContext('2d'), k = scale() / WORLD;
    if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) { canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    if (!land) return;
    c.setTransform(k * r, 0, 0, k * r, (W / 2 - cx * scale()) * r, (H / 2 - cy * scale()) * r);
    c.fillStyle = '#3d6b5e'; c.fill(land);
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(18,42,36,.55)'; c.lineWidth = .8 / k; c.stroke(borders);
  }
  // Areas too close together to tap separately share one dot, which opens up when the map zooms in.
  function groups() {
    const out = [];
    for (const s of spots) {
      const [x, y] = at(s), g = out.find(o => Math.hypot(o.x - x, o.y - y) < 30);
      if (g) { g.spots.push(s); g.n += s.events.length; g.live += s.live; } else out.push({x, y, lead: s, spots: [s], n: s.events.length, live: s.live});
    }
    return out;
  }
  const nodes = new Map();
  const lives = n => n + (n === 1 ? ' live' : ' lives');
  const sizeOf = g => Math.min(26, 9 + Math.sqrt(g.n) * 2);
  function place() {
    const gs = groups(), used = new Set(), labels = []; let usa = false;
    for (const g of gs) {
      if (g.x < -30 || g.y < -30 || g.x > W + 30 || g.y > H + 30) continue;
      used.add(g.lead.key);
      let b = nodes.get(g.lead.key);
      if (!b) { b = $('button', 'dot'); b.type = 'button'; b.append($('i'), $('em')); nodes.set(g.lead.key, b); dots.append(b); }
      const size = sizeOf(g), others = g.spots.length - 1;
      b.style.transform = `translate(${g.x.toFixed(1)}px,${g.y.toFixed(1)}px)`;
      b.firstChild.style.cssText = `width:${size}px;height:${size}px`;
      b.className = 'dot' + (g.live ? ' on' : '') + (picked && g.spots.some(s => picked.has(s.key)) ? ' picked' : '');
      b.setAttribute('aria-label', g.lead.name + (others ? ' and ' + others + ' more' : '') + ': ' + lives(g.n) + (g.live ? ', ' + g.live + ' on now' : ''));
      b.onclick = () => open(g);
      // Name a dot when it stands for one place and there's room.
      const name = !others ? g.lead.name.replace(', USA', '') : !usa && g.spots.every(inUSA) && zoom < 2 ? 'USA' : '';
      const half = name.length * 3.7 + 4, box = [g.x - half, g.y + size / 2, g.x + half, g.y + size / 2 + 18];
      const clear = name && box[0] > 0 && box[2] < W && !labels.some(l => l[0] < box[2] && l[2] > box[0] && l[1] < box[3] && l[3] > box[1])
        && !gs.some(o => { const p = sizeOf(o) / 2 + 2; return o !== g && o.x > box[0] - p && o.x < box[2] + p && o.y > box[1] - p && o.y < box[3] + p; });
      b.lastChild.textContent = clear ? name : ''; b.lastChild.style.top = 24 + size / 2 + 'px';
      if (clear) { labels.push(box); usa ||= name === 'USA'; }
    }
    for (const [k, b] of nodes) if (!used.has(k)) { b.remove(); nodes.delete(k); }
  }
  function draw() { hold(); paint(); place(); nearer.disabled = zoom >= MAX_ZOOM; wider.disabled = zoom <= 1; view.classList.toggle('zoomed', zoom > 1.01); whole.hidden = zoom <= 1.01 && !picked; key.hidden = zoom > 1.01; }
  let queued = 0;
  const later = () => { queued ||= requestAnimationFrame(() => { queued = 0; draw(); }); };
  function glide(x, y, z) {
    cancelAnimationFrame(moving);
    const from = [cx, cy, Math.log(zoom)], to = [x, y, Math.log(Math.max(1, Math.min(MAX_ZOOM, z)))];
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { cx = x; cy = y; zoom = Math.exp(to[2]); draw(); return; }
    let t0 = 0;
    const step = t => {
      t0 ||= t; const p = Math.min(1, (t - t0) / 700), k = 1 - (1 - p) ** 4, z0 = Math.exp(from[2]), z1 = Math.exp(to[2]);
      zoom = Math.exp(from[2] + (to[2] - from[2]) * k);
      // Move across in step with the zoom, so the place being opened stays in view.
      const m = Math.abs(z1 - z0) < 1e-6 ? k : (1 / z0 - 1 / zoom) / (1 / z0 - 1 / z1);
      cx = from[0] + (to[0] - from[0]) * m; cy = from[1] + (to[1] - from[1]) * m;
      draw(); if (p < 1) moving = requestAnimationFrame(step);
    };
    moving = requestAnimationFrame(step);
  }
  function open(g) {
    const xs = g.spots.map(s => s.x), ys = g.spots.map(s => s.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    picked = new Set(g.spots.map(s => s.key)); shown = FIRST; list();
    if (g.spots.length > 1) glide((x0 + x1) / 2, (y0 + y1) / 2, Math.min(MAX_ZOOM, .7 / Math.max(x1 - x0, 1e-6), .6 * H / W / Math.max(y1 - y0, 1e-6)));
    else glide(g.lead.x, g.lead.y, Math.max(zoom, 4));
  }

  // Dragging and pinching. While the whole world shows, one finger still scrolls the page up and down.
  const fingers = new Map(); let dragged = false, pinch = null;
  view.addEventListener('pointerdown', e => {
    if (e.target.closest('.zooms,.whole')) return;
    cancelAnimationFrame(moving); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) dragged = false;
    pinch = null;
  });
  addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId); if (!was) return;
    if (!dragged && fingers.size === 1 && Math.hypot(e.clientX - was[0], e.clientY - was[1]) < 5) return;
    dragged = true; fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 1) { cx -= (e.clientX - was[0]) / scale(); cy -= (e.clientY - was[1]) / scale(); }
    else {
      const [a, b] = [...fingers.values()], r = view.getBoundingClientRect();
      const now = {d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2 - r.left, y: (a[1] + b[1]) / 2 - r.top};
      if (pinch) { cx -= (now.x - pinch.x) / scale(); cy -= (now.y - pinch.y) / scale(); zoomAt(now.x, now.y, now.d / Math.max(1, pinch.d)); }
      pinch = now;
    }
    later();
  });
  const lift = e => { if (fingers.delete(e.pointerId)) pinch = null; };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  view.addEventListener('click', e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  function zoomAt(px, py, by) {
    const z = Math.max(1, Math.min(MAX_ZOOM, zoom * by)), dx = (px - W / 2) / W, dy = (py - H / 2) / W;
    cx += dx / zoom - dx / z; cy += dy / zoom - dy / z; zoom = z;
  }
  // A plain scroll wheel scrolls the page; a trackpad pinch (or Ctrl and the wheel) zooms the map.
  view.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); const r = view.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * .01)); later();
  }, {passive: false});
  const measure = () => { const w = view.clientWidth, h = view.clientHeight; if (w && (w !== W || h !== H)) { W = w; H = h; draw(); } };
  measure(); new ResizeObserver(measure).observe(view);

  // ---- The lives under the map ----
  function list() {
    const now = Date.now(), from = picked ? spots.filter(s => picked.has(s.key)) : spots;
    const rows = from.flatMap(s => s.events.map(e => ({s, e}))).sort((a, b) => soonest(now)(a.e, b.e)), on = rows.filter(r => isLive(r.e, now)).length;
    const title = !picked ? 'Next around the world' : from.length === 1 ? from[0].name : from.length ? from.slice(0, 2).map(s => s.name.replace(', USA', '')).join(', ') + (from.length > 2 ? ' and more' : '') : 'Nothing here now';
    results.textContent = '';
    const h = $('h2', '', title); h.setAttribute('role', 'status');
    results.append(h, $('p', 'sum', rows.length ? (on ? on + ' live now, ' : '') + (rows.length - on) + ' coming up' : 'Tap another dot to see what’s on.'));
    const g = $('div', 'grid');
    rows.slice(0, shown).forEach(({s, e}) => {
      const c = card(e, isLive(e, now), status(e, now), true);
      c.querySelector('.who').after($('div', 'meta', s.name)); g.append(c);
    });
    results.append(g);
    const end = $('div', 'mapend');
    if (rows.length > shown) end.append(button('go', 'Show more', 'Show more lives', () => { const n = shown; shown += 16; list(); results.querySelectorAll('.card .main')[n]?.focus({preventScroll: true}); }));
    end.append(link('', location.pathname, 'See every live session'));
    results.append(end);
  }

  mapRefresh = () => { gather(); draw(); if (!results.contains(document.activeElement)) list(); };
  Promise.all([getJson('map-areas.json'), getJson('world.json')]).then(([a, w]) => {
    DATA_AT = a; land = new Path2D(w.land); borders = new Path2D(w.borders);
    gather(); draw(); list(); view.classList.add('ready');
  }).catch(() => { results.append($('p', 'empty', 'The map didn’t load. Check your connection and try again.')); });
}
