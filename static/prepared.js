import { tabsHTML, listHTML, ACTIONS_PAGE } from './actions.js?v=pa1';

// The Proactive view: what Blatbot does on its own from the feeds it watches. Each row is one
// prepared action (the work done, the one write held for a yes, how it ended); the sources are
// shown with their health and can be switched or dry-run; the settings change in place.
// Loaded by console.js, which hands over its helpers; nothing here touches another view.

const OUTCOMES = {
  preparing: { word: 'Preparing', tone: 'running', mark: 'M12 7.5V12l3 2' },
  pending: { word: 'Asked', tone: 'waiting', mark: 'M7 12h8M12 8l4 4-4 4' },
  done: { word: 'Done', tone: 'done', mark: 'M8.5 12.5l2.6 2.6 4.6-5' },
  taken: { word: 'Taken', tone: 'done', mark: 'M7.5 12.5l2.4 2.4 3.2-3.6M12 14.6l1.3 1.3 3.6-4' },
  declined: { word: 'Declined', tone: 'failed', mark: 'M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6' },
  lapsed: { word: 'Lapsed', tone: 'muted', mark: 'M8.5 12h7' },
  failed: { word: 'Failed', tone: 'failed', mark: 'M12 7.8v5M12 15.8v.4' },
};
const VERDICTS = { act: { word: 'Act', tone: 'waiting', mark: OUTCOMES.pending.mark }, tell: { word: 'Tell', tone: 'running', mark: OUTCOMES.preparing.mark }, skip: { word: 'Skip', tone: 'muted', mark: OUTCOMES.lapsed.mark } };
const SETTING_ORDER = ['GATE_PREPARE', 'GATE_LEARN', 'UPDATES_CHANNEL', 'ASKS_CHANNEL', 'PREPARE_PER_HOUR', 'PREPARE_EXPIRE_HOURS', 'PREPARE_TIMEOUT_S', 'MEETING_LINKS', 'MEETING_LINK_LEAD_MIN'];
const SETTING_NAMES = { GATE_PREPARE: 'Prepare', GATE_LEARN: 'Learn', UPDATES_CHANNEL: 'Updates', ASKS_CHANNEL: 'Asks', PREPARE_PER_HOUR: 'Per hour', PREPARE_EXPIRE_HOURS: 'Expires', PREPARE_TIMEOUT_S: 'Draft time', MEETING_LINKS: 'Meeting links', MEETING_LINK_LEAD_MIN: 'Link lead' };
const KIND_WORDS = { reply: 'Reply', rsvp: 'Invite', submit: 'Submit', post: 'Post', fix: 'Fix', agent: 'Agent', other: 'Other' };

export function initPrepared(ctx) {
  const { api, post, icon, kindIcon, relTime, formatTime, showNotice } = ctx;
  const esc = ctx.escapeHTML;
  const prep = {
    data: null, filter: 'all', panel: null, dry: null, dryBusy: '', editing: '', help: new Set(), busy: new Set(),
    loopAt: 0, loopBusy: false, loopFeeds: null, loopDay: null,
    learn: null, learnEditing: 0, learnAdding: false, learnBusy: new Set(),
  };

  // ---- Marks ----------------------------------------------------------------------------------
  // Generic line icons chosen by what the source is; an organization with no kind of its own gets the people icon.
  const logo = (domain, extra = '', name = '') => domain
    ? `<span class="prep-logo${extra ? ` ${extra}` : ''}" aria-hidden="true">${icon(kindIcon(name, domain))}</span>`
    : `<span class="prep-logo is-none${extra ? ` ${extra}` : ''}" aria-hidden="true"></span>`;
  const orgLogo = domain => domain
    ? `<span class="prep-logo" aria-hidden="true">${icon('people')}</span>`
    : `<span class="prep-logo is-none" aria-hidden="true"></span>`;
  const stamp = (spec, word = spec.word) => `<span class="prep-stamp is-${spec.tone}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle class="in" cx="12" cy="12" r="8"/><path d="${spec.mark}"/></svg><b>${esc(word)}</b></span>`;
  const ago = ts => (ts ? relTime(ts) : '–');

  // Chrome once; the parts inside it are redrawn so the side panel keeps its place.
  function frame() {
    const host = document.getElementById('proactive-content');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    host.innerHTML = '<section class="card" id="prep-settings-card"></section><section class="card" id="prep-sources-card"></section><section class="card" id="prep-list-card"></section><section class="card" id="prep-learn-card"></section><section class="card" id="prep-down-card"></section>';
    return host;
  }

  // ---- Settings, changed in place ----------------------------------------------------------------
  function settingText(s) {
    const v = Number(s.value);
    if (s.kind === 'bool') return s.value ? 'On' : 'Off';
    if (s.kind === 'choice') return CHOICE_WORDS[s.value] || String(s.value);
    if (s.name === 'PREPARE_EXPIRE_HOURS') return `${v} h`;
    if (s.name === 'PREPARE_TIMEOUT_S') return `${+(v / 60).toFixed(1)} min`;
    if (s.name === 'MEETING_LINK_LEAD_MIN') return `${v} min`;
    return String(v);
  }
  const CHOICE_WORDS = { telegram: 'Telegram', imessage: 'iMessage', same: 'Same' };
  // A two-way choice flips on a click of its value; a longer one steps to the next.
  function nextChoice(s) {
    const list = s.choices || [];
    const at = list.indexOf(s.value);
    return list.length ? list[(at + 1) % list.length] : s.value;
  }
  function settingEditor(s) {
    const minutes = s.name === 'PREPARE_TIMEOUT_S';
    const f = minutes ? 60 : 1;
    const unit = minutes || s.name === 'MEETING_LINK_LEAD_MIN' ? 'min' : s.name === 'PREPARE_EXPIRE_HOURS' ? 'h' : '';
    return `<form class="prep-edit" data-prep-save="${esc(s.name)}"><input type="number" name="v" value="${esc(+(Number(s.value) / f).toFixed(2))}" min="${esc((s.min ?? 0) / f)}" max="${esc((s.max ?? 1e6) / f)}" step="${esc((s.step ?? 1) / f)}" aria-label="${esc(SETTING_NAMES[s.name])}" required>${unit ? `<span class="prep-unit">${unit}</span>` : ''}</form>`;
  }
  function renderSettings() {
    const card = document.getElementById('prep-settings-card');
    if (!card || !prep.data) return;
    const rows = SETTING_ORDER.map(n => prep.data.settings.find(s => s.name === n)).filter(Boolean);
    card.innerHTML = `<header class="title-bar"><span class="tb-icon">${icon('settings')}</span><h2>Settings</h2></header>
      <div class="prep-set-list">${rows.map(s => {
        const open = prep.help.has(s.name);
        const control = s.kind === 'bool'
          ? `<button type="button" class="prep-switch${s.value ? ' is-on' : ''}" role="switch" aria-checked="${!!s.value}" aria-label="${esc(SETTING_NAMES[s.name])}" data-prep-switch="${esc(s.name)}"${prep.busy.has(s.name) ? ' disabled' : ''}><i></i><span>${settingText(s)}</span></button>`
          : s.kind === 'choice'
            ? `<button type="button" class="prep-value prep-choice" data-prep-choice="${esc(s.name)}" aria-label="${esc(SETTING_NAMES[s.name])}: ${esc(settingText(s))}"${prep.busy.has(s.name) ? ' disabled' : ''}>${icon('chat')}<span>${esc(settingText(s))}</span></button>`
          : prep.editing === s.name ? settingEditor(s)
            : `<button type="button" class="prep-value" data-prep-edit="${esc(s.name)}" aria-label="${esc(SETTING_NAMES[s.name])}: ${esc(settingText(s))}">${esc(settingText(s))}</button>`;
        return `<div class="prep-set" data-prep-setting="${esc(s.name)}">
          <button type="button" class="prep-set-name" data-prep-help="${esc(s.name)}" aria-expanded="${open}">${esc(SETTING_NAMES[s.name])}<span class="prep-chev" aria-hidden="true"></span></button>
          <div class="prep-set-value">${control}</div>
          <div class="prep-fold${open ? ' is-open' : ''}"><div><p>${esc(s.help || '')}</p></div></div>
        </div>`;
      }).join('')}</div>`;
    const input = card.querySelector('.prep-edit input');
    if (input) { input.focus(); input.select(); }
  }
  async function saveSetting(name, value) {
    prep.busy.add(name); prep.editing = ''; renderSettings();
    try {
      const result = await post('/settings', { name, value });
      const fresh = Object.fromEntries((result.settings || []).map(s => [s.name, s]));
      prep.data.settings = prep.data.settings.map(s => fresh[s.name] || s);
      ctx.state.invalidated.settings = true;
    } catch (error) {
      showNotice(`${SETTING_NAMES[name]} not saved: ${error.message}`, 'error', 8000);
    } finally {
      prep.busy.delete(name); renderSettings();
    }
  }

  // ---- Sources: every watched source in its group, with its real state, a switch and a dry run ----------
  const SOURCE_STATES = {
    live: { word: 'Live', tone: 'done', mark: OUTCOMES.done.mark },
    off: { word: 'Off', tone: 'muted', mark: OUTCOMES.lapsed.mark },
    failing: { word: 'Failing', tone: 'failed', mark: OUTCOMES.failed.mark },
    not_set_up: { word: 'Not set up', tone: 'muted', mark: 'M9 9.5v-2M15 9.5v-2M8 9.5h8v2.5a4 4 0 0 1-8 0zM12 16v2' },
  };
  const sourceState = f => f.status || (!f.available ? 'not_set_up' : !f.on ? 'off' : f.failures > 0 ? 'failing' : 'live');
  const sourceIcon = f => f.icon || kindIcon(f.source, f.title, f.logo);
  function sourceRow(f) {
    const failing = f.failures > 0 || f.last_error;
    const busy = prep.dryBusy === f.source;
    const action = f.available
      ? `<button type="button" class="button button-secondary button-small prep-dry${busy ? ' is-busy' : ''}" data-prep-dry="${esc(f.source)}"${prep.dryBusy ? ' disabled' : ''}>${busy ? '<span class="prep-spin" aria-hidden="true"></span>' : ''}Dry run</button>`
      : `<a class="button button-secondary button-small" href="/console/connections" data-route="connections">Connect</a>`;
    return `<div class="prep-row prep-src${f.available ? '' : ' is-off'}" data-prep-source="${esc(f.source)}">
        <span class="prep-mark"><span class="prep-logo" aria-hidden="true">${icon(sourceIcon(f))}</span></span>
        <span class="prep-name">${esc(f.title)}</span>
        <span class="prep-cell">${stamp(SOURCE_STATES[sourceState(f)] || SOURCE_STATES.off)}</span>
        <span class="prep-cell"><button type="button" class="prep-switch${f.on ? ' is-on' : ''}" role="switch" aria-checked="${f.on}" aria-label="${esc(f.title)}" data-prep-feed="${esc(f.source)}"${f.available && !prep.busy.has(f.source) ? '' : ' disabled'}><i></i><span>${f.on ? 'On' : 'Off'}</span></button></span>
        <span class="prep-cell">${esc(ago(f.last_poll))}</span>
        <span class="prep-cell">${esc(ago(f.last_new_at))}</span>
        <span class="prep-cell num">${esc(f.seen)}</span>
        <span class="prep-cell num">${esc(f.prepared)}</span>
        <span class="prep-cell${failing ? ' is-bad' : ''}">${failing ? esc(f.last_error || 'Failing') : '–'}</span>
        <span class="prep-cell end">${action}</span>
      </div>`;
  }
  function renderSources() {
    const card = document.getElementById('prep-sources-card');
    if (!card || !prep.data) return;
    const order = prep.data.groups || [];
    const groups = new Map();
    for (const f of prep.data.feeds) {
      const g = f.group || 'Other';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(f);
    }
    const names = [...groups.keys()].sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99));
    const blocks = names.map(g => `<div class="prep-row prep-src prep-group" role="heading" aria-level="3"><span class="prep-mark"></span><span class="prep-group-name">${esc(g)}</span></div>
        ${groups.get(g).map(sourceRow).join('')}`).join('');
    const not = prep.data.not_sources || [];
    const open = prep.help.has('__not_sources');
    const notBlock = not.length ? `<div class="prep-row prep-src prep-group"><span class="prep-mark"></span><button type="button" class="prep-group-name prep-set-name" data-prep-help="__not_sources" aria-expanded="${open}">Not watched<span class="prep-chev" aria-hidden="true"></span></button></div>
        <div class="prep-fold prep-not${open ? ' is-open' : ''}"><div>${not.map(n => `<div class="prep-row prep-src prep-not-row"><span class="prep-mark"><span class="prep-logo is-dim" aria-hidden="true">${icon(kindIcon(n.connection))}</span></span><span class="prep-name">${esc(n.connection)}</span><span class="prep-cell prep-why">${esc(n.why)}</span></div>`).join('')}</div></div>` : '';
    card.innerHTML = `<header class="title-bar"><span class="tb-icon">${icon('plug')}</span><h2>Sources</h2></header>
      <div class="prep-table prep-src-table">
        <div class="prep-row prep-head prep-src" aria-hidden="true"><span></span><span>Source</span><span>State</span><span>On</span><span>Polled</span><span>New item</span><span class="num">Seen</span><span class="num">Prepared</span><span>Error</span><span></span></div>
        ${blocks}
        ${notBlock}
      </div>`;
  }
  async function toggleFeed(source) {
    const feed = prep.data.feeds.find(f => f.source === source);
    if (!feed) return;
    prep.busy.add(source); renderSources();
    try { await post('/prepared/feed', { source, on: !feed.on }); await refresh(); }
    catch (error) { showNotice(`${feed.title} not changed: ${error.message}`, 'error', 8000); }
    finally { prep.busy.delete(source); renderSources(); }
  }

  // ---- The list ---------------------------------------------------------------------------------
  function renderList() {
    const card = document.getElementById('prep-list-card');
    if (!card || !prep.data) return;
    const { items, totals } = prep.data;
    const shown = items.filter(i => prep.filter === 'all' || i.outcome === prep.filter);
    const open = prep.panel && prep.panel.type === 'row' ? prep.panel.id : null;
    const h = { esc, statusHTML: ctx.statusHTML, statusOf: ctx.statusOf, ago, open, botAvatar: ctx.apiBase ? `${ctx.apiBase()}/avatar` : '' };
    const limit = prep.shown || ACTIONS_PAGE;
    card.innerHTML = `<header class="title-bar"><span class="tb-icon tone-waiting">${icon('auto')}</span><h2>Actions</h2></header>
      ${tabsHTML(totals, prep.filter, h)}
      <div class="pa-list">${shown.length ? listHTML(shown.slice(0, limit), h) : '<div class="prep-empty">–</div>'}</div>
      ${shown.length > limit ? '<div class="pa-more-rows"><button type="button" class="button button-quiet button-small" data-prep-rows>More</button></div>' : ''}`;
    fitTabs(card);
    watchWidth(card);
  }
  // The tabs stay on one line: while they run past the card, the last one (never All or the one shown) moves into More.
  function fitTabs(card) {
    const bar = card.querySelector('.pa-tabs');
    const menu = bar && bar.querySelector('[data-prep-more]');
    if (!bar || !menu) return;
    const movable = [...bar.querySelectorAll('.pa-tab')].filter(b => b.dataset.prepFilter !== 'all' && b.getAttribute('aria-pressed') !== 'true');
    while (bar.scrollWidth > bar.clientWidth + 1 && movable.length) {
      const b = movable.pop();
      b.hidden = true;
      const opt = document.createElement('option');
      opt.value = b.dataset.prepFilter; opt.textContent = b.textContent;
      menu.insertBefore(opt, menu.options[1] || null);
      menu.hidden = false;
    }
  }
  // The card narrows when a side panel pushes in, or with the window: the tabs are fitted again at its new width.
  function watchWidth(card) {
    if (card._fitWatch) return;
    let width = Math.round(card.getBoundingClientRect().width);
    card._fitWatch = new ResizeObserver(entries => {
      const w = Math.round(entries[0]?.contentRect.width || 0);
      if (w && w !== width) { width = w; renderList(); }
    });
    card._fitWatch.observe(card);
  }

  function renderDowngrades() {
    const card = document.getElementById('prep-down-card');
    if (!card || !prep.data) return;
    const rows = prep.data.downgrades.map(d => `<div class="prep-row prep-down">
        <span class="prep-mark">${logo(d.source_logo, '', (d.source || '') + ' ' + d.source_title)}</span>
        <span class="prep-name">${esc(d.source_title)}</span>
        <span class="prep-held">${esc(KIND_WORDS[d.kind] || d.kind)}</span>
        <span class="prep-cell">${d.declined ? `Declined ${d.declined}` : ''}</span>
        <span class="prep-cell">${d.lapsed ? `Lapsed ${d.lapsed}` : ''}</span>
      </div>`).join('');
    card.innerHTML = `<header class="title-bar"><span class="tb-icon tone-failed">${icon('stuck')}</span><h2>Downgraded</h2></header>
      <div class="prep-table">${rows || '<div class="prep-empty">–</div>'}</div>`;
  }

  // ---- Learned: the notes his corrections taught, changed or removed by clicking ---------------------------------
  const scopeMark = n => {
    if (n.scope_kind === 'person') return { ic: 'people', name: n.scope_name };
    if (n.scope_kind === 'motion') return { ic: kindIcon(n.scope_source, n.scope_source_title), name: `${n.scope_source_title || n.scope_source} · ${KIND_WORDS[n.scope_job] || n.scope_job}` };
    return { ic: 'user', name: 'Voice' };
  };
  const learnScopes = () => [{ value: 'voice', name: 'Voice' }].concat(((prep.data && prep.data.feeds) || []).filter(f => f.available).map(f => ({ value: `motion:${f.source}:reply`, name: `${f.title} · Reply` })));
  function renderLearned() {
    const card = document.getElementById('prep-learn-card');
    if (!card) return;
    if (!prep.learn) { card.hidden = true; return; }
    card.hidden = false;
    const rows = prep.learn.notes.map(n => {
      const m = scopeMark(n);
      const busy = prep.learnBusy.has(n.id);
      const text = prep.learnEditing === n.id
        ? `<form class="learn-edit" data-learn-save="${n.id}"><input type="text" name="t" value="${esc(n.text)}" maxlength="220" aria-label="Note" required></form>`
        : `<button type="button" class="learn-note" data-learn-edit="${n.id}" aria-label="${esc(n.text)}"${busy ? ' disabled' : ''}>${esc(n.text)}</button>`;
      return `<div class="prep-row prep-learn" data-learn="${n.id}">
        <span class="prep-mark"><span class="prep-logo" aria-hidden="true">${icon(m.ic)}</span></span>
        <span class="learn-cell">${text}</span>
        <span class="prep-cell">${esc(m.name)}</span>
        <span class="prep-cell num">${esc(n.used_count)}</span>
        <span class="prep-cell">${esc(ago(n.last_used_at))}</span>
        <span class="prep-cell end"><button type="button" class="learn-x" data-learn-retire="${n.id}" aria-label="Remove"${busy ? ' disabled' : ''}>${icon('trash')}</button></span>
      </div>`;
    }).join('');
    const adding = prep.learnAdding
      ? `<form class="prep-row prep-learn learn-add" data-learn-add>
          <span class="prep-mark"><span class="prep-logo" aria-hidden="true">${icon('plus')}</span></span>
          <span class="learn-cell"><input type="text" name="t" maxlength="220" aria-label="Note" required></span>
          <span class="prep-cell"><select name="s" aria-label="Scope">${learnScopes().map(o => `<option value="${esc(o.value)}">${esc(o.name)}</option>`).join('')}</select></span>
          <span class="prep-cell"></span><span class="prep-cell"></span>
          <span class="prep-cell end"><button type="submit" class="learn-x is-ok" aria-label="Add">${icon('check')}</button></span>
        </form>` : '';
    card.innerHTML = `<header class="title-bar"><span class="tb-icon">${icon('notes')}</span><h2>Learned</h2><div class="prep-chips"><button type="button" class="button button-secondary button-small" data-learn-new>${icon('plus')}Add</button></div></header>
      <div class="prep-table">
        <div class="prep-row prep-head prep-learn" aria-hidden="true"><span></span><span>Note</span><span>Scope</span><span class="num">Used</span><span>Last</span><span></span></div>
        ${adding}${rows || (adding ? '' : '<div class="prep-empty">–</div>')}
      </div>`;
    const input = card.querySelector('.learn-edit input, .learn-add input');
    if (input) { input.focus(); input.select && input.select(); }
  }
  async function learnCall(path, body, id) {
    if (id) { prep.learnBusy.add(id); renderLearned(); }
    try { await post(path, body); prep.learn = await api('/learned'); }
    catch (error) { showNotice(`Note not saved: ${error.message}`, 'error', 8000); }
    finally { if (id) prep.learnBusy.delete(id); renderLearned(); }
  }

  // ---- The side panel: pushes the page over, never floats ---------------------------------------------
  function sideParts() {
    return { layout: document.getElementById('prep-layout'), body: document.getElementById('prep-side-body'), side: document.getElementById('prep-side') };
  }
  function openPanel(panel) {
    prep.panel = panel;
    const { layout, side } = sideParts();
    renderPanel();
    layout.classList.add('is-open');
    side.setAttribute('aria-hidden', 'false');
    renderList();
  }
  function closePanel() {
    const { layout, side } = sideParts();
    prep.panel = null;
    layout.classList.remove('is-open');
    side.setAttribute('aria-hidden', 'true');
    renderList();
  }
  const field = (name, value) => value ? `<div class="prep-kv"><span>${esc(name)}</span><b>${esc(value)}</b></div>` : '';
  function rowPanel(i) {
    const run = i.run || {};
    return `<header class="prep-side-head">${logo(i.source_logo, '', (i.source || '') + ' ' + i.source_title)}${orgLogo(i.org_logo)}<div><h2>${esc(i.who)}</h2><span class="prep-sub">${esc(i.source_title)}</span></div>${i.outcome ? ctx.statusHTML('prepared', i.outcome) : ''}<button type="button" class="prep-close" data-prep-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>
      <div class="prep-side-scroll">
        <blockquote class="prep-quote">${esc(i.about)}</blockquote>
        ${i.held ? `<section class="prep-block"><h3>${esc(i.held.words)}</h3>${i.held.draft ? `<pre class="prep-draft">${esc(i.held.draft)}</pre>` : i.held.fields.map(([k, v]) => field(k, v)).join('')}</section>` : `<section class="prep-block"><h3>${esc(KIND_WORDS[i.kind] || i.kind)}</h3><p class="prep-plain">${esc(i.task)}</p></section>`}
        <section class="prep-block prep-times">${field('Prepared', formatTime(i.created_at))}${field('Decided', i.decided_at ? formatTime(i.decided_at) : '')}</section>
        <section class="prep-block"><h3>Run</h3>
          <div class="prep-tools">${(run.tools || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
          ${(run.learned || []).length ? `<div class="learn-used">${run.learned.map(l => `<span class="learn-chip">${icon(scopeMark({ scope_kind: l.scope_kind, scope_name: '', scope_source: '', scope_job: '' }).ic)}<b>${esc(l.text)}</b></span>`).join('')}</div>` : ''}
          ${run.error ? `<p class="prep-plain is-bad">${esc(run.error)}</p>` : ''}
          ${run.summary ? `<details class="prep-notes"><summary>Run notes</summary><p class="prep-plain">${esc(run.summary)}</p></details>` : ''}
          ${i.task_id ? `<a class="button button-secondary button-small" href="/console/runs/${i.task_id}" data-route="runs">${icon('runs')}Runs</a>` : ''}
        </section>
      </div>`;
  }
  function dryPanel() {
    const dry = prep.dry;
    const meta = prep.data.feeds.find(f => f.source === dry.source) || { title: dry.source, logo: '' };
    const head = `<header class="prep-side-head">${logo(meta.logo, '', dry.source + ' ' + meta.title)}<div><h2>${esc(meta.title)}</h2><span class="prep-sub">Dry run</span></div><button type="button" class="prep-close" data-prep-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>`;
    if (prep.dryBusy === dry.source) return `${head}<div class="prep-side-scroll"><div class="prep-progress" role="progressbar" aria-label="Dry run"><i></i></div></div>`;
    if (dry.error) return `${head}<div class="prep-side-scroll"><p class="prep-plain is-bad">${esc(dry.error)}</p></div>`;
    const rows = (dry.rows || []).map(r => `<section class="prep-block prep-dry-row">
        <div class="prep-dry-head">${stamp(VERDICTS[r.verdict] || VERDICTS.skip)}<span class="tag">${esc(KIND_WORDS[r.kind] || r.kind)}</span><b>${esc(r.who || '')}</b></div>
        <blockquote class="prep-quote">${esc(r.about || r.task || '')}</blockquote>
        ${(r.learned || []).length ? `<div class="learn-used">${r.learned.map(l => `<span class="learn-chip">${icon(scopeMark({ scope_kind: l.scope_kind, scope_name: '', scope_source: '', scope_job: '' }).ic)}<b>${esc(l.text)}</b></span>`).join('')}</div>` : ''}
        ${r.held ? `<h3>${esc(heldWordsOf(r.held))}</h3>` : ''}
        ${r.ask ? `<pre class="prep-draft">${esc(r.ask)}</pre>` : (r.run && r.run.said ? `<details class="prep-notes"><summary>Run notes</summary><p class="prep-plain">${esc(r.run.said)}</p></details>` : '')}
      </section>`).join('');
    return `${head}<div class="prep-side-scroll">${rows || '<div class="prep-empty">–</div>'}</div>`;
  }
  function heldWordsOf(held) {
    const short = String(held.tool || '').split('__').pop().replace(/_/g, ' ');
    return short.charAt(0).toUpperCase() + short.slice(1);
  }
  function renderPanel() {
    const { body } = sideParts();
    if (!body || !prep.data || !prep.panel) return;
    if (prep.panel.type === 'dry') { body.innerHTML = dryPanel(); return; }
    const item = prep.data.items.find(i => i.request_id === prep.panel.id);
    body.innerHTML = item ? rowPanel(item) : '';
  }

  async function dryRun(source) {
    prep.dryBusy = source; prep.dry = { source };
    renderSources(); openPanel({ type: 'dry', source });
    try { prep.dry = { source, rows: await post('/prepare/preview', { source, items: [] }) }; }
    catch (error) { prep.dry = { source, error: error.message }; }
    finally { prep.dryBusy = ''; renderSources(); if (prep.panel && prep.panel.type === 'dry') renderPanel(); }
  }

  // ---- Data ---------------------------------------------------------------------------------------
  function render() {
    const host = frame();
    if (!host) return;
    host.setAttribute('aria-busy', 'false');
    renderSettings(); renderSources(); renderList(); renderLearned(); renderDowngrades();
    if (prep.panel && prep.panel.type === 'row') renderPanel();
  }
  async function refresh({ throwOnError = false } = {}) {
    try {
      const [data, learn] = await Promise.all([api('/prepared?limit=100'), api('/learned').catch(() => null)]);
      prep.data = data; prep.learn = learn;
      prep.loopFeeds = prep.data.feeds; prep.loopDay = prep.data.last_day; prep.loopAt = Date.now();
      render();
    } catch (error) {
      if (throwOnError) throw error;
      showNotice(`Proactive not refreshed: ${error.message}`, 'error');
    }
  }

  // ---- Events ---------------------------------------------------------------------------------------
  document.addEventListener('click', event => {
    const t = event.target;
    const switchBtn = t.closest('[data-prep-switch]');
    if (switchBtn) { const s = prep.data.settings.find(x => x.name === switchBtn.dataset.prepSwitch); saveSetting(s.name, !s.value); return; }
    const choiceBtn = t.closest('[data-prep-choice]');
    if (choiceBtn) { const s = prep.data.settings.find(x => x.name === choiceBtn.dataset.prepChoice); if (s) saveSetting(s.name, nextChoice(s)); return; }
    const feedBtn = t.closest('[data-prep-feed]');
    if (feedBtn) { toggleFeed(feedBtn.dataset.prepFeed); return; }
    const help = t.closest('[data-prep-help]');
    if (help) { const n = help.dataset.prepHelp; if (prep.help.has(n)) prep.help.delete(n); else prep.help.add(n); if (n === '__not_sources') renderSources(); else renderSettings(); return; }
    const edit = t.closest('[data-prep-edit]');
    if (edit) { prep.editing = edit.dataset.prepEdit; renderSettings(); return; }
    const dry = t.closest('[data-prep-dry]');
    if (dry) { dryRun(dry.dataset.prepDry); return; }
    const filter = t.closest('[data-prep-filter]');
    if (filter) { prep.filter = filter.dataset.prepFilter; prep.shown = ACTIONS_PAGE; renderList(); return; }
    if (t.closest('[data-prep-rows]')) { prep.shown = (prep.shown || ACTIONS_PAGE) + ACTIONS_PAGE; renderList(); return; }
    const row = t.closest('[data-prep-open]');
    if (row) { const id = Number(row.dataset.prepOpen); if (prep.panel && prep.panel.type === 'row' && prep.panel.id === id) closePanel(); else openPanel({ type: 'row', id }); return; }
    if (t.closest('[data-prep-close]')) { closePanel(); return; }
    const learnNew = t.closest('[data-learn-new]');
    if (learnNew) { prep.learnAdding = !prep.learnAdding; prep.learnEditing = 0; renderLearned(); return; }
    const learnEdit = t.closest('[data-learn-edit]');
    if (learnEdit) { prep.learnEditing = Number(learnEdit.dataset.learnEdit); prep.learnAdding = false; renderLearned(); return; }
    const learnX = t.closest('[data-learn-retire]');
    if (learnX) { learnCall('/learned/retire', { id: Number(learnX.dataset.learnRetire) }, Number(learnX.dataset.learnRetire)); }
  });
  document.addEventListener('change', event => {
    const menu = event.target.closest && event.target.closest('[data-prep-more]');
    if (!menu || !menu.value) return;
    prep.filter = menu.value; prep.shown = ACTIONS_PAGE; renderList();
  });
  document.addEventListener('keydown', event => {
    const row = event.target.closest && event.target.closest('[data-prep-open]');
    if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); row.click(); return; }
    if (event.key === 'Escape' && (prep.learnEditing || prep.learnAdding)) { prep.learnEditing = 0; prep.learnAdding = false; renderLearned(); return; }
    if (event.key === 'Escape') {
      if (prep.editing) { prep.editing = ''; renderSettings(); }
      else if (prep.panel && ctx.state.activeView === 'proactive') closePanel();
    }
  });
  document.addEventListener('submit', event => {
    const learnSave = event.target.closest('[data-learn-save]');
    if (learnSave) { event.preventDefault(); const id = Number(learnSave.dataset.learnSave); prep.learnEditing = 0; learnCall('/learned/edit', { id, text: learnSave.elements.t.value }, id); return; }
    const learnAdd = event.target.closest('[data-learn-add]');
    if (learnAdd) { event.preventDefault(); prep.learnAdding = false; learnCall('/learned', { text: learnAdd.elements.t.value, scope: learnAdd.elements.s.value, source: 'seed' }); return; }
    const form = event.target.closest('[data-prep-save]');
    if (!form) return;
    event.preventDefault();
    const name = form.dataset.prepSave;
    const f = name === 'PREPARE_TIMEOUT_S' ? 60 : 1;
    saveSetting(name, Math.round(Number(form.elements.v.value) * f * 100) / 100);
  });
  document.addEventListener('focusout', event => {
    const lform = event.target.closest && event.target.closest('.learn-edit');
    if (lform && prep.learnEditing && !lform.contains(event.relatedTarget)) setTimeout(() => { if (prep.learnEditing) { prep.learnEditing = 0; renderLearned(); } }, 120);
    const form = event.target.closest && event.target.closest('[data-prep-save]');
    if (form && prep.editing && !form.contains(event.relatedTarget)) setTimeout(() => { if (prep.editing) { prep.editing = ''; renderSettings(); } }, 120);
  });
  // ---- The Overview diagram's External events node ----------------------------------------------------------
  function loopNode() {
    const feeds = prep.loopFeeds;
    const all = feeds || [];
    const live = all.filter(f => sourceState(f) === 'live');
    const failing = all.filter(f => sourceState(f) === 'failing');
    const kinds = [];
    for (const f of all.filter(f => f.available)) {
      const ic = sourceIcon(f);
      if (!kinds.some(k => sourceIcon(k) === ic) && kinds.length < 6) kinds.push(f);
    }
    return {
      title: 'External events', icon: 'plug', route: 'proactive',
      num: feeds ? String(live.length) : '–', unit: feeds ? `of ${all.length} sources live` : 'sources live',
      tone: failing.length ? 'bad' : '', chips: [], feeds: kinds, all: feeds,
    };
  }
  // The diagram asks for the live source health once it draws; it redraws itself when that arrives.
  function ensureLoop(redraw) {
    if (prep.loopBusy || Date.now() - prep.loopAt < 30000) return;
    prep.loopBusy = true;
    api('/prepared?limit=1').then(data => { prep.loopFeeds = data.feeds; prep.loopDay = data.last_day; })
      .catch(() => { prep.loopFeeds = prep.loopFeeds || []; })
      .finally(() => { prep.loopBusy = false; prep.loopAt = Date.now(); redraw(); });
  }

  return { refresh, loopNode, sourceIcon, ensureLoop, invalidate: () => { if (ctx.state.activeView === 'proactive') refresh(); } };
}
