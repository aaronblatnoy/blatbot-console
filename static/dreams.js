// Dreams, inside the Memory view under the graph: one row per night the assistant reviewed its own
// traces and tidied its memory (gate/dream.py on the bot). A row shows the night and its changes as
// chips by kind; a click opens a side panel that pushes the card over, with every change's before and
// after, its evidence and an undo (or apply, for a proposal). "Dream now" starts one; "Dry run" shows
// what one would do and changes nothing.
// Loaded by console.js, which hands over its helpers; nothing here touches another view.

const KINDS = {
  retire: { ic: 'archive', name: 'Retired' },
  add: { ic: 'plus', name: 'Added' },
  lesson: { ic: 'notes', name: 'Lessons' },
  goal: { ic: 'tasks', name: 'Goals' },
  merge: { ic: 'merge', name: 'Merges' },
};
const REASONS = { unsourced: 'Unsourced', self_words: 'Own words', duplicate: 'Duplicate', stale: 'Replaced', contradicted: 'Contradicted' };
const STATUS = { applied: ['Applied', 'done'], proposed: ['Proposed', 'waiting'], undone: ['Undone', 'muted'], dismissed: ['Dismissed', 'muted'], failed: ['Failed', 'failed'] };
const OUTCOME = { done: ['Done', 'done'], running: ['Running', 'running'], failed: ['Failed', 'failed'], interrupted: ['Cut off', 'failed'] };
const READS = [['requests', 'Requests'], ['failed', 'Failed'], ['stuck', 'Stuck'], ['declined', 'Declined'], ['lapsed', 'Lapsed'], ['edited', 'Edited'],
  ['denials', 'Denials'], ['tool_errors', 'Tool errors'], ['owner_messages', 'Your messages'], ['episodes', 'Episodes'], ['facts', 'Facts'],
  ['related', 'Older facts'], ['backlog', 'Backlog'], ['foreign_episodes', 'Unmatched episodes'], ['goals', 'Goals']];

export function initDreams(ctx) {
  const { api, post, icon, showNotice } = ctx;
  const esc = ctx.escapeHTML;
  const dr = { data: null, panel: null, detail: null, busy: new Set(), dry: null, loading: false, poll: 0 };
  const $ = id => document.getElementById(id);

  function frame() {
    const host = $('dreams-host');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    host.innerHTML = `<div class="dr-layout" id="dr-layout">
      <section class="dr-card" id="dr-card">
        <div class="part-bar dr-tools" id="dr-tools"></div>
        <div class="dr-table" id="dr-table"><div class="dr-empty"><span class="dr-spin"></span></div></div>
      </section>
      <aside class="dr-side" id="dr-side" aria-hidden="true"><div class="dr-side-inner"><div id="dr-side-body"></div></div></aside>
    </div>`;
    host.addEventListener('click', onClick);
    host.addEventListener('keydown', event => {
      if (event.key === 'Escape' && dr.panel) closePanel();
    });
    return host;
  }

  // ---- Loading ----------------------------------------------------------------------------------------------
  async function refresh({ throwOnError = false } = {}) {
    if (!frame() || dr.loading) return;
    dr.loading = true;
    try {
      dr.data = await api('/dreams?limit=30');
      render();
      if (!dr.addressRead) {
        dr.addressRead = true;
        const q = new URLSearchParams(location.search);
        if (Number(q.get('night'))) openNight(Number(q.get('night')), Object.hasOwn(KINDS, q.get('kind')) ? q.get('kind') : '');
      }
      if (dr.panel && dr.panel.kind === 'night') await loadNight(dr.panel.id, { quiet: true });
      if (dr.data.running) schedulePoll();
    } catch (error) {
      dr.data = null;
      $('dr-table').innerHTML = `<div class="dr-empty">${icon('dream')}</div>`;
      if (throwOnError && error.status !== 503) showNotice(`Dreams not loaded: ${error.message}`, 'error');
    } finally { dr.loading = false; }
  }
  function schedulePoll() {
    clearTimeout(dr.poll);
    dr.poll = setTimeout(() => { if (document.getElementById('dreams-host')?.offsetParent !== null) refresh(); }, 4000);
  }

  // ---- The card: one row per night, its changes as chips by kind --------------------------------------------------
  // Where a night or a change stands, as the console's one plain word; what simply went as it should says nothing.
  const TONE = { waiting: 'wait', running: 'run', failed: 'bad', muted: 'off' };
  const stamp = (label, tone) => (tone === 'done' ? '' : `<span class="st dr-stamp" data-tone="${TONE[tone] || 'off'}">${esc(label)}</span>`);
  const day = date => { const d = new Date(`${date}T12:00:00`); return Number.isNaN(d.getTime()) ? date : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(d); };
  const when = ts => ts ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ts * 1000)) : '–';
  // Each chip is a button of its own: it opens its night at that kind's changes.
  function chips(byKind, nightId, { compact = false } = {}) {
    const out = [];
    for (const [kind, meta] of Object.entries(KINDS)) {
      const s = byKind[kind];
      if (!s) continue;
      const live = (s.applied || 0) + (s.proposed || 0);
      const back = (s.undone || 0) + (s.dismissed || 0) + (s.failed || 0);
      if (!live && !back) continue;
      const proposed = s.proposed ? ' is-proposed' : '';
      out.push(`<button type="button" class="dr-chip${proposed}" data-kind="${kind}" data-dr-night="${nightId}" data-dr-kind="${kind}">${compact ? icon(meta.ic) : `<b>${esc(meta.name)}</b>`}<span>${live}</span>${back ? `<i>${back}</i>` : ''}</button>`);
    }
    return out.join('');
  }
  function render() {
    const d = dr.data;
    if (!d) return;
    const running = d.running;
    $('dr-tools').innerHTML = `${d.mode === 'propose' ? stamp('Propose', 'waiting') : stamp('Apply', 'done')}
      <span class="fig dr-next" title="${esc(when(d.next))}"><span>Nightly</span><b>${esc(d.time)}</b></span>
      <button type="button" class="button button-quiet" data-dr-dry${dr.dry === 'loading' ? ' disabled' : ''}>Dry run</button>
      <button type="button" class="button button-secondary" data-dr-start${running ? ' disabled' : ''}>Dream now</button>`;
    // A redraw replaces the buttons: the one that had the keyboard gets it back.
    const had = document.activeElement?.closest?.('#dr-table') ? document.activeElement.dataset : null;
    const rows = (d.dreams || []).map(n => {
      const [label, tone] = OUTCOME[n.outcome] || [n.outcome, 'muted'];
      const open = dr.panel && dr.panel.kind === 'night' && dr.panel.id === n.id ? ' is-open' : '';
      const read = n.read || {};
      return `<div class="dr-row dr-night${open}" data-dr-row="${n.id}">
        <button type="button" class="dr-hit" data-dr-night="${n.id}" aria-label="${esc(`${n.date} ${n.time}`)}"${open ? ' aria-expanded="true"' : ' aria-expanded="false"'}></button>
        <span class="dr-date"><b>${esc(day(n.date))}</b><span>${esc(n.time)}</span></span>
        <span class="dr-cell num">${esc(read.requests ?? '')}</span>
        <span class="dr-cell num">${esc(read.facts ?? '')}</span>
        <span class="dr-chips">${chips(n.chips, n.id)}</span>
        <span class="dr-cell end">${stamp(label, tone)}</span>
      </div>`;
    }).join('');
    $('dr-table').innerHTML = `<div class="dr-row dr-night dr-head" aria-hidden="true"><span>Night</span><span class="num">Requests</span><span class="num">Facts</span><span>Changes</span><span class="end"></span></div>
      ${rows || '<div class="dr-empty">–</div>'}`;
    if (had?.drNight) $('dr-table').querySelector(`[data-dr-night="${had.drNight}"]${had.drKind ? `[data-dr-kind="${had.drKind}"]` : ':not([data-dr-kind])'}`)?.focus({ preventScroll: true });
  }

  // ---- The side panel: pushes the card over, never floats ----------------------------------------------------------
  function openPanel(panel) {
    dr.panel = panel;
    if (panel.kind !== 'night') dr.focusKind = '';
    writeAddress();
    $('dr-layout').classList.add('is-open');
    $('dr-side').setAttribute('aria-hidden', 'false');
    render();
  }
  function closePanel() {
    dr.panel = null; dr.detail = null; dr.kind = ''; dr.focusKind = '';
    writeAddress();
    const layout = $('dr-layout'); if (!layout) return;
    layout.classList.remove('is-open');
    $('dr-side').setAttribute('aria-hidden', 'true');
    render();
  }
  const head = (title, sub) => `<header class="dr-side-head"><span class="dr-mark">${icon('dream')}</span><div><h2>${esc(title)}</h2>${sub || ''}</div>
    <button type="button" class="dr-close" data-dr-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>`;
  const wait = () => '<div class="dr-wait"><div class="dr-progress"><i></i></div></div>';

  async function openNight(id, kind = '') {
    dr.kind = kind; dr.focusKind = kind;
    openPanel({ kind: 'night', id });
    $('dr-side-body').innerHTML = head('', '') + wait();
    await loadNight(id);
  }
  async function loadNight(id, { quiet = false } = {}) {
    try {
      const data = await api(`/dreams/changes?id=${encodeURIComponent(id)}`);
      if (!dr.panel || dr.panel.kind !== 'night' || dr.panel.id !== id) return;
      dr.detail = data;
      renderNight();
    } catch (error) {
      if (!quiet) showNotice(`Dream not loaded: ${error.message}`, 'error');
    }
  }
  function readGrid(read) {
    const cells = READS.filter(([k]) => read && read[k] !== undefined && read[k] !== null && typeof read[k] !== 'object')
      .map(([k, name]) => `<span class="dr-kv"><span>${esc(name)}</span><b>${esc(read[k])}</b></span>`).join('');
    return cells ? `<div class="dr-read">${cells}</div>` : '';
  }
  function renderNight() {
    const { dream, changes } = dr.detail;
    // A redraw of the same night (a live refresh, an undo) keeps the list where it was scrolled to.
    const kept = document.querySelector('#dr-side-body .dr-side-scroll')?.scrollTop || 0;
    const [label, tone] = OUTCOME[dream.outcome] || [dream.outcome, 'muted'];
    const groups = Object.keys(KINDS).map(kind => {
      const list = changes.filter(c => c.kind === kind);
      if (!list.length) return '';
      return `<div class="dr-group" data-dr-group="${kind}"><h3>${icon(KINDS[kind].ic)}${esc(KINDS[kind].name)}</h3>${list.map(changeRow).join('')}</div>`;
    }).join('');
    const errors = (dream.errors || []).length
      ? `<details class="dr-more"><summary>${icon('stuck')}Errors</summary>${dream.errors.map(e => `<p class="dr-plain">${esc(e)}</p>`).join('')}</details>` : '';
    $('dr-side-body').innerHTML = head(`${dream.date} ${dream.time}`, `<span class="dr-sub">${stamp(label, tone)}${dream.mode === 'propose' ? stamp('Propose', 'waiting') : ''}</span>`)
      + `<div class="dr-side-scroll">${readGrid(dream.read)}${groups || '<div class="dr-empty">–</div>'}${errors}</div>`;
    if (kept) document.querySelector('#dr-side-body .dr-side-scroll').scrollTop = kept;
    showKind();
  }
  // A chip opened this night at one kind of change: that group comes to the top of the panel's list, once.
  function showKind() {
    const kind = dr.kind;
    if (!kind) return;
    dr.kind = '';
    const scroller = document.querySelector('#dr-side-body .dr-side-scroll');
    const group = scroller?.querySelector(`[data-dr-group="${kind}"]`);
    if (!scroller || !group) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({ top: scroller.scrollTop + group.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 4, behavior: reduce ? 'auto' : 'smooth' });
  }
  // The address carries the open night (?night=<id>&kind=<kind>) so a reload comes back to it.
  function writeAddress() {
    const url = new URL(location.href);
    const night = dr.panel && dr.panel.kind === 'night' ? dr.panel.id : '';
    if (night) url.searchParams.set('night', night); else url.searchParams.delete('night');
    if (night && dr.focusKind) url.searchParams.set('kind', dr.focusKind); else url.searchParams.delete('kind');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }

  function factBox(f, { struck = false } = {}) {
    if (!f) return '';
    return `<div class="dr-fact${struck ? ' is-struck' : ''}">
      <div class="dr-fact-top"><b>${esc(f.subject || '')}</b><span class="dr-rel">${esc(f.relation || '')}</span><b>${esc(f.object || '')}</b></div>
      <p>${esc(f.fact || '')}</p></div>`;
  }
  function evidence(ev) {
    const reqs = (ev.requests || []).map(id => `<span class="dr-ev">${icon('runs')}#${esc(id)}</span>`);
    const msgs = (ev.messages || []).slice(0, 6).map(id => `<span class="dr-ev">${icon('chat')}${esc(id)}</span>`);
    return reqs.length || msgs.length ? `<div class="dr-evs">${reqs.join('')}${msgs.join('')}</div>` : '';
  }
  function controls(c, { dry = false } = {}) {
    if (dry) return '';
    const busy = dr.busy.has(c.id) ? ' disabled' : '';
    if (c.status === 'applied') return `<button type="button" class="dr-btn" data-dr-undo="${c.id}"${busy}>${icon('undo')}Undo</button>`;
    if (c.status === 'proposed') return `<button type="button" class="dr-btn is-go" data-dr-apply="${c.id}"${busy}>${icon('check')}Apply</button><button type="button" class="dr-btn" data-dr-dismiss="${c.id}"${busy}>${icon('trash')}</button>`;
    if (c.status === 'undone' || c.status === 'dismissed' || c.status === 'failed') return `<button type="button" class="dr-btn" data-dr-apply="${c.id}"${busy}>${icon('refresh')}Apply</button>`;
    return '';
  }
  function body(c) {
    const b = c.before || {}, a = c.after || {};
    if (c.kind === 'retire') {
      return `${factBox(b, { struck: c.status === 'applied' })}
        <div class="dr-after">${stamp(REASONS[c.reason] || c.reason, 'muted')}${a.by ? `<span class="dr-by">${icon('external')}</span>` : ''}</div>
        ${a.by ? factBox(a.by) : ''}`;
    }
    if (c.kind === 'add') return factBox({ subject: a.subject, relation: a.relation, object: a.object, fact: a.fact });
    if (c.kind === 'lesson') return `<div class="dr-note">${icon('notes')}<span>${esc(a.text || '')}</span></div>`;
    if (c.kind === 'goal') {
      const list = items => `<ul class="dr-list">${(items || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
      return `<div class="dr-goal"><b>${esc(a.title || b.title || '')}</b><div class="dr-ba"><div class="is-before">${list(b.checklist)}</div><div>${list(a.checklist)}</div></div></div>`;
    }
    if (c.kind === 'merge') {
      return `<div class="dr-merge"><span class="dr-who is-gone">${icon(b.what === 'person' ? 'user' : 'graph')}${esc(b.merge || '')}</span>
        <span class="dr-arrow">${icon('merge')}</span><span class="dr-who">${icon(b.what === 'person' ? 'user' : 'graph')}${esc(b.keep || '')}</span></div>`;
    }
    return '';
  }
  function changeRow(c, opts = {}) {
    const [label, tone] = opts.dry ? (c.verdict === 'apply' ? ['Would apply', 'done'] : ['Would propose', 'waiting']) : (STATUS[c.status] || [c.status, 'muted']);
    const why = (c.after && c.after.why) ? `<details class="dr-more"><summary>${icon('notes')}</summary><p class="dr-plain">${esc(c.after.why)}</p></details>` : '';
    return `<div class="dr-change" data-dr-change="${c.id || ''}">
      <div class="dr-change-top">${stamp(label, tone)}<span class="dr-ctl">${controls(c, opts)}</span></div>
      ${body(c)}${evidence(c.evidence || {})}${why}
    </div>`;
  }

  // ---- Actions ------------------------------------------------------------------------------------------------------------
  async function act(path, id) {
    dr.busy.add(id); if (dr.detail) renderNight();
    try {
      await post(path, { change: id });
      if (dr.panel && dr.panel.kind === 'night') await loadNight(dr.panel.id, { quiet: true });
      dr.data = await api('/dreams?limit=30'); render();
    } catch (error) {
      showNotice(`Not changed: ${error.message}`, 'error', 8000);
    } finally { dr.busy.delete(id); if (dr.detail && dr.panel && dr.panel.kind === 'night') renderNight(); }
  }
  async function start() {
    try {
      const out = await post('/dreams/start', {});
      await refresh();
      if (out.id) openNight(out.id);
    } catch (error) { showNotice(`Dream not started: ${error.message}`, 'error', 8000); }
  }
  async function dryRun() {
    dr.dry = 'loading'; render();
    openPanel({ kind: 'dry' });
    $('dr-side-body').innerHTML = head('Dry run', '') + wait();
    try {
      const out = await post('/dreams/dry', {});
      if (!dr.panel || dr.panel.kind !== 'dry') return;
      const would = (out.would || []).filter(c => c.verdict !== 'refuse');
      const refused = (out.would || []).length - would.length;
      const groups = Object.keys(KINDS).map(kind => {
        const list = would.filter(c => c.kind === kind);
        return list.length ? `<div class="dr-group"><h3>${icon(KINDS[kind].ic)}${esc(KINDS[kind].name)}</h3>${list.map(c => changeRow(c, { dry: true })).join('')}</div>` : '';
      }).join('');
      $('dr-side-body').innerHTML = head('Dry run', `<span class="dr-sub">${out.mode === 'propose' ? stamp('Propose', 'waiting') : stamp('Apply', 'done')}${refused ? `<span class="dr-kv is-inline"><span>Refused</span><b>${refused}</b></span>` : ''}</span>`)
        + `<div class="dr-side-scroll">${readGrid(out.read)}${groups || '<div class="dr-empty">–</div>'}</div>`;
    } catch (error) {
      if (dr.panel && dr.panel.kind === 'dry') closePanel();
      showNotice(`Dry run failed: ${error.message}`, 'error', 8000);
    } finally { dr.dry = null; render(); }
  }
  function onClick(event) {
    const t = event.target;
    if (t.closest('[data-dr-close]')) { closePanel(); return; }
    if (t.closest('[data-dr-start]')) { start(); return; }
    if (t.closest('[data-dr-dry]')) { dryRun(); return; }
    const undo = t.closest('[data-dr-undo]'); if (undo) { act('/dreams/undo', Number(undo.dataset.drUndo)); return; }
    const apply = t.closest('[data-dr-apply]'); if (apply) { act('/dreams/apply', Number(apply.dataset.drApply)); return; }
    const dismiss = t.closest('[data-dr-dismiss]'); if (dismiss) { act('/dreams/dismiss', Number(dismiss.dataset.drDismiss)); return; }
    const hit = t.closest('[data-dr-night]');
    if (!hit) return;
    const id = Number(hit.dataset.drNight), kind = hit.dataset.drKind || '';
    const same = dr.panel && dr.panel.kind === 'night' && dr.panel.id === id;
    if (same && kind) { dr.kind = kind; dr.focusKind = kind; showKind(); writeAddress(); }
    else if (same) closePanel();
    else openNight(id, kind);
  }

  return { refresh };
}
