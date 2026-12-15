// The To do view: the owner's to-do log, one workstream at a time (the gateway's gate/todos.py). A strip of his
// workstreams, then that workstream's open entries in rows that share columns with their heading: where it
// stands, the to-do, whose it is (the assistant's or his), where it came from, what it waits on and when it is
// due. A click opens a side panel that pushes the list over with the rest and his two controls: check it off,
// or put it in another workstream. The log of closed entries opens from the header; + adds one to this workstream. Nothing here decides
// anything: every value comes from /todos. It follows the gateway's live updates (todo.changed) without a
// reload: rows rise in, slide to their new place and fold away. Loaded by console.js.

const STATE = {
  todo: { word: 'To do', tone: 'muted', mark: 'M12 8v4l2.5 1.5' },
  doing: { word: 'Doing', tone: 'running', mark: 'M9 8.5l6 3.5-6 3.5z' },
  waiting: { word: 'Waiting on you', tone: 'waiting', mark: 'M12 7.5v5M12 15.8v.4' },
  done: { word: 'Done', tone: 'done', mark: 'M8.5 12.5l2.6 2.6 4.6-5' },
};
const ORIGIN_ICON = { ask: 'chat', source: 'inbox', suggestion: 'auto', goal: 'goal', proof: 'image', owner: 'user', followup: 'followup', feed: 'inbox' };
const SOURCE_ICON = { coursework: 'school', mail: 'mail', calendar: 'calendar', meetings: 'notes' };
const CLOSED_BY = { work: 'Done', owner: 'Checked off', lapsed: 'Lapsed' };

export function initTodo(ctx) {
  const { api, post, icon, relTime, formatTime, showNotice, state } = ctx;
  const esc = ctx.escapeHTML;
  const t = { list: null, data: null, name: '', panel: null, moving: false, closed: false, busy: false, adding: false };

  const stamp = s => {
    const st = STATE[s] || STATE.todo;
    return `<span class="prep-stamp is-${st.tone} st-${esc(String(s))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle class="in" cx="12" cy="12" r="8"/><path d="${st.mark}"/></svg><b>${esc(st.word)}</b></span>`;
  };
  // Whose it is: the assistant's own picture, or his.
  const botSrc = () => { const av = document.querySelector('#bot-switch .brand-avatar'); return av && !av.hidden ? av.getAttribute('src') || '' : ''; };
  const whose = e => {
    if (e.path === 'owner') return `<span class="todo-whose is-owner" title="${esc(ctx.ownerName ? ctx.ownerName() : '')}">${icon('user')}</span>`;
    const src = botSrc();
    return `<span class="todo-whose is-bot">${src ? `<img src="${esc(src)}" alt="" width="22" height="22">` : icon('chat')}</span>`;
  };
  const originIcon = o => (o.kind === 'source' && SOURCE_ICON[o.source]) || ORIGIN_ICON[o.kind] || 'inbox';
  const originName = o => {
    if (o.kind === 'ask') return o.who || o.surface || '–';
    if (o.kind === 'goal') return o.goal || 'Goal';
    if (o.kind === 'source') return o.source ? o.source.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : '–';
    if (o.kind === 'owner') return ctx.ownerName ? ctx.ownerName() : '–';
    return { suggestion: 'Suggestion', proof: 'Proof', followup: 'Follow-up', feed: 'Feed' }[o.kind] || '–';
  };
  const due = ts => (ts ? formatTime(ts) : '–');

  function frame() {
    const host = document.getElementById('todo-content');
    if (!host || host.dataset.ready) return host;
    host.dataset.ready = '1';
    host.innerHTML = '<section class="card" id="todo-list-card"></section>';
    return host;
  }

  // ---- The strip of workstreams --------------------------------------------------------------------------
  function renderTabs() {
    const host = document.getElementById('todo-tabs');
    if (!host || !t.list) return;
    host.innerHTML = t.list.workstreams.map(w => `<a href="/console/todo/${encodeURIComponent(w.name)}" data-route="todo" data-todo-ws="${esc(w.name)}"${w.name === t.name ? ' aria-current="page"' : ''} class="todo-tab${w.unsorted ? ' is-unsorted' : ''}">${esc(w.name)}</a>`).join('');
  }

  // ---- The list -----------------------------------------------------------------------------------------
  // Rows move, never jump: what stays slides from where it was, what is new rises in, what closed folds away
  // (FLIP on the row's id). Nothing animates under reduced motion.
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function positions() {
    const at = new Map();
    document.querySelectorAll('#todo-list-card [data-todo-open]').forEach(r => at.set(r.dataset.todoOpen, r.getBoundingClientRect().top));
    return at;
  }
  function settle(before) {
    if (!before || still()) return;
    document.querySelectorAll('#todo-list-card [data-todo-open]').forEach(r => {
      const was = before.get(r.dataset.todoOpen);
      if (was === undefined) {
        r.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
        return;
      }
      const dy = was - r.getBoundingClientRect().top;
      if (dy) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
    });
  }
  function fold(id) {
    const row = document.querySelector(`#todo-list-card [data-todo-open="${CSS.escape(String(id))}"]`);
    if (!row || still()) return Promise.resolve();
    const h = row.getBoundingClientRect().height;
    return row.animate([{ opacity: 1, height: `${h}px` }, { opacity: 0, height: '0px', paddingTop: '0px', paddingBottom: '0px' }],
      { duration: 220, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished.catch(() => {});
  }

  function renderList() {
    const card = document.getElementById('todo-list-card');
    if (!card || !t.data) return;
    const rows = t.data.entries.map(e => `<div class="prep-row todo-row${t.panel === e.id ? ' is-open' : ''}" role="button" tabindex="0" data-todo-open="${e.id}" aria-label="${esc(e.title)}">
        <span class="prep-cell">${stamp(t.closed ? 'done' : e.state)}</span>
        <span class="prep-name" title="${esc(e.title)}">${esc(e.title)}</span>
        <span class="prep-cell todo-whose-cell">${whose(e)}</span>
        <span class="prep-cell todo-from"><span class="prep-logo" aria-hidden="true">${icon(originIcon(e.origin || {}))}</span><span>${esc(originName(e.origin || {}))}</span></span>
        <span class="prep-cell todo-deps">${e.depends_on && e.depends_on.some(d => d.state !== 'done') ? `${icon('split')}` : ''}</span>
        <span class="prep-cell end">${esc(t.closed ? (e.closed_at ? relTime(e.closed_at) : '–') : due(e.due_at))}</span>
      </div>`).join('');
    const addBtn = t.closed ? '' : `<button type="button" class="side-icon todo-add-btn" data-todo-adding aria-expanded="${t.adding}" aria-label="Add a to-do">${icon('plus')}</button>`;
    const addForm = t.adding && !t.closed ? `<form class="todo-add" data-todo-add><input name="text" maxlength="300" autocomplete="off" aria-label="To do"${t.busy ? ' disabled' : ''}><button type="submit" class="button button-primary"${t.busy ? ' disabled' : ''}>${icon('plus')}<span>Add</span></button></form>` : '';
    card.innerHTML = `<header class="title-bar"><span class="tb-icon">${icon(t.closed ? 'archive' : 'tasks')}</span><h2>${esc(t.data.name)}</h2>${addBtn}</header>${addForm}
      <div class="prep-table">
        <div class="prep-row prep-head todo-row" aria-hidden="true"><span></span><span>To do</span><span>Whose</span><span>From</span><span>After</span><span class="end">${t.closed ? 'Closed' : 'Due'}</span></div>
        ${rows || `<div class="prep-empty">${icon('check')}</div>`}
      </div>`;
  }

  // ---- The side panel: pushes the list over, never floats ----------------------------------------------
  const parts = () => ({ layout: document.getElementById('todo-layout'), side: document.getElementById('todo-side'), body: document.getElementById('todo-side-body') });
  function openPanel(id) {
    t.panel = id; t.moving = false;
    const { layout, side } = parts();
    renderPanel();
    layout.classList.add('is-open'); side.setAttribute('aria-hidden', 'false');
    renderList();
  }
  function closePanel() {
    const { layout, side } = parts();
    t.panel = null; t.moving = false;
    layout.classList.remove('is-open'); side.setAttribute('aria-hidden', 'true');
    renderList();
  }
  const kv = (name, inner) => `<div class="goal-kv"><span>${esc(name)}</span><div>${inner}</div></div>`;
  function panelHTML(e) {
    const o = e.origin || {};
    const deps = (e.depends_on || []).map(d => `<div class="todo-dep">${stamp(d.state)}<span>${esc(d.title)}</span></div>`).join('');
    const session = e.task_id ? `<a class="tag" href="/console/s/${encodeURIComponent(e.task_id)}" data-route="session">${icon('terminal')}<span>Session</span></a>` : '';
    const moveTo = t.moving
      ? `<div class="goal-choices">${t.list.workstreams.filter(w => w.name !== t.data.name).map(w => `<button type="button" class="goal-choice" data-todo-move="${esc(w.name)}">${esc(w.name)}</button>`).join('')}</div>`
      : `<button type="button" class="prep-value" data-todo-moving>${esc(t.data.name)}</button>`;
    return `<header class="prep-side-head"><span class="prep-logo" aria-hidden="true">${icon(originIcon(o))}</span><div><h2>${esc(e.title)}</h2></div><button type="button" class="prep-close" data-todo-close aria-label="Close"><span aria-hidden="true">&times;</span></button></header>
      <div class="prep-side-scroll">
        <section class="prep-block">
          ${kv('State', stamp(t.closed ? 'done' : e.state))}
          ${kv('Whose', whose(e))}
          ${kv('From', `<b>${esc(originName(o))}${o.surface && o.kind === 'ask' && o.who ? ` · ${esc(o.surface)}` : ''}</b>`)}
          ${kv('Workstream', t.closed ? `<b>${esc(t.data.name)}</b>` : moveTo)}
          ${e.due_at ? kv('Due', `<b>${esc(due(e.due_at))}</b>`) : ''}
          ${kv('Logged', `<b>${esc(relTime(e.created_at))}</b>`)}
          ${t.closed ? kv('Closed', `<b>${esc(CLOSED_BY[e.closed_by] || 'Done')}</b>`) : ''}
        </section>
        ${deps ? `<section class="prep-block"><h3>After</h3><div class="todo-deps-list">${deps}</div></section>` : ''}
        ${e.comment ? `<section class="prep-block"><h3>Comment</h3><blockquote class="prep-quote">${esc(e.comment)}</blockquote></section>` : ''}
        ${session ? `<section class="prep-block"><div class="prep-tools">${session}</div></section>` : ''}
        ${t.closed ? '' : `<section class="prep-block todo-actions"><button type="button" class="button button-primary" data-todo-done${t.busy ? ' disabled' : ''}>${icon('check')}<span>Done</span></button></section>`}
      </div>`;
  }
  function renderPanel() {
    const { body } = parts();
    if (!body || !t.data || t.panel == null) return;
    const e = t.data.entries.find(x => x.id === t.panel);
    body.innerHTML = e ? panelHTML(e) : '';
  }

  // ---- Data ---------------------------------------------------------------------------------------------
  function render() {
    const host = frame();
    if (!host) return;
    host.setAttribute('aria-busy', 'false');
    renderTabs(); renderList();
    const logBtn = document.getElementById('todo-log');
    if (logBtn) logBtn.setAttribute('aria-pressed', String(t.closed));
    if (t.panel != null) { if (t.data.entries.some(x => x.id === t.panel)) renderPanel(); else closePanel(); }
  }
  async function refresh({ throwOnError = false, moving = false } = {}) {
    const before = moving ? positions() : null;
    try {
      if (!t.list) t.list = await api('/todos');
      const wanted = state.todoKey || t.name || (t.list.workstreams[0] || {}).name || 'Unsorted';
      if (wanted !== t.name) { t.panel = null; parts().layout?.classList.remove('is-open'); }
      t.name = wanted;
      t.data = await api(`/todos?workstream=${encodeURIComponent(wanted)}${t.closed ? '&closed=1' : ''}`);
      t.name = t.data.name;
      render();
      settle(before);
    } catch (error) {
      if (throwOnError) throw error;
      showNotice(`To do not refreshed: ${error.message}`, 'error');
    }
  }
  async function act(path, body, failed) {
    t.busy = true; renderPanel();
    try { await post(path, body); t.panel = null; parts().layout?.classList.remove('is-open'); await refresh(); }
    catch (error) { showNotice(`${failed}: ${error.message}`, 'error', 8000); }
    finally { t.busy = false; renderPanel(); }
  }

  // ---- Events --------------------------------------------------------------------------------------------
  document.addEventListener('click', event => {
    const el = event.target;
    if (!el.closest || !el.closest('#todo')) return;
    if (el.closest('[data-todo-adding]')) { t.adding = !t.adding; renderList(); if (t.adding) document.querySelector('.todo-add input')?.focus(); return; }
    if (el.closest('#todo-log')) { t.closed = !t.closed; t.panel = null; parts().layout?.classList.remove('is-open'); refresh(); return; }
    if (el.closest('[data-todo-done]')) { act('/todos/done', { id: t.panel }, 'Not checked off'); return; }
    if (el.closest('[data-todo-moving]')) { t.moving = true; renderPanel(); return; }
    const mv = el.closest('[data-todo-move]');
    if (mv) { act('/todos/move', { id: t.panel, to: mv.dataset.todoMove }, 'Not moved'); return; }
    const row = el.closest('[data-todo-open]');
    if (row) { const id = Number(row.dataset.todoOpen); if (t.panel === id) closePanel(); else openPanel(id); return; }
    if (el.closest('[data-todo-close]')) closePanel();
  });
  document.addEventListener('submit', async event => {
    const form = event.target.closest && event.target.closest('[data-todo-add]');
    if (!form) return;
    event.preventDefault();
    const text = form.elements.text.value.trim();
    if (!text || t.busy) return;
    t.busy = true;
    try { await post('/todos/add', { text, workstream: t.name }); t.adding = false; await refresh(); }
    catch (error) { showNotice(`Not added: ${error.message}`, 'error', 8000); }
    finally { t.busy = false; renderList(); }
  });
  document.addEventListener('keydown', event => {
    const row = event.target.closest && event.target.closest('[data-todo-open]');
    if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); row.click(); return; }
    if (event.key === 'Escape' && state.activeView === 'todo') {
      if (t.adding) { t.adding = false; renderList(); } else if (t.moving) { t.moving = false; renderPanel(); } else if (t.panel != null) closePanel();
    }
  });

  // The gateway's live updates (todo.changed: an entry added, changed or closed in one workstream). The list in
  // view follows at once; a closed row folds away first. Changes come one after another, so they are joined.
  let pending = null;
  async function onEvent(ev) {
    if (state.activeView !== 'todo' || !t.data) return;
    if (ev && ev.workstream && ev.workstream !== t.data.name) return;
    if (ev && ev.action === 'closed' && !t.closed) await fold(ev.id);
    if (pending) return;
    pending = Promise.resolve().then(() => refresh({ moving: true })).finally(() => { pending = null; });
  }

  return { refresh, onEvent, invalidate: () => { t.list = null; if (state.activeView === 'todo') refresh(); } };
}
