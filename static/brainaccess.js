// Who can read the brain, inside the Memory view. The owner (2026-12-14): "i'd like to have a lot of visibility /
// control over permissions for the brain."
//
// Every fact (the graph's side panel, View as) and every episode carries its access mark (owner only, a team's,
// a chat's) and who can read it: people, roles, teams and group chats, as counts at rest and the names after a
// click. The same fold holds the controls: who reads it (as the rules say, owner only, a team, named people and
// chats), forget (a second click confirms) and undo. An override only narrows (the owner, 2026-12-14: "Only
// narrow"): the team and the people and chats on offer are those the rules already let read it (item.rule), and the
// gateway refuses anyone else. View as picks any reader and turns the whole Memory page into that reader's view:
// the Episodes and Files lists and the Graph ask the gateway with the reader (as_kind, as_id) and show only what the
// reader may read, and View as's own list shows what the reader can read, newest first, narrowed by a search when
// one is typed. The owner (the first choice) is the full page again. With a role or a person picked, its memory
// grants open from the title bar, change only
// after a review of what changes and for whom, and every change, here or on a fact, is listed with its undo.
// The gateway answers all of it with the bot's own read rules and keeps the overrides and the change list
// (/memory/readers, /memory/viewas, /memory/access/*, /memory/grants*).

const SVG = body => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const MARKS = {
  owner: ['Owner only', '<rect x="6" y="10.5" width="12" height="9" rx="2"/><path d="M8.6 10.5V8a3.4 3.4 0 0 1 6.8 0v2.5"/><path d="M12 14.2v2"/>'],
  team: ['Team', '<path d="M12 3.8l7 2.6v5.1c0 4.4-3 7.6-7 8.9-4-1.3-7-4.5-7-8.9V6.4z"/><path d="M9 12l2.2 2.2L15.3 10"/>'],
  chat: ['Chat', '<path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3v-3H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/>'],
  readers: ['Named', '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="8.5" r="2.4"/><path d="M15.8 13.6c2.4-.3 4.3 1.2 4.7 4.4"/>'],
  forgotten: ['Forgotten', '<path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l1 12.2h9l1-12.2"/><path d="M10 11v5M14 11v5"/>'],
  default: ['As the rules say', '<path d="M5 12a7 7 0 1 0 2-4.9"/><path d="M5 4v4h4"/>'],
};
const EYE = '<path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z"/><circle cx="12" cy="12" r="2.6"/>';
const SOURCE_WORDS = { recall: 'Recall', tool: 'Run', episodes: 'Run', background: 'Background' };
const KINDS = [['people', 'user', 'People'], ['roles', 'roles', 'Roles'], ['teams', 'permissions', 'Teams'], ['chats', 'groups', 'Group chats']];
const PICK_KINDS = { people: 'person', roles: 'role', teams: 'team', chats: 'chat' };
const MODES = ['default', 'owner', 'team', 'readers'];

export function initBrainAccess(ctx) {
  const { api, post, icon, showNotice } = ctx;
  const esc = ctx.escapeHTML;
  const st = { readers: null, loading: null, pick: 'owner:', q: '', seq: 0, timer: 0, built: false,
    pane: '', grants: null, plan: null, changes: null };
  const $ = id => document.getElementById(id);
  const dateOf = v => {
    if (!v) return '';
    const d = new Date(String(v).replace(/\[UTC\]$/, ''));
    return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  };
  const when = sec => { const d = new Date(Number(sec) * 1000); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d); };

  async function readers() {
    if (st.readers) return st.readers;
    if (!st.loading) st.loading = api('/memory/readers').then(r => (st.readers = r)).catch(() => (st.readers = { people: [], roles: [], teams: [], chats: [] }));
    return st.loading;
  }
  const nameOf = (kind, id) => ((st.readers || {})[kind] || []).find(r => r.id === id)?.name || '';
  // The picked reader as the query the page's other reads carry ('' for the owner: the full view, unchanged).
  const isOwner = () => !st.pick || st.pick.startsWith('owner:');
  function reader() {
    if (isOwner()) return '';
    const [kind, ...rest] = st.pick.split(':');
    return `as_kind=${encodeURIComponent(kind)}&as_id=${encodeURIComponent(rest.join(':'))}`;
  }
  const readerChanged = () => { if (ctx.readerChanged) ctx.readerChanged(); };

  // ---- one fact's or one episode's marks --------------------------------------------------------------------------
  function markTitle(a) {
    const [word] = MARKS[a.mark] || MARKS.owner;
    const where = a.mark === 'team' ? (a.teams || []).join(', ') : a.mark === 'chat' ? (a.chats || []).map(c => c.name).filter(Boolean).join(', ') : '';
    return where ? `${word}: ${where}` : word;
  }
  // The mark drawn: the owner's override when there is one, else the rule's own mark.
  function shown(item) {
    const o = item.override;
    if (o && MARKS[o.mode]) return { mark: o.mode, teams: o.team ? [o.team] : [], chats: [] };
    return item.access || { mark: 'owner' };
  }
  function stampOf(a, pinned = false) {
    const mark = MARKS[(a || {}).mark] ? a.mark : 'owner';
    const title = markTitle(a || { mark });
    return `<span class="ba-mark ba-${mark}${pinned ? ' is-pinned' : ''}" title="${esc(title)}" aria-label="${esc(title)}">${SVG(MARKS[mark][1])}</span>`;
  }
  function counts(r) {
    return KINDS.filter(([k]) => (r[k] || []).length).map(([k, ic]) => `<span class="ba-count">${icon(ic)}<b>${(r[k] || []).length}</b></span>`).join('');
  }
  function names(r) {
    return KINDS.filter(([k]) => (r[k] || []).length).map(([k, ic, title]) => `<div class="ba-group"><h4>${esc(title)}</h4>
      <div class="ba-names">${r[k].map(id => `<span class="ba-name">${icon(ic)}${esc(nameOf(k, id) || '–')}</span>`).join('')}</div></div>`).join('');
  }

  // ---- the controls in the fold -------------------------------------------------------------------------------------
  // What is being chosen, per open line: mode, team, people and chats; kept on the element while it is open.
  function draft(el) {
    try { return JSON.parse(el.dataset.baDraft || 'null'); } catch { return null; }
  }
  function current(el) {
    const o = JSON.parse(el.dataset.baOverride || 'null');
    if (!o || !['owner', 'team', 'readers'].includes(o.mode)) return { mode: 'default', team: '', people: [], chats: [] };
    return { mode: o.mode, team: o.team || '', people: o.people || [], chats: o.chats || [] };
  }
  function chip(kind, id, on, ic) {
    return `<button type="button" class="ba-chip" data-ba-chip="${kind}:${esc(id)}" aria-pressed="${on}">${icon(ic)}${esc(nameOf(kind, id) || id)}</button>`;
  }
  // Who an override may keep: the readers the rules already let read it, a team the rules mark it with, and
  // (so a choice made before overrides only narrowed can be taken off) whoever the open draft still names.
  function choices(el, d) {
    const rule = JSON.parse(el.dataset.baRule || '{}');
    const marked = JSON.parse(el.dataset.baTeams || '[]');
    const keep = (list, extra) => [...new Set([...(list || []), ...extra])];
    return { teams: keep([...(rule.teams || []), ...marked], d.team ? [d.team] : []),
      people: keep(rule.people, d.people), chats: keep(rule.chats, d.chats),
      ok: { teams: new Set([...(rule.teams || []), ...marked]), people: new Set(rule.people || []), chats: new Set(rule.chats || []) } };
  }
  function controls(el) {
    const o = JSON.parse(el.dataset.baOverride || 'null');
    const d = draft(el) || current(el);
    const forgotten = o && o.mode === 'forgotten';
    const c = choices(el, d);
    const none = { team: !c.ok.teams.size, readers: !c.ok.people.size && !c.ok.chats.size };
    const seg = MODES.map(m => `<button type="button" class="ba-seg-btn" data-ba-mode="${m}" aria-pressed="${!forgotten && d.mode === m}"${forgotten || (none[m] && d.mode !== m) ? ' disabled' : ''}>${SVG(MARKS[m === 'readers' ? 'readers' : m][1])}<span>${esc(MARKS[m][0])}</span></button>`).join('');
    let pick = '';
    if (!forgotten && d.mode === 'team') pick = `<div class="ba-chips">${c.teams.map(t => chip('teams', t, d.team === t, 'permissions')).join('')}</div>`;
    if (!forgotten && d.mode === 'readers') {
      pick = `<div class="ba-chips">${c.people.map(p => chip('people', p, d.people.includes(p), 'user')).join('')}</div>
        <div class="ba-chips">${c.chats.map(x => chip('chats', x, d.chats.includes(x), 'groups')).join('')}</div>`;
    }
    const changed = JSON.stringify(d) !== JSON.stringify(current(el));
    const ready = d.mode !== 'team' || c.ok.teams.has(d.team);
    const okReaders = d.mode !== 'readers' || ((d.people.length || d.chats.length)
      && d.people.every(p => c.ok.people.has(p)) && d.chats.every(x => c.ok.chats.has(x)));
    const undo = o && o.audit ? `<button type="button" class="button button-quiet button-small" data-ba-undo="${o.audit}">${icon('undo')}${forgotten ? 'Restore' : 'Undo'}</button>` : '';
    const forget = forgotten ? '' : `<button type="button" class="button button-quiet button-small ba-forget" data-ba-forget>${icon('trash')}${el.dataset.baConfirm ? 'Forget?' : 'Forget'}</button>`;
    return `<div class="ba-ctl"><div class="ba-seg" role="group">${seg}</div>${pick}
      <div class="ba-actions">${changed && ready && okReaders ? `<button type="button" class="button button-secondary button-small" data-ba-save>${icon('check')}Save</button>` : ''}${undo}${forget}</div></div>`;
  }
  function fill(el) {
    const r = JSON.parse(el.dataset.baReaders || '{}');
    const inner = el.querySelector('.ba-fold-in');
    if (inner) inner.innerHTML = names(r) + (el.dataset.baShownHtml || '') + (el.dataset.baHistoryHtml || '') + controls(el);
  }
  // How this fact changed over time (the graph's own valid_at / invalid_at), read when the fold opens.
  async function loadHistory(el) {
    if (el.dataset.baKind !== 'fact' || el.dataset.baHistoryHtml !== undefined) return;
    el.dataset.baHistoryHtml = '';
    try {
      const data = await api(`/memory/fact/history?id=${encodeURIComponent(el.dataset.baId)}`);
      const rows = data.history || [];
      if (rows.length < 2) return;
      el.dataset.baHistoryHtml = `<div class="ba-group is-wide"><h4>History</h4><div class="ba-history">${rows.map(h => {
        const from = dateOf(h.valid) || dateOf(h.learned), to = dateOf(h.invalid) || dateOf(h.expired);
        return `<div class="ba-hist${h.current ? ' is-current' : ''}${h.this ? ' is-this' : ''}"><i></i><span>${esc(h.fact)}</span><time>${esc(from)}${to ? ` → ${esc(to)}` : ''}</time></div>`;
      }).join('')}</div></div>`;
      fill(el);
    } catch { /* the fold stands without it */ }
  }
  // Who this fact was shown to and when (gate/brainreads.py), read when the fold opens.
  async function loadShown(el) {
    if (el.dataset.baKind !== 'fact' || !Number(el.dataset.baShown || 0) || el.dataset.baShownHtml) return;
    try {
      const data = await api(`/memory/reads?fact=${encodeURIComponent(el.dataset.baId)}&limit=40`);
      const owner = ctx.ownerName ? ctx.ownerName() : '';
      const rows = (data.reads || []).map(x => {
        const who = x.owner && !x.group ? (owner || x.who || '-') : (x.who || '-');
        return `<div class="ba-read">${icon(x.group ? 'groups' : 'user')}<span class="ba-read-who">${esc(who)}</span><span class="ba-read-kind">${esc(SOURCE_WORDS[x.source] || '')}</span><time>${esc(when(x.at))}</time></div>`;
      }).join('');
      el.dataset.baShownHtml = rows ? `<div class="ba-group"><h4>Shown to</h4><div class="ba-reads">${rows}</div></div>` : '';
      fill(el);
    } catch { /* the rest of the fold stands without it */ }
  }

  // The access line: the mark, then who else reads it (counts at rest; a click opens the names and the controls).
  function line(item, kind = 'fact') {
    const a = item && item.access;
    if (!a || !item.id) return '';
    const r = item.readers || {};
    const rule = item.rule || {};
    const o = item.override || null;
    const any = KINDS.some(([k]) => (r[k] || []).length);
    const seen = kind === 'fact' ? Number(item.shown || 0) : 0;
    readers().then(() => document.querySelectorAll('.ba-acc[data-ba-pending]').forEach(el => { el.removeAttribute('data-ba-pending'); fill(el); }));
    return `<div class="ba-acc${o && o.mode === 'forgotten' ? ' is-forgotten' : ''}" data-ba-pending data-ba-kind="${kind}" data-ba-id="${esc(item.id)}" data-ba-shown="${seen}"
      data-ba-readers="${esc(JSON.stringify(r))}" data-ba-rule="${esc(JSON.stringify(rule))}" data-ba-teams="${esc(JSON.stringify(a.teams || []))}" data-ba-override="${esc(JSON.stringify(o))}">
      <div class="ba-line"><button type="button" class="ba-mark-btn" data-ba-toggle aria-expanded="false">${stampOf(shown(item), !!o)}</button>${any ? `<button type="button" class="ba-who" data-ba-toggle aria-expanded="false">${counts(r)}${icon('chev')}</button>` : ''}${seen ? `<button type="button" class="ba-seen" data-ba-toggle aria-expanded="false" title="Shown">${SVG(EYE)}<b>${seen}</b></button>` : ''}</div>
      <div class="ba-fold"><div class="ba-fold-in"></div></div></div>`;
  }

  function reloadAround(el) {
    if (el.closest('#mg-side-body')) ctx.reloadGraph && ctx.reloadGraph();
    else if (el.closest('#br-side-body')) ctx.reloadEpisode && ctx.reloadEpisode();
    else if (el.closest('#ba-results')) run();
    if (st.pane === 'changes') loadChanges();
  }
  async function act(el, path, body) {
    try {
      await post(path, body);
      reloadAround(el);
    } catch (error) {
      showNotice(`Access not changed: ${error.message}`, 'error');
    }
  }

  document.addEventListener('click', event => {
    const t = event.target.closest('[data-ba-toggle], [data-ba-mode], [data-ba-chip], [data-ba-save], [data-ba-undo], [data-ba-forget]');
    if (!t) return;
    const acc = t.closest('.ba-acc');
    if (!acc) return;
    if (t.matches('[data-ba-toggle]')) {
      const open = !acc.classList.contains('is-open');
      if (open) { fill(acc); loadShown(acc); loadHistory(acc); }
      acc.classList.toggle('is-open', open);
      acc.querySelectorAll('[data-ba-toggle]').forEach(b => b.setAttribute('aria-expanded', String(open)));
      return;
    }
    const target = { target: acc.dataset.baKind, id: acc.dataset.baId };
    if (t.matches('[data-ba-mode]')) {
      const d = draft(acc) || current(acc);
      d.mode = t.dataset.baMode;
      acc.dataset.baDraft = JSON.stringify(d); fill(acc); return;
    }
    if (t.matches('[data-ba-chip]')) {
      const d = draft(acc) || current(acc);
      const [kind, ...rest] = t.dataset.baChip.split(':'); const id = rest.join(':');
      if (kind === 'teams') d.team = d.team === id ? '' : id;
      else { const list = d[kind]; const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); else list.push(id); }
      acc.dataset.baDraft = JSON.stringify(d); fill(acc); return;
    }
    if (t.matches('[data-ba-save]')) {
      const d = draft(acc) || current(acc);
      delete acc.dataset.baDraft;
      act(acc, '/memory/access/set', { ...target, mode: d.mode, team: d.team, people: d.people, chats: d.chats }); return;
    }
    if (t.matches('[data-ba-undo]')) { act(acc, '/memory/access/undo', { id: Number(t.dataset.baUndo) }); return; }
    if (t.matches('[data-ba-forget]')) {
      if (!acc.dataset.baConfirm) {
        acc.dataset.baConfirm = '1'; fill(acc);
        setTimeout(() => { if (acc.isConnected && acc.dataset.baConfirm) { delete acc.dataset.baConfirm; fill(acc); } }, 5000);
        return;
      }
      delete acc.dataset.baConfirm;
      act(acc, '/memory/access/forget', { ...target, confirm: 'forget' });
    }
  });

  // ---- View as ---------------------------------------------------------------------------------------------------
  function frame() {
    const host = $('viewas-host');
    if (!host || st.built) return host;
    st.built = true;
    // Whose view the page is: on the page's header, since the graph, the episodes and the files are all that reader's.
    const slot = $('reader-slot');
    if (slot) slot.innerHTML = '<label class="ba-pick"><span>View as</span><select id="ba-reader" aria-label="View as"></select></label>';
    host.innerHTML = `<section class="ba-card" id="ba-card">
      <div class="part-bar">
        <label class="mg-search">${icon('search')}<input id="ba-q" type="search" autocomplete="off" spellcheck="false" aria-label="Search as this reader"></label>
        <button type="button" class="button button-quiet" id="ba-grants-btn" data-ba-pane="grants" aria-pressed="false" hidden>Grants</button>
        <button type="button" class="button button-quiet" data-ba-pane="changes" aria-pressed="false">Changes</button>
      </div>
      <div class="ba-pane" id="ba-pane"><div class="ba-pane-in" id="ba-pane-in"></div></div>
      <div class="ba-results" id="ba-results"></div>
    </section>`;
    $('ba-reader').addEventListener('change', () => { st.pick = $('ba-reader').value; pickChanged(); run(); readerChanged(); });
    $('ba-q').addEventListener('input', () => { clearTimeout(st.timer); st.timer = setTimeout(() => { st.q = $('ba-q').value.trim(); run(); }, 350); });
    host.addEventListener('click', paneClick);
    return host;
  }
  function options(r) {
    const owner = ctx.ownerName ? ctx.ownerName() : '';
    const group = (k, title) => (r[k] || []).length ? `<optgroup label="${esc(title)}">${r[k].map(x => `<option value="${PICK_KINDS[k]}:${esc(x.id)}">${esc(x.name || '–')}</option>`).join('')}</optgroup>` : '';
    return `<option value="owner:">${esc(owner || 'Owner')}</option>${KINDS.map(([k, , t]) => group(k, t)).join('')}`;
  }
  async function refresh() {
    const host = frame();
    if (!host) return;
    st.readers = null; st.loading = null;
    const r = await readers();
    const sel = $('ba-reader');
    sel.innerHTML = options(r);
    const was = st.pick;
    if ([...sel.options].some(o => o.value === st.pick)) sel.value = st.pick; else st.pick = sel.value;
    pickChanged();
    if (st.q || !isOwner()) run(); else clearResults();
    if (st.pick !== was) readerChanged();      // the picked reader is gone: the page is the full view again
  }
  function factRow(f) {
    const from = dateOf(f.valid) || dateOf(f.learned), to = dateOf(f.invalid);
    return `<article class="ba-fact${f.invalid ? ' is-ended' : ''}"><p class="ba-text">${esc(f.fact)}</p>
      <div class="ba-meta">${from ? `<span class="mg-date">${esc(from)}</span>` : ''}${to ? `<span class="mg-date is-end">→ ${esc(to)}</span>` : ''}</div>
      ${line(f)}</article>`;
  }
  function clearResults() { const el = $('ba-results'); if (el) { el.innerHTML = ''; el.classList.remove('has-rows'); } }
  // What the picked reader can read: newest first with no search, the search's facts with one. The owner with no
  // search has no list (the whole page is his).
  async function run() {
    const box = $('ba-results');
    if (!box) return;
    const seq = ++st.seq;
    if (!st.q && isOwner()) { clearResults(); return; }
    box.classList.add('has-rows');
    if (!box.querySelector('.ba-fact')) box.innerHTML = '<div class="mg-facts-wait"><span class="mg-spin"></span></div>';
    const [kind, ...rest] = st.pick.split(':');
    try {
      const data = await api(`/memory/viewas?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(rest.join(':'))}&q=${encodeURIComponent(st.q)}`);
      if (seq !== st.seq) return;
      const open = new Set([...box.querySelectorAll('.ba-acc.is-open')].map(el => el.dataset.baId));
      box.innerHTML = (data.facts || []).map(factRow).join('') || '<div class="mg-none">–</div>';
      reopen(box, open);
    } catch (error) {
      if (seq !== st.seq) return;
      box.innerHTML = '<div class="mg-none">–</div>';
      if (error.status !== 404) showNotice(`View as failed: ${error.message}`, 'error');
    }
  }
  // Lines that were open before a reload stay open (after a change made from inside them).
  function reopen(root, ids) {
    if (!ids.size) return;
    readers().then(() => root.querySelectorAll('.ba-acc').forEach(el => {
      if (!ids.has(el.dataset.baId)) return;
      el.removeAttribute('data-ba-pending'); fill(el); el.classList.add('is-open');
      el.querySelectorAll('[data-ba-toggle]').forEach(b => b.setAttribute('aria-expanded', 'true'));
    }));
  }

  // ---- the panes under the title bar: memory grants of the picked role or person, and every change ------------
  function pickChanged() {
    const kind = st.pick.split(':')[0];
    const pick = $('ba-reader') && $('ba-reader').closest('.ba-pick');
    if (pick) pick.classList.toggle('is-as', !isOwner());
    const btn = $('ba-grants-btn');
    if (btn) btn.hidden = !(kind === 'role' || kind === 'person');
    st.grants = null; st.plan = null;
    if (st.pane === 'grants') { if (btn && !btn.hidden) loadGrants(); else setPane(''); }
  }
  function setPane(name) {
    st.pane = name;
    document.querySelectorAll('[data-ba-pane]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.baPane === name)));
    $('ba-pane').classList.toggle('is-open', !!name);
    if (name === 'changes') loadChanges();
    if (name === 'grants') loadGrants();
  }
  const paneBody = html => { const el = $('ba-pane-in'); if (el) el.innerHTML = html; };
  async function loadChanges() {
    try {
      const data = await api('/memory/access/changes?limit=60');
      st.changes = data.changes || [];
    } catch { st.changes = []; }
    if (st.pane !== 'changes') return;
    paneBody(st.changes.length ? `<div class="ba-changes">${st.changes.map(c => {
      const mark = c.action === 'forget' ? 'forgotten' : c.kind === 'role' || c.kind === 'person' ? 'readers' : (MARKS[c.mode] ? c.mode : 'default');
      return `<div class="ba-change${c.action === 'undo' ? ' is-undo' : ''}">${stampOf({ mark })}<span class="ba-change-about">${esc(c.about || '–')}</span>
        <time>${esc(when(c.at))}</time>${c.undo ? `<button type="button" class="button button-quiet button-small" data-ba-change-undo="${c.id}">${icon('undo')}Undo</button>` : '<span></span>'}</div>`;
    }).join('')}</div>` : '<div class="mg-none">–</div>');
  }
  const GRANT_WORDS = { all: 'Every chat', groups: 'Group chats' };
  function grantName(token, offer) {
    if (GRANT_WORDS[token]) return GRANT_WORDS[token];
    const o = (offer || []).find(x => x.token === token);
    return (o && o.name) || token.split(':').slice(1).join(':') || token;
  }
  async function loadGrants() {
    const [kind, ...rest] = st.pick.split(':');
    if (kind !== 'role' && kind !== 'person') return;
    try {
      st.grants = await api(`/memory/grants?kind=${kind}&id=${encodeURIComponent(rest.join(':'))}`);
      st.grants.want = [...st.grants.held];
    } catch (error) { st.grants = null; paneBody('<div class="mg-none">–</div>'); return; }
    st.plan = null;
    drawGrants();
  }
  function drawGrants() {
    const g = st.grants;
    if (!g || st.pane !== 'grants') return;
    const chipFor = t => `<button type="button" class="ba-chip" data-ba-grant="${esc(t)}" aria-pressed="${g.want.includes(t)}">${esc(grantName(t, g.offer))}</button>`;
    const tokens = [...new Set([...g.offer.map(o => o.token), ...g.held])];
    const changed = JSON.stringify([...g.want].sort()) !== JSON.stringify([...g.held].sort());
    let review = '';
    if (st.plan) {
      const p = st.plan;
      review = `<div class="ba-review">
        ${p.add.length ? `<div class="ba-group"><h4>Adds</h4><div class="ba-names">${p.add.map(t => `<span class="ba-name is-add">${esc(grantName(t, g.offer))}</span>`).join('')}</div></div>` : ''}
        ${p.remove.length ? `<div class="ba-group"><h4>Takes away</h4><div class="ba-names">${p.remove.map(t => `<span class="ba-name is-remove">${esc(grantName(t, g.offer))}</span>`).join('')}</div></div>` : ''}
        ${(p.lost || []).length ? `<div class="ba-group"><h4>Also lost</h4><div class="ba-names">${p.lost.map(t => `<span class="ba-name is-remove">${esc(grantName(t, g.offer))}</span>`).join('')}</div></div>` : ''}
        ${(p.people || []).length ? `<div class="ba-group"><h4>People</h4><div class="ba-names">${p.people.map(n => `<span class="ba-name">${icon('user')}${esc(n)}</span>`).join('')}</div></div>` : ''}
        <div class="ba-actions"><button type="button" class="button button-primary button-small" data-ba-grants-apply>${icon('check')}Confirm</button><button type="button" class="button button-quiet button-small" data-ba-grants-back>${icon('back')}Back</button></div></div>`;
    }
    paneBody(`<div class="ba-grants"><div class="ba-chips">${tokens.map(chipFor).join('')}</div>
      ${st.plan ? review : `<div class="ba-actions">${changed ? `<button type="button" class="button button-secondary button-small" data-ba-grants-review>${icon('search')}Review</button>` : ''}</div>`}</div>`);
  }
  async function paneClick(event) {
    const t = event.target.closest('[data-ba-pane], [data-ba-change-undo], [data-ba-grant], [data-ba-grants-review], [data-ba-grants-apply], [data-ba-grants-back]');
    if (!t) return;
    if (t.matches('[data-ba-pane]')) { setPane(st.pane === t.dataset.baPane ? '' : t.dataset.baPane); return; }
    if (t.matches('[data-ba-change-undo]')) {
      try { await post('/memory/access/undo', { id: Number(t.dataset.baChangeUndo) }); } catch (error) { showNotice(`Not undone: ${error.message}`, 'error'); }
      loadChanges(); if (st.q || !isOwner()) run(); ctx.reloadGraph && ctx.reloadGraph(); return;
    }
    const g = st.grants;
    if (!g) return;
    if (t.matches('[data-ba-grant]')) {
      const tok = t.dataset.baGrant; const i = g.want.indexOf(tok);
      if (i >= 0) g.want.splice(i, 1); else g.want.push(tok);
      st.plan = null; drawGrants(); return;
    }
    if (t.matches('[data-ba-grants-back]')) { st.plan = null; drawGrants(); return; }
    const body = { kind: g.kind, id: g.id, grants: g.want };
    if (t.matches('[data-ba-grants-review]')) {
      try { st.plan = await post('/memory/grants/preview', body); drawGrants(); } catch (error) { showNotice(`Grants not reviewed: ${error.message}`, 'error'); }
      return;
    }
    if (t.matches('[data-ba-grants-apply]')) {
      try {
        await post('/memory/grants/apply', { ...body, token: st.plan.token });
        st.readers = null; st.loading = null;
        await loadGrants(); run(); readerChanged();
      } catch (error) { showNotice(`Grants not changed: ${error.message}`, 'error'); }
    }
  }

  return { refresh, line, stamp: stampOf, reader };
}
