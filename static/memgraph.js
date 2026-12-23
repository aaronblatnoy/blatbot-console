// The memory graph, inside the Memory view: Blatbot's long-term memory drawn as entities (nodes,
// sized by how many facts they hold, coloured by what they are) and the dated facts between them
// (links). Search jumps to an entity, a click opens its facts in the side panel, a double click
// brings in the entities around it. Canvas 2D with its own force layout (a Barnes-Hut quadtree),
// so there is no library to load and it stays smooth at a few hundred nodes.
// Loaded by console.js, which hands over its helpers; nothing here touches another view.

const TYPES = [
  ['person', 'Person', '--f-ring', '#3d96ea'],
  ['org', 'Organization', '--f-flow', '#45d6c4'],
  ['agent', 'Agent', '--f-wait', '#ffb547'],
  ['chat', 'Chat', '--f-run', '#7aa8ff'],
  ['contact', 'Contact', '--f-done', '#3ddc97'],
  ['topic', 'Topic', '--f-muted', '#949bb1'],
];
const DEFAULT_NODES = 250;
const EXPAND_NODES = 40;
const SOURCE_ICONS = { mail: 'mail', telegram: 'chat', imessage: 'chat', sms: 'chat', whatsapp: 'chat', voice: 'chat', call: 'chat', slack: 'chat', drive: 'files', github: 'code', note: 'notes' };
const MIN_K = 0.12;
const MAX_K = 6;
const LABEL_WIDTH = 190, LABEL_LINE = 14, LABEL_REST_LINES = 2;   // a name wraps whole; one needing more lines at rest waits for hover or selection

export function initMemGraph(ctx) {
  const { api, icon, showNotice } = ctx;
  const esc = ctx.escapeHTML;
  const mg = {
    built: false, loading: false, unavailable: false, nodes: [], byId: new Map(), links: [], linkKeys: new Set(),
    hidden: new Set(), selected: null, hover: null, panel: null, factsFor: '', alpha: 0, needsFit: false,
    cam: { x: 0, y: 0, k: 1 }, goal: null, w: 0, h: 0, dpr: 1, dirty: true, raf: 0, last: { id: '', t: 0 },
    searchSeq: 0, searchTimer: 0, colors: {}, expanding: new Set(), loadSeq: 0,
  };

  // ---- The frame: built once; the canvas and the panel are redrawn inside it ----------------------------
  function frame() {
    const host = document.getElementById('memgraph-host');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    // The kinds' colours are read where the graph is drawn, so the graph keeps its own key.
    const css = getComputedStyle(host);
    for (const [key, , v, fallback] of TYPES) mg.colors[key] = (css.getPropertyValue(v) || '').trim() || fallback;
    mg.colors.bg = (css.getPropertyValue('--f-page') || '').trim() || '#0a0d17';
    mg.colors.text = (css.getPropertyValue('--f-fg') || '').trim() || '#eceff7';
    mg.colors.line = (css.getPropertyValue('--f-line-solid') || '').trim() || '#22252f';
    mg.colors.accentHi = (css.getPropertyValue('--f-ring-hi') || '').trim() || '#6cb1f2';
    host.innerHTML = `<div class="mg-layout" id="mg-layout">
      <section class="card mg-card">
        <header class="title-bar">
          <span class="tb-icon tone-flow">${icon('graph')}</span><h2>Graph</h2>
          <label class="mg-search">${icon('search')}<input id="mg-search" type="search" autocomplete="off" spellcheck="false" aria-label="Search the graph"></label>
          <button type="button" class="mg-tool" id="mg-fit" aria-label="Fit" title="Fit">${icon('fit')}</button>
        </header>
        <div class="mg-legend" id="mg-legend">${TYPES.map(([key, name]) => `<button type="button" class="mg-chip" data-mg-type="${key}" aria-pressed="true"><i style="background:${mg.colors[key]}"></i>${esc(name)}</button>`).join('')}</div>
        <div class="mg-found" id="mg-found"><div id="mg-found-in"></div></div>
        <div class="mg-stage" id="mg-stage"><canvas id="mg-canvas" tabindex="0" aria-label="Memory graph"></canvas><div class="mg-state" id="mg-state"></div></div>
      </section>
      <aside class="mg-side" id="mg-side" aria-hidden="true"><div class="mg-side-inner"><div id="mg-side-body"></div></div></aside>
    </div>`;
    wire();
    return host;
  }

  const $ = id => document.getElementById(id);
  const color = type => mg.colors[type] || mg.colors.topic;
  const radius = facts => Math.max(3.5, Math.min(24, 3 + Math.sqrt(Math.max(0, facts)) * 0.65));
  const typeName = type => (TYPES.find(t => t[0] === type) || TYPES[5])[1];

  function setState(kind) {
    const el = $('mg-state');
    if (!el) return;
    el.className = `mg-state${kind ? ` is-${kind}` : ''}`;
    el.innerHTML = kind === 'loading' ? '<span class="mg-spin"></span>' : kind === 'off' ? `<span class="mg-off">${icon('graph')}</span>`
      : kind === 'none' ? '<span class="mg-none">–</span>' : '';
  }

  // ---- Loading and merging ------------------------------------------------------------------------------
  // The reader View as has picked (brainaccess.js), as the query every graph read carries: '' for the owner's view.
  const asReader = () => { const a = ctx.reader ? ctx.reader() : ''; return a ? `&${a}` : ''; };
  async function refresh({ throwOnError = false, force = false } = {}) {
    const host = frame();
    if (!host || (mg.loading && !force)) return;
    mg.loading = true;
    const seq = ++mg.loadSeq;
    if (!mg.built) setState('loading');
    try {
      const view = await api(`/memory/graph?limit=${DEFAULT_NODES}${asReader()}`);
      if (seq !== mg.loadSeq) return;
      mg.unavailable = false;
      reset();
      merge(view, { warm: true });
      mg.built = true;
      mg.needsFit = true;
      setState(mg.nodes.length ? '' : 'none');
      closePanel();
      resize();
      if (mg.needsFit && mg.w) { mg.needsFit = false; fit(null, { animate: false }); }
    } catch (error) {
      if (seq !== mg.loadSeq) return;
      mg.unavailable = true;
      if (!mg.built) setState('off');
      if (throwOnError && error.status !== 503) showNotice(`Graph not loaded: ${error.message}`, 'error');
    } finally { if (seq === mg.loadSeq) mg.loading = false; }
  }

  function reset() {
    mg.nodes = []; mg.byId = new Map(); mg.links = []; mg.linkKeys = new Set();
    mg.selected = null; mg.hover = null; mg.factsFor = '';
  }

  function merge(view, { warm = false, near = null } = {}) {
    const added = [];
    const total = (view.nodes || []).length || 1;
    (view.nodes || []).forEach((n, i) => {
      if (mg.byId.has(n.id)) { const old = mg.byId.get(n.id); old.facts = n.facts; old.type = n.type; old.r = radius(n.facts); return; }
      // The busiest start near the middle, the rest on a ring; an expansion starts at the node it grows from.
      const spread = warm ? 30 + Math.sqrt(i + 1) * 26 : 40;
      const angle = i * 2.399963 + Math.random() * 0.3;
      const base = near || { x: 0, y: 0 };
      const node = { id: n.id, name: n.name, type: n.type, facts: n.facts, seen: n.seen, r: radius(n.facts),
        x: base.x + Math.cos(angle) * spread, y: base.y + Math.sin(angle) * spread, vx: 0, vy: 0, fx: null, fy: null, deg: 0 };
      mg.nodes.push(node); mg.byId.set(node.id, node); added.push(node);
    });
    for (const l of view.links || []) {
      const key = `${l.s}|${l.t}`;
      const s = mg.byId.get(l.s), t = mg.byId.get(l.t);
      if (!s || !t || mg.linkKeys.has(key)) continue;
      mg.linkKeys.add(key);
      mg.links.push({ s, t, n: l.n, live: l.live, rel: l.rel || [] });
    }
    for (const n of mg.nodes) n.deg = 0;
    for (const l of mg.links) { l.s.deg++; l.t.deg++; }
    for (const l of mg.links) { l.str = 1 / Math.max(1, Math.min(l.s.deg, l.t.deg)); l.bias = l.s.deg / (l.s.deg + l.t.deg); l.len = 12 + (l.s.r + l.t.r) * 0.95; }
    mg.alpha = warm ? 1 : Math.max(mg.alpha, 0.55);
    if (warm) for (let i = 0; i < 220 && mg.alpha > 0.004; i++) tick();
    if (warm && mg.w && mg.h) {
      // Stretch the settled layout to the canvas's shape, then let it relax a little.
      const stretch = Math.min(1.7, Math.sqrt(Math.max(1, mg.w / mg.h)));
      for (const n of mg.nodes) { n.x *= stretch; n.y /= stretch; }
      mg.alpha = 0.12;
      for (let i = 0; i < 40 && mg.alpha > 0.004; i++) tick();
    }
    if (mg.nodes.length && $('mg-state') && $('mg-state').classList.contains('is-none')) setState('');
    mg.dirty = true;
    kick();
    return added;
  }

  // ---- The force layout --------------------------------------------------------------------------------------------
  function buildTree() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of mg.nodes) { if (n.x < x0) x0 = n.x; if (n.y < y0) y0 = n.y; if (n.x > x1) x1 = n.x; if (n.y > y1) y1 = n.y; }
    const size = Math.max(x1 - x0, y1 - y0, 1) + 2;
    const root = { x: x0 - 1, y: y0 - 1, s: size, body: null, kids: null, q: 0, cx: 0, cy: 0 };
    const place = (cell, n, depth) => {
      for (;;) {
        if (!cell.kids && !cell.body) { cell.body = n; return; }
        if (!cell.kids) {
          if (depth > 30) { n.x += (Math.random() - 0.5) * 0.01; return; }
          const old = cell.body; cell.body = null; cell.kids = [null, null, null, null];
          subPlace(cell, old, depth);
        }
        const q = quad(cell, n);
        cell = cell.kids[q] || (cell.kids[q] = child(cell, q));
        depth++;
      }
    };
    const subPlace = (cell, n, depth) => { const q = quad(cell, n); const c = cell.kids[q] || (cell.kids[q] = child(cell, q)); place(c, n, depth + 1); };
    const quad = (c, n) => (n.x >= c.x + c.s / 2 ? 1 : 0) + (n.y >= c.y + c.s / 2 ? 2 : 0);
    const child = (c, q) => ({ x: c.x + (q & 1 ? c.s / 2 : 0), y: c.y + (q & 2 ? c.s / 2 : 0), s: c.s / 2, body: null, kids: null, q: 0, cx: 0, cy: 0 });
    for (const n of mg.nodes) place(root, n, 0);
    const sum = cell => {
      if (!cell.kids) { if (cell.body) { cell.q = cell.body.charge; cell.cx = cell.body.x; cell.cy = cell.body.y; } return; }
      let q = 0, cx = 0, cy = 0;
      for (const k of cell.kids) if (k) { sum(k); q += k.q; cx += k.cx * k.q; cy += k.cy * k.q; }
      cell.q = q; cell.cx = q ? cx / q : cell.x; cell.cy = q ? cy / q : cell.y;
    };
    sum(root);
    return root;
  }

  function tick() {
    const nodes = mg.nodes;
    if (!nodes.length) return;
    const alpha = mg.alpha;
    for (const n of nodes) n.charge = 16 + n.r * 1.7;
    const root = buildTree();
    const theta2 = 0.81, maxD2 = 520 * 520;
    const stack = [];
    for (const n of nodes) {
      stack.length = 0; stack.push(root);
      while (stack.length) {
        const c = stack.pop();
        if (!c.q) continue;
        let dx = c.cx - n.x, dy = c.cy - n.y;
        let d2 = dx * dx + dy * dy;
        if (!c.kids) {
          const b = c.body;
          if (!b || b === n) continue;
          if (d2 < 1) { dx = (Math.random() - 0.5) * 2; dy = (Math.random() - 0.5) * 2; d2 = dx * dx + dy * dy + 1; }
          const w = c.q * alpha / d2;
          n.vx -= dx * w; n.vy -= dy * w;
          const min = n.r + b.r + 4, d = Math.sqrt(d2);
          if (d < min) { const push = (min - d) / d; n.vx -= dx * push * 0.5; n.vy -= dy * push * 0.5; }
          continue;
        }
        if (d2 > maxD2 && c.s * c.s / d2 < theta2) continue;
        if (c.s * c.s / d2 < theta2) { if (d2 < 1) d2 = 1; const w = c.q * alpha / d2; n.vx -= dx * w; n.vy -= dy * w; continue; }
        for (const k of c.kids) if (k) stack.push(k);
      }
    }
    for (const l of mg.links) {
      const s = l.s, t = l.t;
      let dx = t.x + t.vx - s.x - s.vx, dy = t.y + t.vy - s.y - s.vy;
      let d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const f = (d - l.len) / d * alpha * Math.min(1, l.str * 1.6);
      dx *= f; dy *= f;
      t.vx -= dx * (1 - l.bias); t.vy -= dy * (1 - l.bias);
      s.vx += dx * l.bias; s.vy += dy * l.bias;
    }
    // The canvas is wider than it is tall, so the layout leans the same way.
    const aspect = Math.max(0.6, Math.min(2.4, (mg.w || 1) / (mg.h || 1)));
    const gx = 0.03 / Math.pow(aspect, 0.9), gy = 0.03 * Math.pow(aspect, 0.9);
    let sx = 0, sy = 0;
    for (const n of nodes) { sx += n.x; sy += n.y; }
    sx /= nodes.length; sy /= nodes.length;
    for (const n of nodes) {
      n.vx -= (n.x - sx * 0.7) * gx * alpha; n.vy -= (n.y - sy * 0.7) * gy * alpha;
      if (n.fx != null) { n.x = n.fx; n.vx = 0; } else { n.vx *= 0.6; n.x += n.vx; }
      if (n.fy != null) { n.y = n.fy; n.vy = 0; } else { n.vy *= 0.6; n.y += n.vy; }
    }
    mg.alpha = alpha * (1 - Math.pow(0.001, 1 / 300));
  }

  // ---- Drawing ------------------------------------------------------------------------------------------------------------
  const toScreen = (x, y) => [(x - mg.cam.x) * mg.cam.k + mg.w / 2, (y - mg.cam.y) * mg.cam.k + mg.h / 2];
  const toWorld = (sx, sy) => [(sx - mg.w / 2) / mg.cam.k + mg.cam.x, (sy - mg.h / 2) / mg.cam.k + mg.cam.y];
  const visible = n => !mg.hidden.has(n.type);

  function neighbours(id) {
    const set = new Set([id]);
    for (const l of mg.links) { if (l.s.id === id) set.add(l.t.id); else if (l.t.id === id) set.add(l.s.id); }
    return set;
  }

  function draw() {
    const canvas = $('mg-canvas');
    if (!canvas || !mg.w || !mg.h) return;
    const c = canvas.getContext('2d');
    c.setTransform(mg.dpr, 0, 0, mg.dpr, 0, 0);
    c.clearRect(0, 0, mg.w, mg.h);
    const k = mg.cam.k;
    const focus = mg.selected || mg.hover;
    const near = focus ? neighbours(focus) : null;
    const dim = mg.selected ? 0.16 : 1;

    // links: the plain ones in two batches, the ones touching the focus drawn over them
    c.lineCap = 'round';
    const batches = [[], []];
    const lit = [];
    for (const l of mg.links) {
      if (!visible(l.s) || !visible(l.t)) continue;
      if (focus && (l.s.id === focus || l.t.id === focus)) { lit.push(l); continue; }
      batches[l.n > 1 ? 1 : 0].push(l);
    }
    const stroke = (list, width, alpha) => {
      if (!list.length) return;
      c.beginPath();
      for (const l of list) { const [ax, ay] = toScreen(l.s.x, l.s.y); const [bx, by] = toScreen(l.t.x, l.t.y); c.moveTo(ax, ay); c.lineTo(bx, by); }
      c.strokeStyle = `rgba(236, 239, 247, ${alpha * 0.75})`; c.lineWidth = width; c.stroke();
    };
    stroke(batches[0], 0.7, 0.085 * (mg.selected ? 0.5 : 1));
    stroke(batches[1], 1.1, 0.17 * (mg.selected ? 0.5 : 1));
    for (const l of lit) {
      const [ax, ay] = toScreen(l.s.x, l.s.y); const [bx, by] = toScreen(l.t.x, l.t.y);
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by);
      c.strokeStyle = l.live ? 'rgba(108, 177, 242, 0.7)' : 'rgba(108, 177, 242, 0.32)';
      c.lineWidth = 0.9 + Math.min(1.8, Math.log2(l.n + 1) * 0.4); c.stroke();
    }

    // nodes, the biggest first so the small ones stay on top of them
    const order = mg.nodes.filter(visible).sort((a, b) => b.r - a.r);
    const labels = [];
    for (const n of order) {
      const [sx, sy] = toScreen(n.x, n.y);
      const r = Math.max(2.2, n.r * Math.min(1.6, Math.max(0.55, Math.pow(k, 0.6))));
      if (sx < -r - 20 || sy < -r - 20 || sx > mg.w + r + 20 || sy > mg.h + r + 20) continue;
      n.sx = sx; n.sy = sy; n.sr = r;
      const inFocus = !near || near.has(n.id);
      c.globalAlpha = inFocus ? 1 : dim;
      c.beginPath(); c.arc(sx, sy, r, 0, 6.2832);
      c.fillStyle = color(n.type); c.fill();
      c.lineWidth = 1.4; c.strokeStyle = mg.colors.bg; c.stroke();
      if (n.id === mg.selected || n.id === mg.hover) {
        c.beginPath(); c.arc(sx, sy, r + 3.5, 0, 6.2832);
        c.lineWidth = 2; c.strokeStyle = n.id === mg.selected ? mg.colors.accentHi : 'rgba(236, 239, 247, 0.7)'; c.stroke();
      }
      c.globalAlpha = 1;
      if (inFocus && (r >= 8.5 || n.id === mg.selected || n.id === mg.hover || (near && near.size < 28 && near.has(n.id)))) labels.push(n);
    }

    // names on the larger nodes only; one never covers another. A name is never cut: it wraps whole onto lines. A
    // name that needs more than LABEL_REST_LINES lines is not drawn at rest (the node keeps its dot); hovered or
    // selected it is drawn whole, wrapped.
    c.font = '600 11.5px Inter, -apple-system, "Segoe UI", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'top';
    const placed = [];
    labels.sort((a, b) => (b.id === mg.selected) - (a.id === mg.selected) || (b.id === mg.hover) - (a.id === mg.hover) || b.r - a.r);
    for (const n of labels) {
      const must = n.id === mg.selected || n.id === mg.hover;
      const lines = labelLines(n, c);
      if (!lines.length || (!must && lines.length > LABEL_REST_LINES)) continue;
      const w = Math.max(...lines.map(l => l.w)), h = lines.length * LABEL_LINE;
      const x = n.sx - w / 2, y = n.sy + n.sr + 3;
      if (!must && placed.some(p => x < p[0] + p[2] + 3 && x + w + 3 > p[0] && y < p[1] + p[3] + 1 && y + h > p[1])) continue;
      placed.push([x, y, w, h]);
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(10, 13, 23, 0.88)'; c.lineJoin = 'round';
      c.fillStyle = must ? '#ffffff' : mg.colors.text;
      lines.forEach((l, i) => { c.strokeText(l.t, n.sx, y + i * LABEL_LINE); c.fillText(l.t, n.sx, y + i * LABEL_LINE); });
    }
  }

  // A node's name as lines no wider than LABEL_WIDTH: words stay whole, a word wider than a line breaks by letter.
  // Worked out once per node (the font does not change with the zoom).
  function labelLines(n, c) {
    if (n.lines) return n.lines;
    const out = [];
    let line = '';
    const put = () => { if (line) { out.push({ t: line, w: c.measureText(line).width }); line = ''; } };
    for (const word of String(n.name || '').split(/\s+/).filter(Boolean)) {
      let rest = word;
      while (c.measureText(rest).width > LABEL_WIDTH) {
        put();
        let k = rest.length - 1;
        while (k > 1 && c.measureText(rest.slice(0, k)).width > LABEL_WIDTH) k--;
        out.push({ t: rest.slice(0, k), w: c.measureText(rest.slice(0, k)).width });
        rest = rest.slice(k);
      }
      const next = line ? `${line} ${rest}` : rest;
      if (line && c.measureText(next).width > LABEL_WIDTH) { put(); line = rest; } else line = next;
    }
    put();
    return (n.lines = out);
  }

  function kick() { mg.dirty = true; if (!mg.raf) mg.raf = requestAnimationFrame(loop); }
  function loop() {
    mg.raf = 0;
    let more = false;
    if (mg.alpha > 0.004 && mg.nodes.length) { tick(); more = true; }
    if (mg.goal) {
      const g = mg.goal, cam = mg.cam;
      cam.x += (g.x - cam.x) * 0.2; cam.y += (g.y - cam.y) * 0.2; cam.k += (g.k - cam.k) * 0.2;
      if (Math.abs(g.x - cam.x) < 0.3 / cam.k && Math.abs(g.y - cam.y) < 0.3 / cam.k && Math.abs(g.k / cam.k - 1) < 0.004) { Object.assign(cam, g); mg.goal = null; } else more = true;
      mg.dirty = true;
    }
    if (more || mg.dirty) { draw(); mg.dirty = false; }
    if (more) mg.raf = requestAnimationFrame(loop);
  }

  // ---- The camera -------------------------------------------------------------------------------------------------------
  function fit(list = null, { animate = true } = {}) {
    const pts = (list || mg.nodes).filter(visible);
    if (!pts.length || !mg.w) return;
    // Ignore the few far-flung nodes: frame the middle 96% of the nodes in each direction.
    const xs = pts.map(p => p.x).sort((a, b) => a - b), ys = pts.map(p => p.y).sort((a, b) => a - b);
    const lo = Math.floor((pts.length - 1) * 0.005), hi = Math.ceil((pts.length - 1) * 0.995);
    const w = Math.max(60, xs[hi] - xs[lo]), h = Math.max(60, ys[hi] - ys[lo]);
    const k = Math.max(MIN_K, Math.min(2.4, Math.min(mg.w / (w + 120), mg.h / (h + 120))));
    const goal = { x: (xs[lo] + xs[hi]) / 2, y: (ys[lo] + ys[hi]) / 2, k };
    if (animate) { mg.goal = goal; kick(); } else { Object.assign(mg.cam, goal); mg.goal = null; mg.dirty = true; kick(); }
  }

  function zoomAt(sx, sy, factor) {
    const cam = mg.cam;
    const [wx, wy] = toWorld(sx, sy);
    cam.k = Math.max(MIN_K, Math.min(MAX_K, cam.k * factor));
    cam.x = wx - (sx - mg.w / 2) / cam.k; cam.y = wy - (sy - mg.h / 2) / cam.k;
    mg.goal = null; kick();
  }

  function resize() {
    const stage = $('mg-stage'), canvas = $('mg-canvas');
    if (!stage || !canvas) return;
    const w = Math.round(stage.clientWidth), h = Math.round(stage.clientHeight);
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === mg.w && h === mg.h && dpr === mg.dpr) return;
    mg.w = w; mg.h = h; mg.dpr = dpr;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (mg.needsFit && mg.nodes.length) { mg.needsFit = false; fit(null, { animate: false }); }
    draw(); kick();
  }

  // ---- Picking and pointer input ----------------------------------------------------------------------------------------
  function pick(sx, sy) {
    let best = null, bestD = Infinity;
    for (const n of mg.nodes) {
      if (!visible(n) || n.sx == null) continue;
      const d = Math.hypot(n.sx - sx, n.sy - sy);
      if (d <= Math.max(n.sr || n.r, 6) + 3 && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }

  function wire() {
    const canvas = $('mg-canvas'), stage = $('mg-stage');
    new ResizeObserver(resize).observe(stage);
    const pointers = new Map();
    let drag = null, pinch = 0;
    const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      const [sx, sy] = local(e);
      pointers.set(e.pointerId, [sx, sy]);
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = null; return; }
      const node = pick(sx, sy);
      drag = { id: e.pointerId, node, sx, sy, moved: false, cam: { x: mg.cam.x, y: mg.cam.y } };
      mg.goal = null;
    });
    canvas.addEventListener('pointermove', e => {
      const [sx, sy] = local(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [sx, sy]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
        pinch = d; return;
      }
      if (drag && drag.id === e.pointerId) {
        if (!drag.moved && Math.hypot(sx - drag.sx, sy - drag.sy) > 4) drag.moved = true;
        if (drag.moved && drag.node) {
          const [wx, wy] = toWorld(sx, sy);
          drag.node.fx = wx; drag.node.fy = wy; mg.alpha = Math.max(mg.alpha, 0.3); kick();
        } else if (drag.moved) {
          mg.cam.x = drag.cam.x - (sx - drag.sx) / mg.cam.k; mg.cam.y = drag.cam.y - (sy - drag.sy) / mg.cam.k; mg.dirty = true; kick();
        }
        return;
      }
      const over = pick(sx, sy);
      const id = over ? over.id : null;
      if (id !== mg.hover) { mg.hover = id; canvas.style.cursor = id ? 'pointer' : ''; mg.dirty = true; kick(); }
    });
    const release = e => {
      pointers.delete(e.pointerId); if (pointers.size < 2) pinch = 0;
      if (!drag || drag.id !== e.pointerId) return;
      const d = drag; drag = null;
      if (d.node) { d.node.fx = null; d.node.fy = null; }
      if (!d.moved) click(d.node);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { if (mg.hover && !drag) { mg.hover = null; canvas.style.cursor = ''; mg.dirty = true; kick(); } });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const [sx, sy] = local(e);
      zoomAt(sx, sy, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    }, { passive: false });

    $('mg-fit').addEventListener('click', () => fit());
    $('mg-legend').addEventListener('click', e => {
      const chip = e.target.closest('[data-mg-type]'); if (!chip) return;
      const type = chip.dataset.mgType;
      if (mg.hidden.has(type)) mg.hidden.delete(type); else mg.hidden.add(type);
      chip.setAttribute('aria-pressed', mg.hidden.has(type) ? 'false' : 'true');
      if (mg.selected && mg.byId.get(mg.selected) && !visible(mg.byId.get(mg.selected))) closePanel();
      mg.dirty = true; kick();
    });
    const input = $('mg-search');
    input.addEventListener('input', () => { clearTimeout(mg.searchTimer); mg.searchTimer = setTimeout(search, 180); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const first = document.querySelector('#mg-found [data-mg-pick]'); if (first) first.click(); }
      if (e.key === 'Escape') { input.value = ''; showFound([]); }
    });
    $('mg-found').addEventListener('click', e => { const b = e.target.closest('[data-mg-pick]'); if (b) jump(b.dataset.mgPick); });
    $('mg-side').addEventListener('click', e => {
      if (e.target.closest('[data-mg-close]')) { closePanel(); return; }
      const said = e.target.closest('[data-mg-said]');
      if (said && ctx.factEpisodes) { ctx.factEpisodes(said.dataset.mgSaid, said.dataset.mgSaidText); return; }
      const other = e.target.closest('[data-mg-node]'); if (other) jump(other.dataset.mgNode);
      const about = e.target.closest('[data-mg-about]'); if (about) { const open = !$('mg-about').classList.contains('is-open'); $('mg-about').classList.toggle('is-open', open); about.setAttribute('aria-expanded', String(open)); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && mg.panel && ctx.state.activeView === 'memory' && document.activeElement !== input) closePanel(); });
  }

  // A click selects; two on the same node in quick succession bring in the entities around it.
  function click(node) {
    if (!node) { if (mg.selected) closePanel(); return; }
    const now = performance.now();
    const twice = mg.last.id === node.id && now - mg.last.t < 380;
    mg.last = { id: node.id, t: now };
    if (twice) expand(node); else select(node.id);
  }

  async function expand(node) {
    if (mg.expanding.has(node.id)) return;
    mg.expanding.add(node.id);
    try {
      const view = await api(`/memory/graph?center=${encodeURIComponent(node.id)}&limit=${EXPAND_NODES}${asReader()}`);
      merge(view, { near: node });
    } catch (error) { showNotice(`Graph not expanded: ${error.message}`, 'error'); } finally { mg.expanding.delete(node.id); }
  }

  // ---- Search ------------------------------------------------------------------------------------------------------------------------
  async function search() {
    const q = $('mg-search').value.trim();
    const seq = ++mg.searchSeq;
    if (q.length < 2) { showFound([]); return; }
    try {
      const out = await api(`/memory/graph/search?q=${encodeURIComponent(q)}${asReader()}`);
      if (seq === mg.searchSeq) showFound(out.results || []);
    } catch { if (seq === mg.searchSeq) showFound([]); }
  }
  function showFound(results) {
    const wrap = $('mg-found'), inner = $('mg-found-in');
    if (!wrap) return;
    inner.innerHTML = results.map(r => `<button type="button" class="mg-hit" data-mg-pick="${esc(r.id)}"><i style="background:${color(r.type)}"></i><b>${esc(r.name)}</b><span>${Number(r.facts).toLocaleString()}</span></button>`).join('');
    wrap.classList.toggle('is-open', results.length > 0);
  }

  // Bring a node (and the ones around it) onto the graph, frame them, and open its facts.
  async function jump(id) {
    $('mg-search').value = ''; showFound([]);
    try {
      const view = await api(`/memory/graph?center=${encodeURIComponent(id)}&limit=${EXPAND_NODES}${asReader()}`);
      const near = mg.byId.get(id) || null;
      merge(view, { near: near || { x: mg.cam.x, y: mg.cam.y } });
      const group = (view.nodes || []).map(n => mg.byId.get(n.id)).filter(Boolean);
      for (const t of TYPES) mg.hidden.delete(t[0]);
      document.querySelectorAll('[data-mg-type]').forEach(b => b.setAttribute('aria-pressed', 'true'));
      select(id);
      const node = mg.byId.get(id);
      if (node) { mg.goal = { x: node.x, y: node.y, k: Math.max(mg.cam.k, 1) }; kick(); }
      // Once the layout has settled a little, frame the entity with the ones around it.
      setTimeout(() => { if (mg.selected === id) fit(group.filter(n => mg.byId.has(n.id))); }, 650);
    } catch (error) { showNotice(`Graph search failed: ${error.message}`, 'error'); }
  }

  // ---- The side panel: pushes the page over, never floats ------------------------------------------------------------------------------
  const dateOf = v => {
    if (!v) return '';
    const d = new Date(String(v).replace(/\[UTC\]$/, ''));
    return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  };
  const relWords = rel => String(rel || '').replace(/[_-]+/g, ' ').toLowerCase().trim();

  function select(id) {
    mg.selected = id; mg.dirty = true; kick();
    openPanel(id);
  }
  function openPanel(id) {
    mg.panel = id;
    const node = mg.byId.get(id);
    $('mg-layout').classList.add('is-open');
    $('mg-side').setAttribute('aria-hidden', 'false');
    $('mg-side-body').innerHTML = panelHead(node ? node.name : '', node ? node.type : 'topic') + '<div class="mg-side-scroll"><div class="mg-facts-wait"><span class="mg-spin"></span></div></div>';
    loadFacts(id);
  }
  function closePanel() {
    mg.panel = null; mg.selected = null; mg.factsFor = ''; mg.dirty = true; kick();
    const layout = $('mg-layout'); if (!layout) return;
    layout.classList.remove('is-open');
    $('mg-side').setAttribute('aria-hidden', 'true');
  }
  const panelHead = (name, type) => `<header class="mg-side-head"><i class="mg-dot" style="background:${color(type)}"></i><div><h2>${esc(name)}</h2><span class="mg-kind" style="--tc:${color(type)}">${esc(typeName(type))}</span></div><button type="button" class="mg-close" data-mg-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>`;

  async function loadFacts(id) {
    try {
      const data = await api(`/memory/graph/facts?id=${encodeURIComponent(id)}${asReader()}`);
      if (mg.panel !== id) return;
      mg.factsFor = id;
      $('mg-side-body').innerHTML = panelHead(data.name, data.type) + '<div class="mg-about" id="mg-about"><div class="mg-about-in" id="mg-about-in"></div></div>' + `<div class="mg-side-scroll">${data.facts.map(factRow).join('') || '<div class="mg-none">–</div>'}</div>`;
      loadAbout(id);
    } catch (error) {
      if (mg.panel === id) $('mg-side-body').innerHTML = panelHead(mg.byId.get(id)?.name || '', mg.byId.get(id)?.type || 'topic') + '<div class="mg-side-scroll"><div class="mg-none">–</div></div>';
    }
  }
  // What the graph keeps about the entity itself (its summary and labels), behind a click in the panel's head.
  async function loadAbout(id) {
    try {
      const e = await api(`/memory/entity?id=${encodeURIComponent(id)}`);
      if (mg.panel !== id || !e.found || !(e.summary || (e.labels || []).length)) return;
      const head = $('mg-side-body').querySelector('.mg-side-head');
      head.querySelector('.mg-close').insertAdjacentHTML('beforebegin', `<button type="button" class="mg-close mg-about-btn" data-mg-about aria-expanded="false" aria-label="About" title="About">${icon('notes')}</button>`);
      $('mg-about-in').innerHTML = `${(e.labels || []).length ? `<div class="mg-about-labels">${e.labels.map(l => `<span class="pill">${esc(l)}</span>`).join('')}</div>` : ''}${e.summary ? `<p>${esc(e.summary)}</p>` : ''}`;
    } catch { /* the facts stand without it */ }
  }
  function factRow(f) {
    const from = dateOf(f.valid) || dateOf(f.learned), to = dateOf(f.invalid);
    const src = f.source ? `<span class="mg-src">${icon(SOURCE_ICONS[f.source.channel] || 'notes')}${esc(f.source.channel)}</span>` : '';
    return `<article class="mg-fact${f.invalid ? ' is-ended' : ''}">
      <div class="mg-fact-top"><span class="mg-rel">${esc(relWords(f.rel) || 'related')}</span><span class="mg-arrow" aria-hidden="true">${f.out ? '→' : '←'}</span>
        ${f.other && f.other.id ? `<button type="button" class="mg-other" data-mg-node="${esc(f.other.id)}"><i style="background:${color((mg.byId.get(f.other.id) || {}).type || 'topic')}"></i>${esc(f.other.name)}</button>` : ''}</div>
      <p class="mg-text">${esc(f.fact)}</p>
      <div class="mg-meta">${src}${from ? `<span class="mg-date">${esc(from)}</span>` : ''}${to ? `<span class="mg-date is-end">→ ${esc(to)}</span>` : ''}${ctx.factEpisodes ? `<button type="button" class="mg-said" data-mg-said="${esc(f.id)}" data-mg-said-text="${esc(f.fact)}">${icon('chat')}Said</button>` : ''}</div>
      ${ctx.accessLine ? ctx.accessLine(f) : ''}</article>`;
  }

  // For checks: where a named node is on screen, nothing else.
  window.__mg = { find: name => { const n = mg.nodes.find(x => x.name === name); return n && n.sx != null ? { x: n.sx, y: n.sy, id: n.id } : null; }, stats: () => ({ nodes: mg.nodes.length, links: mg.links.length, alpha: mg.alpha }), top: i => mg.nodes.slice().sort((a, b) => b.facts - a.facts)[i]?.name,
    lines: name => { const n = mg.nodes.find(x => x.name === name); return n && n.lines ? n.lines.map(l => l.t) : null; } };

  // From the brain: an entity a fact links, brought onto the graph and opened, with the graph in view.
  async function focus(id) {
    const host = document.getElementById('memgraph-host');
    if (!host || mg.unavailable) return;
    host.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (!mg.built) await refresh();
    jump(id);
  }

  // After an access change on a fact in the side panel (brainaccess.js), read the facts again.
  const reloadPanel = () => { if (mg.panel) loadFacts(mg.panel); };
  // Another reader picked in View as: the graph is that reader's, read again (a load already under way gives way).
  const readerChanged = () => { $('mg-search') && ($('mg-search').value = ''); showFound([]); refresh({ force: true }); };
  return { refresh, focus, reloadPanel, readerChanged };
}
