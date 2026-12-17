// The brain's episodes and files, inside the Memory view. The owner (2026-12-12): "with brain i actually want to be
// able to legibly read the episodes", "and retrieve files", "and retrieve episodes".
//
// At rest: one card, Episodes and Files in its title bar, a search, and rows (a mark, who, the first line of what
// was said, when) in a list that scrolls inside the card: six rows at rest, the rest as it is scrolled. A row opens a side panel that pushes the list over (on a phone it slides the list aside): the
// episode whole as a message, the files that came with it, what the brain learned from it, and the conversation
// around it to step through. Everything is read from the gateway (/memory/episodes, /episode, /files, /file,
// /brain/facets); a gateway that does not serve them yet answers 404 and the card stays away.

const PAGE = 30;
const SVG = (body, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const GLYPHS = {
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M5 19.5h14"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  learned: '<circle cx="6" cy="7" r="2.3"/><circle cx="18" cy="7" r="2.3"/><circle cx="12" cy="17.5" r="2.3"/><path d="M8.2 7.8l2.6 7.6M15.8 7.8l-2.6 7.6M8.3 7h7.4"/>',
  thread: '<path d="M5 5h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H10l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M19 9h0.5A1.5 1.5 0 0 1 21 10.5V15a1.5 1.5 0 0 1-1.5 1.5H19v2.5l-3-2.5h-3"/>',
  clip: '<path d="M16.5 7.5l-7.6 7.6a2 2 0 0 0 2.8 2.8l8-8a4 4 0 0 0-5.7-5.7l-8.3 8.3a6 6 0 0 0 8.5 8.5L20 15.2"/>',
};
const glyph = name => SVG(GLYPHS[name] || '');

// One family of small stamps for kinds of file: a page with a folded corner and what it holds drawn inside.
const STAMP_INNER = {
  photo: '<path d="M8 16.5l2.6-3.2 1.9 2.2 1.6-1.9 2 2.9z"/><circle cx="10" cy="10.6" r="1.2"/>',
  pdf: '<path d="M8 10.5h8M8 13.5h8M8 16.5h5"/><rect x="7.5" y="6.8" width="5" height="1.8" rx=".6"/>',
  doc: '<path d="M8 9.5h8M8 12.5h8M8 15.5h8M8 18.5h5"/>',
  sheet: '<rect x="7.5" y="9" width="9" height="8.5" rx=".8"/><path d="M7.5 12h9M7.5 14.8h9M10.5 9v8.5M13.5 9v8.5"/>',
  slides: '<rect x="7.3" y="9.3" width="9.4" height="6.2" rx=".8"/><path d="M12 15.5v2.4M9.6 18h4.8"/>',
  audio: '<path d="M8 14.2v-1.4M10 16v-5M12 17.4v-7.8M14 15.6v-4.2M16 14.4v-1.8"/>',
  video: '<path d="M10.3 10.4v6l5-3z"/>',
  text: '<path d="M8 10h8M8 13h6M8 16h8"/>',
  file: '<path d="M9 13.5h6"/>',
};
function stamp(kind) {
  const k = STAMP_INNER[kind] ? kind : 'file';
  return `<span class="br-stamp br-stamp-${k}" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="br-stamp-page" d="M6.5 3.5h8l3.5 3.5v13a1 1 0 0 1-1 1h-10.5a1 1 0 0 1-1-1v-15.5a1 1 0 0 1 1-1z"/><path class="br-stamp-fold" d="M14.5 3.5v3.5h3.5"/>${STAMP_INNER[k]}</svg></span>`;
}

export function initBrain(ctx) {
  const { api, icon, avatar, channelMark, showNotice } = ctx;
  const esc = ctx.escapeHTML;
  const st = {
    tab: 'episodes', q: '', person: '', chat: '', since: '', until: '', meaning: false, fact: '', factText: '',
    rows: [], next: '', loading: false, seq: 0, open: null, facets: null, off: false, ready: false, panelSeq: 0,
  };
  const $ = id => document.getElementById(id);

  // ---- time --------------------------------------------------------------------------------------------------------
  const asDate = v => { const n = Number(v); return new Date(Number.isFinite(n) && n > 0 && n < 1e12 ? n * 1000 : v); };
  function when(v) {
    const d = asDate(v);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const same = d.toDateString() === now.toDateString();
    const sameYear = d.getFullYear() === now.getFullYear();
    return new Intl.DateTimeFormat(undefined, same ? { hour: 'numeric', minute: '2-digit' }
      : sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  }
  function whenFull(v) {
    const d = asDate(v);
    return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
  }
  const clock = v => { const d = asDate(v); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d); };
  const dayStart = iso => iso ? String(Math.floor(new Date(`${iso}T00:00:00`).getTime() / 1000)) : '';
  const dayEnd = iso => iso ? String(Math.floor(new Date(`${iso}T00:00:00`).getTime() / 1000) + 86400 - 1) : '';

  const KIND_TEXT = 'Exact text';

  // ---- marks -----------------------------------------------------------------------------------------------------------
  function whoMark(who, where, size = '') {
    const role = who && who.role;
    const face = role === 'bot'
      ? `<span class="avatar br-face${size ? ` ${size}` : ''}" aria-hidden="true"><img src="${esc(ctx.apiBase())}/avatar" alt="" loading="lazy"></span>`
      : avatar(who && who.name, `${size}${where && where.group && role !== 'owner' ? ' group' : ''}`.trim());
    const chan = where && where.channel ? `<span class="br-chan">${channelMark(where.channel === 'mail' ? 'email' : where.channel)}</span>` : '';
    return `<span class="br-mark${role === 'owner' ? ' is-owner' : ''}">${face}${chan}</span>`;
  }

  // ---- the frame -------------------------------------------------------------------------------------------------------
  function frame() {
    const host = $('brain-host');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    host.innerHTML = `<div class="br-layout" id="br-layout"><div class="br-track">
      <section class="card br-card" aria-labelledby="br-tab-episodes">
        <header class="title-bar br-bar">
          <span class="tb-icon tone-running">${icon('memory')}</span>
          <div class="br-tabs" role="tablist">
            <button type="button" role="tab" class="br-tab" id="br-tab-episodes" data-br-tab="episodes" aria-selected="true"><h2>Episodes</h2></button>
            <button type="button" role="tab" class="br-tab" id="br-tab-files" data-br-tab="files" aria-selected="false"><h2>Files</h2></button>
          </div>
          <label class="br-search">${icon('search')}<input id="br-q" type="search" autocomplete="off" spellcheck="false" aria-label="Search"></label>
          <button type="button" class="br-tool" id="br-filter" aria-expanded="false" aria-controls="br-filters">${glyph('filter')}<span>Filter</span></button>
        </header>
        <div class="br-fold" id="br-filters"><div class="br-fold-in"><div class="br-filters">
          <select id="br-person" aria-label="Person"><option value="">Anyone</option></select>
          <select id="br-chat" aria-label="Chat"><option value="">Every chat</option></select>
          <select id="br-time" aria-label="When"><option value="">Any time</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="365">Last year</option><option value="days">Between days</option></select>
          <span class="br-days" id="br-days" hidden><input type="date" id="br-since" aria-label="From"><span aria-hidden="true">→</span><input type="date" id="br-until" aria-label="To"></span>
          <span class="br-seg" id="br-mode" role="group" aria-label="Search by"><button type="button" data-br-mode="words" aria-pressed="true">Words</button><button type="button" data-br-mode="meaning" aria-pressed="false">Meaning</button></span>
        </div></div></div>
        <div class="br-chips" id="br-chips"></div>
        <div class="br-scroll" id="br-scroll"><div class="br-list" id="br-list" role="list" aria-busy="true"></div>
        <div class="br-foot" id="br-foot"></div></div>
      </section>
      <aside class="br-side" id="br-side" aria-hidden="true"><div class="br-side-inner"><div id="br-side-body"></div></div></aside>
    </div></div>`;
    wire();
    return host;
  }

  function wire() {
    $('br-layout').addEventListener('click', e => {
      const tab = e.target.closest('[data-br-tab]');
      if (tab) { setTab(tab.dataset.brTab); return; }
      const row = e.target.closest('[data-br-ep]');
      if (row && !e.target.closest('a')) { openEpisode(row.dataset.brEp); return; }
      const file = e.target.closest('[data-br-file]');
      if (file && !e.target.closest('a')) { openFile(file.dataset.brFile); return; }
      const chip = e.target.closest('[data-br-clear]');
      if (chip) { clearFilter(chip.dataset.brClear); return; }
      if (e.target.closest('[data-br-close]')) { closePanel(); return; }
      const node = e.target.closest('[data-br-node]');
      if (node && ctx.focusNode) { ctx.focusNode(node.dataset.brNode); return; }
      const mode = e.target.closest('[data-br-mode]');
      if (mode) { st.meaning = mode.dataset.brMode === 'meaning'; syncMode(); reload(); }
    });
    $('br-filter').addEventListener('click', () => toggleFilters());
    const q = $('br-q');
    let timer = 0;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { st.q = q.value.trim(); reload(); }, 260); });
    q.addEventListener('keydown', e => { if (e.key === 'Escape') { q.value = ''; st.q = ''; reload(); } });
    $('br-person').addEventListener('change', e => { st.person = e.target.value; reload(); });
    $('br-chat').addEventListener('change', e => { st.chat = e.target.value; reload(); });
    $('br-time').addEventListener('change', e => {
      const v = e.target.value;
      $('br-days').hidden = v !== 'days';
      if (v === 'days') return;
      st.until = '';
      st.since = v ? String(Math.floor(Date.now() / 1000) - (v === '1' ? secondsToday() : Number(v) * 86400)) : '';
      reload();
    });
    for (const id of ['br-since', 'br-until']) $(id).addEventListener('change', () => { st.since = dayStart($('br-since').value); st.until = dayEnd($('br-until').value); reload(); });
    $('br-list').addEventListener('keydown', e => { if (e.key === 'Enter') { const r = e.target.closest('[data-br-ep], [data-br-file]'); if (r) r.click(); } });
    document.addEventListener('keydown', e => {
      if (!st.open || ctx.state.activeView !== 'memory') return;
      if (e.key === 'Escape' && !e.target.closest('input, select')) closePanel();
    });
    // The list scrolls inside the card (a few rows at rest, the rest as it is scrolled); more load near its end.
    new IntersectionObserver(entries => { if (entries.some(en => en.isIntersecting)) more(); }, { root: $('br-scroll'), rootMargin: '300px' }).observe($('br-foot'));
    // Rows re-wrap when the list's width changes (the reading panel opening, the window resizing): the card follows.
    if (window.ResizeObserver) {
      let width = 0, frame = 0;
      new ResizeObserver(([entry]) => {
        const w = Math.round(entry.contentRect.width);
        if (w === width) return;
        width = w;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(fitRest);
      }).observe($('br-list'));
    }
  }
  const secondsToday = () => { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); };

  function toggleFilters(open) {
    const fold = $('br-filters'), btn = $('br-filter');
    const want = open ?? !fold.classList.contains('is-open');
    fold.classList.toggle('is-open', want);
    btn.setAttribute('aria-expanded', String(want));
    if (want) loadFacets();
  }
  function syncMode() {
    document.querySelectorAll('[data-br-mode]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.brMode === 'meaning') === st.meaning)));
  }
  function setTab(tab) {
    if (st.tab === tab) return;
    st.tab = tab;
    document.querySelectorAll('[data-br-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.brTab === tab)));
    $('br-mode').hidden = tab !== 'episodes';
    st.fact = ''; st.factText = '';
    closePanel();
    reload();
  }

  async function loadFacets() {
    if (st.facets) return;
    try {
      st.facets = await api('/memory/brain/facets');
      $('br-person').innerHTML = '<option value="">Anyone</option>' + (st.facets.people || []).map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
      $('br-chat').innerHTML = '<option value="">Every chat</option>' + (st.facets.chats || []).filter(c => c.label).map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('');
    } catch { st.facets = { people: [], chats: [] }; }
  }

  // ---- the list --------------------------------------------------------------------------------------------------------
  // The reader View as has picked (brainaccess.js), as the query every read here carries: '' for the owner's own view.
  const asReader = () => (ctx.reader ? ctx.reader() : '');
  function query(cursor) {
    const p = new URLSearchParams({ limit: String(PAGE) });
    for (const [k, v] of new URLSearchParams(asReader())) p.set(k, v);
    if (st.fact && st.tab === 'episodes') { p.set('fact', st.fact); return p; }
    for (const k of ['q', 'person', 'chat', 'since', 'until']) if (st[k]) p.set(k, st[k]);
    if (st.meaning && st.q && st.tab === 'episodes') p.set('meaning', '1');
    if (cursor) p.set('cursor', cursor);
    return p;
  }

  async function reload() {
    frame();
    st.rows = []; st.next = '';
    holdHeight();
    $('br-list').innerHTML = '';
    renderChips();
    await load();
  }

  async function load(cursor = '') {
    const seq = ++st.seq;
    st.loading = true;
    const list = $('br-list');
    list.setAttribute('aria-busy', 'true');
    if (!cursor) { holdHeight(); list.innerHTML = '<div class="br-wait"><span class="mg-spin"></span></div>'; }
    try {
      const data = await api(`/memory/${st.tab}?${query(cursor)}`);
      if (seq !== st.seq) return;
      st.off = false;
      $('brain-host').hidden = false;
      const rows = st.tab === 'episodes' ? data.episodes || [] : data.files || [];
      st.rows = cursor ? st.rows.concat(rows) : rows;
      st.next = data.next || '';
      render(!cursor);
    } catch (error) {
      if (seq !== st.seq) return;
      // Before the gateway serves the brain its answer is a 404, or no answer the browser may read at all
      // (an unknown route carries no cross-origin headers): the card stays away, with no notice.
      if (!st.ready) { st.off = true; $('brain-host').hidden = true; return; }
      if (!cursor) { list.innerHTML = '<div class="br-none">–</div>'; releaseHeight(); }
      if (error.status !== 404) showNotice(`Brain not loaded: ${error.message}`, 'error');
    } finally {
      if (seq === st.seq) { st.loading = false; list.setAttribute('aria-busy', 'false'); st.ready = st.ready || !st.off; }
    }
  }

  function more() {
    if (st.loading || !st.next || st.off) return;
    load(st.next);
  }

  function render(fresh) {
    const list = $('br-list');
    const html = st.tab === 'episodes' ? st.rows.map(episodeRow).join('') : st.rows.map(fileRow).join('');
    list.innerHTML = html || '<div class="br-none">–</div>';
    $('br-foot').innerHTML = st.next ? '<span class="mg-spin"></span>' : '';
    if (fresh) $('br-scroll').scrollTop = 0;
    markOpen();
    fitRest();
    releaseHeight();
  }

  // The card shows REST_ROWS rows at rest and ends on the edge of the last of them, whatever heights the rows
  // have (a line that wraps makes a taller row): the height is where the sixth row ends, worked out from the
  // rows themselves, so the rest scrolls and no row is cut by the card's edge. The first rows do not change when
  // more load after them, so the height does not move then; it follows the rows when they re-wrap (the panel
  // opening, the window resizing). While a list loads the card keeps the height it had.
  const REST_ROWS = 6;
  function fitRest() {
    const sc = $('br-scroll'), rows = $('br-list').querySelectorAll('.br-row');
    if (!sc || !rows.length || !rows[0].offsetHeight) return;   // not drawn yet: the observer measures it when it is
    let edge = 'none';
    if (rows.length > REST_ROWS) {
      const top = sc.getBoundingClientRect().top - sc.scrollTop;
      edge = `${Math.ceil(rows[REST_ROWS - 1].getBoundingClientRect().bottom - top)}px`;
    }
    if (sc.style.getPropertyValue('--br-rest') !== edge) sc.style.setProperty('--br-rest', edge);
  }
  function holdHeight() {
    const sc = $('br-scroll');
    if (sc && !sc.style.minHeight) sc.style.minHeight = `${Math.max(sc.offsetHeight, REST_FALLBACK)}px`;
  }
  const releaseHeight = () => { const sc = $('br-scroll'); if (sc) sc.style.minHeight = ''; };
  const REST_FALLBACK = 330;

  // Who, and under it where it was said (a group's title, the chat a reply went to) when the gateway names the place.
  // A gateway that does not name it yet leaves the row exactly as it was.
  const whoCell = (name, place) => place
    ? `<span class="br-who br-who-in"><b>${esc(name || '')}</b><span class="br-in">${esc(place)}</span></span>`
    : `<b class="br-who">${esc(name || '')}</b>`;
  // An exact text is the owner's own words kept as written: the owner's mark, the kind's name, its title as the line.
  const isText = e => e.kind === 'text';
  const textMark = (e, size) => whoMark({ name: e.who?.name || (ctx.ownerName ? ctx.ownerName() : ''), role: 'owner' }, null, size);
  const textTitle = e => e.subject || e.title || '';
  const roles = e => (Array.isArray(e.shared) ? e.shared : [])
    .map(r => (r && typeof r === 'object' ? r.role || r.name || '' : String(r))).filter(Boolean);
  function episodeRow(e) {
    const clip = e.files ? `<span class="br-clip" title="Files">${glyph('clip')}</span>` : '';
    const text = isText(e);
    return `<div class="br-row${e.withheld ? ' is-withheld' : ''}" role="listitem" tabindex="0" data-br-ep="${esc(e.id)}">
      ${text ? textMark(e) : whoMark(e.who, e.where)}
      ${text ? `<b class="br-who">${KIND_TEXT}</b>` : whoCell(e.who?.name, e.withheld ? '' : e.place)}
      <span class="br-line">${e.withheld ? lockLine() : esc(text ? textTitle(e) || e.line || '' : e.line || '')}${clip}</span>
      <time class="br-when" datetime="${esc(String(e.at))}" title="${esc(whenFull(e.at))}">${esc(when(e.at))}</time>
    </div>`;
  }
  // A file row says which file it is: a picture is its own mark, and one line of the words read out of the file is
  // its value (who sent it then sits under the name). Without either the row is as it was.
  function fileRow(f) {
    const pic = f.thumb && !f.withheld;
    const line = !f.withheld && f.line;
    const mark = pic ? `<span class="br-mark br-pic"><img src="${esc(fileHref(f.ref))}" alt="" loading="lazy" decoding="async"></span>`
      : `<span class="br-mark">${stamp(f.kind)}</span>`;
    const name = line
      ? `<span class="br-who br-fname br-who-in"><b>${esc(f.name)}</b><span class="br-in">${esc(f.who?.name || '')}</span></span>`
      : `<b class="br-who br-fname">${esc(f.name)}</b>`;
    return `<div class="br-row br-file-row${f.withheld ? ' is-withheld' : ''}" role="listitem" tabindex="0" data-br-file="${esc(f.ref)}">
      ${mark}
      ${name}
      <span class="br-line">${esc(line || f.who?.name || '')}</span>
      <time class="br-when" title="${esc(whenFull(f.at))}">${esc(when(f.at))}</time>
    </div>`;
  }
  const lockLine = () => `<span class="br-lock">${icon('permissions')}</span>`;

  function renderChips() {
    const chips = [];
    const facets = st.facets || { chats: [] };
    if (st.fact) chips.push(['fact', `${glyph('learned')}${esc(st.factText || 'Fact')}`]);
    if (st.person) chips.push(['person', `${icon('user')}${esc(st.person)}`]);
    if (st.chat) chips.push(['chat', `${icon('chat')}${esc((facets.chats.find(c => c.key === st.chat) || {}).label || 'Chat')}`]);
    if (st.since || st.until) chips.push(['time', `${icon('schedule')}${esc([st.since && when(st.since), st.until && when(st.until)].filter(Boolean).join(' → '))}`]);
    const el = $('br-chips');
    el.innerHTML = chips.map(([k, body]) => `<button type="button" class="br-chip" data-br-clear="${k}">${body}<span class="br-x" aria-label="Clear">${icon('close')}</span></button>`).join('');
    el.classList.toggle('is-on', chips.length > 0);
  }
  function clearFilter(k) {
    if (k === 'fact') { st.fact = ''; st.factText = ''; }
    if (k === 'person') { st.person = ''; $('br-person').value = ''; }
    if (k === 'chat') { st.chat = ''; $('br-chat').value = ''; }
    if (k === 'time') { st.since = ''; st.until = ''; $('br-time').value = ''; $('br-days').hidden = true; }
    reload();
  }

  // ---- the side panel: pushes the list over, never floats ------------------------------------------------------------------------
  function showPanel(html) {
    $('br-layout').classList.add('is-open');
    $('br-side').setAttribute('aria-hidden', 'false');
    $('br-side-body').innerHTML = html;
    const scroll = $('br-side-body').querySelector('.br-side-scroll');
    if (scroll) scroll.scrollTop = 0;
    if (window.matchMedia('(max-width: 1100px)').matches) $('brain-host').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function closePanel() {
    st.open = null;
    const layout = $('br-layout');
    if (!layout) return;
    layout.classList.remove('is-open');
    $('br-side').setAttribute('aria-hidden', 'true');
    markOpen();
  }
  function markOpen() {
    document.querySelectorAll('#br-list [data-br-ep], #br-list [data-br-file]').forEach(r =>
      r.classList.toggle('is-open', !!st.open && (r.dataset.brEp || r.dataset.brFile) === st.open));
  }
  const waitPanel = head => `${head}<div class="br-side-scroll"><div class="br-wait"><span class="mg-spin"></span></div></div>`;
  const closeBtn = '<button type="button" class="mg-close" data-br-close aria-label="Close"><span aria-hidden="true">&times;</span></button>';

  function episodeHead(e, before, after) {
    const text = isText(e);
    const step = (dir, target) => target
      ? `<button type="button" class="br-step" data-br-ep="${esc(target.id)}" aria-label="${dir === 'up' ? 'Earlier' : 'Later'}" title="${dir === 'up' ? 'Earlier' : 'Later'}">${glyph(dir)}</button>`
      : `<span class="br-step is-off" aria-hidden="true">${glyph(dir)}</span>`;
    return `<header class="title-bar br-side-head">
      ${text ? textMark(e, 'lg') : whoMark(e.who, e.where, 'lg')}
      <div class="br-head-text"><h2>${esc(text ? KIND_TEXT : e.who?.name || '')}</h2>
        <span class="br-where">${text ? '' : channelMark(e.where?.channel === 'mail' ? 'email' : e.where?.channel)}${!text && e.where?.label && e.where.label !== e.who?.name ? `<span>${esc(e.where.label)}</span>` : ''}<time title="${esc(whenFull(e.at))}">${esc(whenFull(e.at))}</time></span></div>
      ${before !== undefined ? `<span class="br-steps">${step('up', before)}${step('down', after)}</span>` : ''}${closeBtn}</header>`;
  }

  async function openEpisode(id) {
    st.open = id; markOpen();
    const seq = ++st.panelSeq;
    const known = st.rows.find(r => r.id === id) || { who: { name: '' }, where: {} };
    if (!$('br-layout').classList.contains('is-open') || !$('br-side-body').querySelector('.br-words')) showPanel(waitPanel(episodeHead(known)));
    try {
      const as = asReader();
      const data = await api(`/memory/episode?ref=${encodeURIComponent(id)}${as ? `&${as}` : ''}`);
      if (seq !== st.panelSeq) return;
      const e = data.episode;
      const before = data.before || [], after = data.after || [];
      showPanel(`${episodeHead(e, before[before.length - 1] || null, after[0] || null)}<div class="br-side-scroll"><article class="br-read">
        ${words(e)}
        ${sharesBlock(e)}
        ${accessBlock(e)}
        ${filesBlock(e.files || [], e.mail_files || [])}
        ${factsBlock(e.facts || [])}
        ${threadBlock(e, before, after)}
      </article></div>`);
    } catch (error) {
      if (seq === st.panelSeq) showPanel(`${episodeHead(known)}<div class="br-side-scroll"><div class="br-none">–</div></div>`);
    }
  }

  function words(e) {
    if (e.withheld) return `<div class="br-words is-withheld">${lockLine()}</div>`;
    if (e.kind === 'telegram' && (e.messages || []).length) {
      return `<div class="br-words br-transcript">${e.messages.map(m => `<div class="br-tline${m.who?.role === 'owner' ? ' is-owner' : ''}">
        <span class="br-tl-head"><b>${esc(m.who?.name || '')}</b><time>${esc(clock(m.at))}</time></span>
        <p class="br-text">${esc(m.text || '')}</p></div>`).join('')}</div>`;
    }
    if (isText(e)) {
      return `<div class="br-words is-owner">${textTitle(e) ? `<div class="br-subject">${esc(textTitle(e))}</div>` : ''}${e.text ? `<p class="br-text">${esc(e.text)}</p>` : ''}</div>`;
    }
    const subject = e.kind === 'mail' && e.subject ? `<div class="br-subject">${esc(e.subject)}</div>` : '';
    const body = (e.text || '').trim();
    return `<div class="br-words${e.who?.role === 'bot' ? ' is-bot' : e.who?.role === 'owner' ? ' is-owner' : ''}">${subject}${body ? `<p class="br-text">${esc(body)}</p>` : ''}</div>`;
  }

  const fileHref = (ref, download) => `${ctx.apiBase()}/memory/file?ref=${encodeURIComponent(ref)}${download ? '&download=1' : ''}`;
  function fileChip(f) {
    if (f.withheld) return `<span class="br-fchip is-withheld">${stamp(f.kind)}${lockLine()}</span>`;
    const preview = f.kind === 'photo' && f.inline ? `<img class="br-thumb" src="${esc(fileHref(f.ref))}" alt="" loading="lazy">` : stamp(f.kind);
    return `<a class="br-fchip" href="${esc(fileHref(f.ref, !f.inline))}" ${f.inline ? 'target="_blank" rel="noopener"' : 'download'}>${preview}<span>${esc(f.name)}</span></a>`;
  }
  function filesBlock(files, named) {
    if (!files.length && !named.length) return '';
    const extra = named.filter(n => !files.some(f => f.name === n)).map(n => `<span class="br-fchip is-named">${stamp(kindOf(n))}<span>${esc(n)}</span></span>`);
    return `<section class="br-block"><div class="sub-bar br-sub"><span class="tb-icon">${icon('files')}</span><h3>Files</h3></div>
      <div class="br-files">${files.map(fileChip).join('')}${extra.join('')}</div></section>`;
  }
  function kindOf(name) {
    const n = String(name).toLowerCase();
    return /\.(png|jpe?g|gif|webp|heic)$/.test(n) ? 'photo' : /\.pdf$/.test(n) ? 'pdf' : /\.(xlsx?|csv|numbers)$/.test(n) ? 'sheet'
      : /\.(pptx?|key)$/.test(n) ? 'slides' : /\.(docx?|pages|rtf)$/.test(n) ? 'doc' : 'file';
  }
  // Who can read this episode: its access mark and readers (brainaccess.js).
  // The roles an exact text is shared with, one chip each.
  function sharesBlock(e) {
    const list = isText(e) ? roles(e) : [];
    if (!list.length) return '';
    return `<section class="br-block"><div class="sub-bar br-sub"><span class="tb-icon">${icon('people')}</span><h3>Shared with</h3></div><div class="br-shares">${list.map(r => `<span class="pill">${esc(r)}</span>`).join('')}</div></section>`;
  }
  function accessBlock(e) {
    if (!e.access || !ctx.accessLine) return '';
    return `<section class="br-block"><div class="sub-bar br-sub"><span class="tb-icon">${icon('permissions')}</span><h3>Read by</h3></div>${ctx.accessLine(e, 'episode')}</section>`;
  }
  function factsBlock(facts) {
    if (!facts.length) return '';
    return `<section class="br-block"><div class="sub-bar br-sub"><span class="tb-icon tone-flow">${glyph('learned')}</span><h3>Learned</h3></div>
      <ul class="br-facts">${facts.map(f => `<li class="br-fact${f.invalid ? ' is-ended' : ''}"><p>${esc(f.fact)}</p>
        <span class="br-nodes">${(f.nodes || []).filter(n => n.id && n.name).map(n => `<button type="button" class="br-node" data-br-node="${esc(n.id)}">${icon('graph')}${esc(n.name)}</button>`).join('')}</span></li>`).join('')}</ul></section>`;
  }
  function threadBlock(e, before, after) {
    if (!before.length && !after.length) return '';
    const mini = (x, cls = '') => `<div class="br-mini${cls}" ${x.id !== e.id ? `data-br-ep="${esc(x.id)}" tabindex="0" role="button"` : 'aria-current="true"'}>
      ${whoMark(x.who, x.where)}<span class="br-mini-text"><b>${esc(x.who?.name || '')}</b><span>${x.withheld ? lockLine() : esc(x.line || '')}</span></span><time>${esc(when(x.at))}</time></div>`;
    return `<section class="br-block"><div class="sub-bar br-sub"><span class="tb-icon">${glyph('thread')}</span><h3>Conversation</h3></div>
      <div class="br-thread">${before.map(x => mini(x)).join('')}${mini(e, ' is-current')}${after.map(x => mini(x)).join('')}</div></section>`;
  }

  async function openFile(ref) {
    st.open = ref; markOpen();
    const f = st.rows.find(r => r.ref === ref);
    if (!f) return;
    const head = `<header class="title-bar br-side-head"><span class="br-mark">${stamp(f.kind)}</span>
      <div class="br-head-text"><h2 class="br-wrap">${esc(f.name)}</h2>
      <span class="br-where">${channelMark(f.where?.channel)}<span>${esc(f.who?.name || '')}</span><time>${esc(whenFull(f.at))}</time></span></div>${closeBtn}</header>`;
    if (f.withheld) { showPanel(`${head}<div class="br-side-scroll"><div class="br-words is-withheld">${lockLine()}</div></div>`); return; }
    const src = fileHref(f.ref);
    const view = f.kind === 'photo' && f.inline ? `<img class="br-preview" src="${esc(src)}" alt="">`
      : f.kind === 'audio' && f.inline ? `<audio class="br-preview" controls preload="none" src="${esc(src)}"></audio>`
      : f.kind === 'video' && f.inline ? `<video class="br-preview" controls preload="metadata" src="${esc(src)}"></video>`
      : `<div class="br-bigstamp">${stamp(f.kind)}</div>`;
    const from = f.episode ? `<div class="br-mini" data-br-ep="${esc(f.episode)}" role="button" tabindex="0">${glyph('thread')}<span class="br-mini-text"><b>${esc(f.where?.label || '')}</b></span><time>${esc(when(f.at))}</time></div>` : '';
    showPanel(`${head}<div class="br-side-scroll"><article class="br-read">
      <div class="br-preview-wrap">${view}</div>
      <div class="br-actions">${f.inline ? `<a class="button button-secondary" href="${esc(src)}" target="_blank" rel="noopener">${glyph('open')}Open</a>` : ''}
        <a class="button button-secondary" href="${esc(fileHref(f.ref, true))}" download>${glyph('download')}Download</a></div>
      ${from ? `<section class="br-block"><div class="sub-bar br-sub"><span class="tb-icon">${glyph('thread')}</span><h3>Episode</h3></div>${from}</section>` : ''}
    </article></div>`);
  }

  // From a fact on the graph: the episodes it came from.
  function showFact(factId, text) {
    frame();
    if (st.off) return;
    st.tab = 'episodes';
    document.querySelectorAll('[data-br-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.brTab === 'episodes')));
    st.fact = factId; st.factText = text || '';
    toggleFilters(false);
    closePanel();
    reload();
    $('brain-host').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function refresh() {
    frame();
    if (st.loading) return;
    await reload();
  }

  // For checks: the open episode or file, nothing else.
  window.__brain = { open: () => st.open, rows: () => st.rows.length, next: () => st.next };
  // After an access change on the open episode (brainaccess.js), read it again.
  const reloadPanel = () => { const open = String(st.open || ''); if (open && !open.startsWith('f-')) openEpisode(open); };
  // Another reader picked in View as: the list is that reader's, read again in place.
  function readerChanged() {
    frame();
    closePanel();
    reload();
  }
  return { refresh, showFact, available: () => !st.off, reloadPanel, readerChanged };
}
