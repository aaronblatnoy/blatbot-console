// The Suggested view (the strip's "Suggested", /console/suggested; the older /console/todo opens it too): the tasks
// Blatbot suggests to the owner, the same ones it sends him as suggestion cards (the gateway's gate/suggestions.py,
// read from GET /console/api/suggestions). One flat list of thin rows on one surface, under plain day headings. A row
// at rest is the mark of the service the task concerns (its real logo, else a small circled mark of the kind of
// task), the task's first sentence on one line ending on a whole word, where it stands (a plain word in its own
// column: Waiting on you, Started, Skipped, Lapsed) and when it was suggested. A click opens it in place: what it
// is and why now, and the buttons of its card that the console can answer, through the same route as any card's
// (POST /console/api/requests/decide): the action's own verb (yes) and Skip (no); More unfolds what it would run.
// One answered anywhere (Telegram or here) reads as answered at once: the page re-reads the list on the event
// stream's request events. Nothing here decides anything: every value comes from /suggestions. Loaded by console.js.
import { logoFor } from './logos.js?v=tools2';

// A suggestion that lapsed can still be taken for a day (the gateway's suggestions.EXPIRE_S and decide()).
export const OPEN_FOR_S = 24 * 3600;
export const LIMIT = 60;

// The verb on a suggestion's first button, as its Telegram card names it (gate/writekinds.py): the soft form of the
// kind's default write (DEFAULT_BY_OFFER_KIND, soft_form). A reply or a follow-up ends in a send, so its button is
// Draft; work ends in a saved file, so Save; a fix ends in a merge and a retry in a start, both shown as Draft.
const VERB = { reply: 'Draft', followup: 'Draft', fix: 'Draft', retry: 'Draft', work: 'Save', prep: 'Save', info: 'Save', deadline: 'Save', other: 'Save' };
export const verbFor = kind => VERB[String(kind || '').toLowerCase()] || 'Save';


// A small circled mark, one picture per kind of task, for a task that concerns
// no service with a logo of its own.
const KIND_MARK = {
  reply: 'M11 9l-3 3 3 3M8 12h4.5a3 3 0 0 1 3 3',
  followup: 'M12 8.5V12l2.5 1.5',
  deadline: 'M9.5 16.5v-9h5.5l-1.3 2 1.3 2H9.5',
  work: 'M10.2 8.8l5 3.2-5 3.2z',
  prep: 'M9 9.5h6M9 12h6M9 14.5h3.5',
  fix: 'M12.8 8l-3.3 4.4h2.9L11.2 16l3.6-4.6h-2.9z',
  retry: 'M15.2 11.2a3.4 3.4 0 1 1-1.1-2.6M14.4 7.6v1.8h-1.8',
  info: 'M12 11.2v4M12 8.6v.3',
  other: 'M12 8.8v6.4M8.8 12h6.4',
};
const KIND_WORD = { reply: 'Reply', followup: 'Follow-up', deadline: 'Deadline', work: 'Work', prep: 'Preparation', fix: 'Fix', retry: 'Retry', info: 'Information', other: 'Task' };

// The service a task concerns, read from what it rests on (its refs: "mail:<box>:<message>", "coursework …",
// "event …", "PR …"), as the product whose real logo the row carries. The first rule that matches wins.
const SERVICE = [
  [/\b(?:outlook|office ?365|exchange)\b/, 'outlook'],
  [/^(?:mail|email|message)[:\s]|\b(?:unread mail|e-?mails?)\b|[_-]mail\b/, 'gmail'],
  [/^event\b|\bcalendar\b|\binvite\b/, 'google calendar'],
  [/^coursework\b|\bbrightspace\b|\bd2l\b/, 'd2l'],
  [/\bpr #?\d|\bpull request\b|\bgithub\b/, 'github'],
  [/\bimessage\b|^mac[_-]messages\b|\bsms\b/, 'imessage'],
  [/\btelegram\b/, 'telegram'], [/\bslack\b/, 'slack'], [/\bwhatsapp\b/, 'whatsapp'], [/\blinkedin\b/, 'linkedin'],
  [/\bgranola\b|\bmeeting notes\b/, 'granola'], [/\bdrive\b|\bdocs?\b|\bsheets?\b/, 'drive'],
];
export function serviceOf(refs) {
  for (const raw of refs || []) {
    const ref = String(raw || '').trim().toLowerCase();
    if (!ref) continue;
    const hit = SERVICE.find(([re]) => re.test(ref));
    if (hit) return hit[1];
    // A source named after a product ("<product>_feed:…") is that product, when it has a logo here.
    const source = ref.includes(':') ? ref.split(':')[0] : '';
    if (source && logoFor(source)) return source;
  }
  return '';
}
export function markOf(row) {
  const service = serviceOf(row && row.refs);
  const logo = service ? logoFor(service) : '';
  if (logo) return { logo, name: service };
  const kind = KIND_MARK[String(row && row.kind || '').toLowerCase()] ? String(row.kind).toLowerCase() : 'other';
  return { kind };
}

// No raw id reaches him (the cards' rule): a request's, a follow-up's or a schedule's number, a message's handle in
// brackets, a UUID.
export function noIds(text) {
  return String(text || '')
    .replace(/\s*\((?:[^()]*?:)?[0-9a-f]{12,}\)/gi, '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '')
    .replace(/\b(follow-?ups?|requests?|schedules?|PRs?|asks?|tasks?|goals?|cards?|runs?)\s+#\d+(?:\s*[-–]\s*#\d+)?/gi, '$1')
    .replace(/\s*#\d{3,}\b/g, '')
    .replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

// The words of a suggestion as he reads them: without ids, and without a raw structure the model left in them.
export function wordsOf(text) {
  const plain = noIds(String(text || '').replace(/\s*\{\s*"[\s\S]*$/, ''));
  return plain.replace(/[\s:;,–—-]+$/, '');
}
// A row's name: its first sentence (who asked or what came up, or what it would do), the whole of it opened below.
export function nameOf(text) {
  const words = wordsOf(text);
  const first = words.split(/(?<=[.!?])\s+(?=["“'(]?[A-Z0-9])/)[0] || words;
  return first.replace(/[.!]+$/, '');
}

// Open: still his to take (waiting, or lapsed under a day ago). Every other one he answered, or it lapsed for good.
export function isOpen(row, nowS = Date.now() / 1000) {
  if (!row) return false;
  if (row.status === 'pending') return true;
  return row.status === 'expired' && nowS - Number(row.created_at || 0) < OPEN_FOR_S;
}

// Where a suggestion stands, read from its record (the one status style: a plain word coloured by its tone, in its
// own column): waiting on him while he can still take it (pending, or lapsed under a day ago, which a late yes still
// runs); Started once he took it (his card settles to "Started."); Skipped when he skipped it; Lapsed after that day.
export function statusOf(row, nowS = Date.now() / 1000) {
  if (isOpen(row, nowS)) return { word: 'Waiting on you', tone: 'wait' };
  if (row && row.status === 'accepted') return { word: 'Started', tone: 'ok' };
  if (row && row.status === 'dismissed') return { word: 'Skipped', tone: 'off' };
  return { word: 'Lapsed', tone: 'off' };
}

// The rows shown: what was sent to him as a card (one that never reached him is not his to see), newest first.
export function shownRows(data) {
  const rows = Array.isArray(data && data.rows) ? data.rows : [];
  return rows.filter(r => r && r.id != null && r.status !== 'failed' && String(r.text || '').trim())
    .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
}

const toDate = s => new Date(Number(s || 0) * 1000);
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function dayLabel(ts, now = new Date()) {
  const d = toDate(ts);
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d);
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(d);
}
export function groupByDay(rows, now = new Date()) {
  const out = [];
  for (const r of rows) {
    const key = dayStart(toDate(r.created_at));
    const last = out[out.length - 1];
    if (last && last.key === key) last.rows.push(r);
    else out.push({ key, label: dayLabel(r.created_at, now), rows: [r] });
  }
  return out;
}
export const clock = ts => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(toDate(ts));

const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
const circled = (path, label) => `<span class="sg-kind" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="${path}"/></svg></span>`;

export function markHTML(row) {
  const m = markOf(row);
  if (m.logo) return `<span class="sg-mark is-logo"><img src="${esc(m.logo)}" alt="" width="20" height="20" loading="lazy"></span>`;
  return `<span class="sg-mark">${circled(KIND_MARK[m.kind], KIND_WORD[m.kind] || 'Task')}</span>`;
}
export function statusHTML(row, nowS = Date.now() / 1000) {
  const st = statusOf(row, nowS);
  return `<span class="st" data-tone="${st.tone}">${esc(st.word)}</span>`;
}

// One row and what opens under it. `view`: which one is open, which has More open, which is being answered.
export function itemHTML(row, view = {}, nowS = Date.now() / 1000) {
  const id = String(row.id);
  const open = view.open === id;
  const more = open && view.more === id;
  const busy = view.busy && view.busy.get ? view.busy.get(id) : '';
  const live = isOpen(row, nowS);
  const text = wordsOf(row.text);
  const name = nameOf(row.text);
  const why = noIds(row.why);
  const task = noIds(row.task);
  const verb = verbFor(row.kind);
  const dis = busy ? ' disabled' : '';
  const actions = live
    ? `<button type="button" class="button button-primary${busy === 'yes' ? ' is-busy' : ''}" data-sg-act="yes"${dis}>${esc(verb)}</button><button type="button" class="button button-secondary${busy === 'no' ? ' is-busy' : ''}" data-sg-act="no"${dis}>Skip</button>`
    : '';
  const moreBtn = task && task !== text ? `<button type="button" class="button button-quiet sg-more-btn" data-sg-more aria-expanded="${more}">${more ? 'Hide' : 'More'}</button>` : '';
  return `<div class="sg-item${open ? ' is-open' : ''}${live ? '' : ' is-done'}" data-sg="${esc(id)}">
    <div class="prep-row sg-row" role="button" tabindex="0" aria-expanded="${open}" data-sg-open="${esc(id)}" aria-label="${esc(name)}">${markHTML(row)}<span class="prep-name sg-name">${esc(name)}</span><span class="sg-st">${statusHTML(row, nowS)}</span><time class="sg-when" datetime="${esc(toDate(row.created_at).toISOString())}">${esc(clock(row.created_at))}</time></div>
    <div class="sg-fold"><div class="sg-fold-in"><div class="sg-body">
      <p class="sg-what">${esc(text)}</p>
      ${why ? `<p class="sg-why"><span class="sg-trig" aria-hidden="true">↩</span>${esc(why)}</p>` : ''}
      ${moreBtn ? `<div class="sg-task-fold${more ? ' is-open' : ''}"><div class="sg-fold-in"><p class="sg-task">${esc(task)}</p></div></div>` : ''}
      ${actions || moreBtn ? `<div class="sg-actions">${actions}${moreBtn}</div>` : ''}
    </div></div></div>
  </div>`;
}

export function listHTML(rows, view = {}, now = new Date()) {
  if (!rows.length) return '<div class="prep-empty sg-empty" aria-hidden="true"><svg class="ic"><use href="#i-check"/></svg></div>';
  const nowS = now.getTime() / 1000;
  return groupByDay(rows, now).map(g => `<div class="sg-day" role="heading" aria-level="2">${esc(g.label)}</div>${g.rows.map(r => itemHTML(r, view, nowS)).join('')}`).join('');
}

export function initTodo(ctx) {
  const { api, post, showNotice, state } = ctx;
  const t = { data: null, open: '', more: '', busy: new Map(), drawn: '' };

  function frame() {
    const host = document.getElementById('todo-content');
    if (!host) return null;
    if (!host.dataset.ready) { host.dataset.ready = '1'; host.innerHTML = '<section class="card sg-card" id="sg-list"></section>'; }
    return host;
  }

  // Rows move, never jump: what stays slides from where it was, what is new rises in (FLIP on the row's id). Nothing
  // animates under reduced motion.
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function positions() {
    const at = new Map();
    document.querySelectorAll('#sg-list [data-sg]').forEach(r => at.set(r.dataset.sg, r.getBoundingClientRect().top));
    return at;
  }
  function settle(before) {
    if (!before || !before.size || still()) return;
    document.querySelectorAll('#sg-list [data-sg]').forEach(r => {
      const was = before.get(r.dataset.sg);
      if (was === undefined) {
        r.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
        return;
      }
      const dy = was - r.getBoundingClientRect().top;
      if (dy) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
    });
  }

  function renderOff() {
    const bar = document.querySelector('#todo .pb-actions');
    if (!bar) return;
    // Suggestions turned off: the one way to turn them on, as a value that leads to its setting.
    bar.innerHTML = t.data && t.data.enabled === false ? '<a class="button button-secondary sg-off" href="/console/settings" data-route="settings">Off</a>' : '';
  }
  function render() {
    const host = frame();
    const card = document.getElementById('sg-list');
    if (!host || !card || !t.data) return;
    host.setAttribute('aria-busy', 'false');
    renderOff();
    const html = listHTML(shownRows(t.data), { open: t.open, more: t.more, busy: t.busy });
    if (html === t.drawn) return;
    const focused = document.activeElement && document.activeElement.closest ? document.activeElement.closest('[data-sg]') : null;
    const before = positions();
    card.innerHTML = html;
    t.drawn = html;
    settle(before);
    if (focused) document.querySelector(`#sg-list [data-sg-open="${CSS.escape(focused.dataset.sg)}"]`)?.focus({ preventScroll: true });
  }

  async function refresh({ throwOnError = false } = {}) {
    try {
      t.data = await api(`/suggestions?limit=${LIMIT}`);
      render();
    } catch (error) {
      if (throwOnError) throw error;
      showNotice(`Suggested not refreshed: ${error.message}`, 'error');
    }
  }

  // Open and close in place, animated (the fold's rows go 0fr to 1fr), one at a time.
  function setOpen(id) {
    t.open = id; t.more = '';
    document.querySelectorAll('#sg-list [data-sg]').forEach(el => {
      const on = el.dataset.sg === id;
      el.classList.toggle('is-open', on);
      el.querySelector('[data-sg-open]')?.setAttribute('aria-expanded', String(on));
      const fold = el.querySelector('.sg-task-fold');
      if (fold && !on) fold.classList.remove('is-open');
      const btn = el.querySelector('[data-sg-more]');
      if (btn && !on) { btn.textContent = 'More'; btn.setAttribute('aria-expanded', 'false'); }
    });
    t.drawn = '';
  }
  function setMore(id) {
    const on = t.more !== id;
    t.more = on ? id : '';
    const el = document.querySelector(`#sg-list [data-sg="${CSS.escape(id)}"]`);
    el?.querySelector('.sg-task-fold')?.classList.toggle('is-open', on);
    const btn = el?.querySelector('[data-sg-more]');
    if (btn) { btn.textContent = on ? 'Hide' : 'More'; btn.setAttribute('aria-expanded', String(on)); }
    t.drawn = '';
  }

  // His answer: the same route a card's button takes from the console, the same answer as the Telegram button.
  async function act(id, decision) {
    if (t.busy.has(id)) return;
    t.busy.set(id, decision); t.drawn = ''; render();
    try {
      await post('/requests/decide', { id: Number(id), decision });
    } catch (error) {
      showNotice(error.message, 'error', 8000);
    } finally {
      t.busy.delete(id); t.drawn = '';
      await refresh();
    }
  }

  document.addEventListener('click', event => {
    const el = event.target;
    if (!el.closest || !el.closest('#todo')) return;
    const item = el.closest('[data-sg]');
    const actBtn = el.closest('[data-sg-act]');
    if (actBtn && item) { act(item.dataset.sg, actBtn.dataset.sgAct); return; }
    if (el.closest('[data-sg-more]') && item) { setMore(item.dataset.sg); return; }
    const row = el.closest('[data-sg-open]');
    if (row) setOpen(t.open === row.dataset.sgOpen ? '' : row.dataset.sgOpen);
  });
  document.addEventListener('keydown', event => {
    const row = event.target.closest && event.target.closest('[data-sg-open]');
    if (row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); row.click(); return; }
    if (event.key === 'Escape' && state.activeView === 'todo' && t.open) setOpen('');
  });

  // The event stream (console.js hands each request event, and the to-do log's, here): a suggestion answered on
  // Telegram or here, or a new one carried by an arriving item, is read again at once. A new card from the daily
  // sweep and a lapse publish no event of their own, so the list is also read again while it is in view, every
  // minute and whenever the window comes back.
  let pending = null;
  function onEvent() {
    if (state.activeView !== 'todo') return;
    if (pending) return;
    pending = new Promise(r => setTimeout(r, 250)).then(() => refresh()).finally(() => { pending = null; });
  }
  setInterval(() => { if (state.activeView === 'todo' && document.visibilityState === 'visible') refresh(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onEvent(); });

  return { refresh, onEvent, invalidate: () => { if (state.activeView === 'todo') refresh(); } };
}
