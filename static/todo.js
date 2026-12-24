// The Suggested view (the strip's "Suggested", /console/suggested; the older /console/todo opens it too): the tasks
// Blatbot suggests to the owner, the same ones it sends him as suggestion cards (the gateway's gate/suggestions.py,
// read from GET /console/api/suggestions), on the decision view it shares with Approvals (decide.js, 2026-12-23): plain
// word tabs by what he must do (Needs you first and shown first, Started, Closed; no counts), the rows of the one shown at
// the left (the real logo of where it came from, its headline, when), and the one open at the right: who it concerns, what
// it is and why now, ONE filled button in the card's own verb and a quiet Skip, both through the route a card's buttons
// take in the console (POST /console/api/requests/decide), and More, which unfolds what it would run. Answered anywhere,
// it moves at once: the page re-reads the list on the event stream's request events. Every value comes from /suggestions.
import { logoFor, sourceLogo } from './logos.js?v=pass8';
import { createDecide } from './decide.js?v=pass8';
import { wholeName, mayBeCut } from './clean.js?v=pass8';

// A suggestion that lapsed can still be taken for a day (the gateway's suggestions.EXPIRE_S and decide()).
export const OPEN_FOR_S = 24 * 3600;
export const LIMIT = 60;

// The verb on a suggestion's first button, as its Telegram card names it (gate/writekinds.py): the soft form of the
// kind's default write (DEFAULT_BY_OFFER_KIND, soft_form). A reply or a follow-up ends in a send, so its button is
// Draft; work ends in a saved file, so Save; a fix ends in a merge and a retry in a start, both shown as Draft.
const VERB = { reply: 'Draft', followup: 'Draft', fix: 'Draft', retry: 'Draft', work: 'Save', prep: 'Save', info: 'Save', deadline: 'Save', other: 'Save' };
export const verbFor = kind => VERB[String(kind || '').toLowerCase()] || 'Save';

// ---- Where it came from, as a real logo -------------------------------------------------------------------------
// The gateway names each suggestion's source (its feed, the connection behind it, that connection's name and logo
// domain). Without it the source is read from what the suggestion rests on (its refs: "mail:<box>:<message>",
// "coursework …", "event …", "PR …"). What Blatbot itself raised (a follow-up, a schedule, a request, a goal, a wait)
// carries Blatbot's own picture. Never a line icon.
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
// What Blatbot raised by itself: its follow-ups, schedules, requests, goals and waits, and the daily sweep's own ideas.
const OWN = /^(?:follow-?ups?|schedules?|requests?|goals?|wait|asks?|runs?|tasks?)\b[\s:#]/i;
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
// { logo } with a picture's address, { bot: true } for Blatbot's own, or {} when the source is not known yet.
export function markOf(row, apiBase = '') {
  const src = row && row.source && typeof row.source === 'object' ? row.source : null;
  const from = src ? sourceLogo(src, apiBase) : '';
  if (from) return { logo: from };
  const service = serviceOf(row && row.refs);
  const logo = service ? logoFor(service) : '';
  if (logo) return { logo };
  const refs = (row && row.refs) || [];
  if (!src && (!refs.length || refs.every(r => OWN.test(String(r || '').trim())))) return { bot: true };
  if (src && !src.key) return { bot: true };
  return {};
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
// A row's name while the gateway gives no headline: its first sentence, the whole of it opened below.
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
  if (isOpen(row, nowS)) return { word: 'Needs you', tone: 'wait' };
  if (row && row.status === 'accepted') return { word: 'Started', tone: 'ok' };
  if (row && row.status === 'dismissed') return { word: 'Skipped', tone: 'off' };
  return { word: 'Lapsed', tone: 'off' };
}

// The tabs, by what he must do: Needs you (his to take), Started (he took it), Closed (skipped, or lapsed for good).
export const TABS = [['needs', 'Needs you', 'Nothing waiting'], ['started', 'Started', 'None started'], ['closed', 'Closed', 'None closed']];
export function tabOf(row, nowS = Date.now() / 1000) {
  if (isOpen(row, nowS)) return 'needs';
  return row && row.status === 'accepted' ? 'started' : 'closed';
}

// The rows shown: what was sent to him as a card (one that never reached him is not his to see), newest first.
export function shownRows(data, tab = '', nowS = Date.now() / 1000) {
  const rows = Array.isArray(data && data.rows) ? data.rows : [];
  return rows.filter(r => r && r.id != null && r.status !== 'failed' && String(r.text || '').trim() && (!tab || tabOf(r, nowS) === tab))
    .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
}

const toDate = s => new Date(Number(s || 0) * 1000);
// When, at the right: "8 min ago" within the hour, "3 h ago" within the day, then the date.
export function whenText(ts, nowS = Date.now() / 1000) {
  const ago = Math.max(0, nowS - Number(ts || 0));
  if (ago < 60) return 'Just now';
  if (ago < 3600) return `${Math.floor(ago / 60)} min ago`;
  if (ago < 86400) return `${Math.floor(ago / 3600)} h ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(toDate(ts));
}

const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);

export function statusHTML(row, nowS = Date.now() / 1000) {
  const st = statusOf(row, nowS);
  return `<span class="st" data-tone="${st.tone}">${esc(st.word)}</span>`;
}

// The card's own headline when the gateway gives it, else its first sentence.
// Its name. One cut by the gateway and not picked up by its words (it stops at "the live") is named by the first sentence
// of the task it would run, when that is a name's length; with neither it is seen to be cut.
const STOPS = /\s(?:the|a|an|your|its|their)\s[a-z]+$/;
export function titleOf(row) {
  const name = wholeName(noIds(row.title || ''), noIds(row.text));
  if (!name) return nameOf(row.text);
  if (!name.endsWith('…') && !(name.split(' ').length === 8 && STOPS.test(name))) return name;
  const task = String(noIds(row.task) || '').replace(/\s+/g, ' ').match(/^.+?[.!?](?=\s|$)/)?.[0].replace(/\.$/, '') || '';
  return task && task.length <= 110 && !/^Draft this\b/.test(task) ? task : `${name.replace(/…$/, '')}…`;
}
// Who it concerns, with where it came from after it when that is something else.
export function whoOf(row, view = {}) {
  const src = row.source && typeof row.source === 'object' ? row.source : null;
  const title = src && src.title ? noIds(src.title) : '';
  const who = noIds(row.who || '') || (markOf(row, view.apiBase || '').bot || !title ? view.botTitle || 'Blatbot' : title);
  return { who, where: title && title !== who ? title : '' };
}

// Its row at the left: the mark, the name, where it stands once it is dealt with, when.
export function rowOf(row, view = {}, nowS = Date.now() / 1000) {
  const mark = markOf(row, view.apiBase || '');
  return { mark: mark.logo ? mark : { bot: mark.bot || !row.source ? view.botAvatar : '' }, title: titleOf(row), status: isOpen(row, nowS) ? '' : statusHTML(row, nowS),
    when: whenText(row.created_at, nowS), at: row.created_at };
}

// The one open: its name, the one line on why now, and its few facts as a small table; what it is and what it would run behind More; ONE filled button in
// the card's own verb and a quiet Skip. `busy` is the answer on its way.
export function openHTML(row, view = {}, nowS = Date.now() / 1000) {
  const id = esc(row.id);
  const live = isOpen(row, nowS);
  const busy = view.busy && view.busy.get ? view.busy.get(String(row.id)) : '';
  const text = wordsOf(row.text);
  const why = noIds(row.why);
  const task = noIds(row.task);
  const { who, where } = whoOf(row, view);
  const dis = busy ? ' disabled' : '';
  const facts = [['Who', who === (view.botTitle || 'Blatbot') ? '' : who], ['From', where], ['When', whenText(row.created_at, nowS)], ['Status', live ? '' : statusOf(row, nowS).word]].filter(([, v]) => v);
  const answers = live ? `<button type="button" class="button button-primary${busy === 'yes' ? ' is-busy' : ''}" data-sg-act="yes"${dis}>${esc(verbFor(row.kind))}</button><button type="button" class="button button-quiet${busy === 'no' ? ' is-busy' : ''}" data-sg-act="no"${dis}>Skip</button>` : '';
  const name = titleOf(row);
  const atRest = text && text !== name && mayBeCut(name);     // a name that may be cut has its words with it
  const more = (text && text !== name && !atRest) || (task && task !== text);
  const moreBtn = !more ? '' : `<button type="button" class="button button-quiet acard-more" data-card-more aria-expanded="false" aria-controls="sg-task-${id}"><span>More</span></button>`;
  return `<article class="acard" data-sg="${id}">
    <div class="decide-scroll">
      <h2 class="decide-name">${esc(name)}</h2>
      ${why ? `<p class="acard-trigger"><span class="acard-trig-mark" aria-hidden="true">${view.icon ? view.icon('undo') : ''}</span><span class="acard-text">${esc(why)}</span></p>` : ''}
      ${atRest ? `<div class="acard-body"><p class="acard-part acard-text">${esc(text)}</p></div>` : ''}
      <dl class="ask-facts">${facts.map(([name, value]) => `<dt>${esc(name)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
      ${!more ? '' : `<div class="acard-fold" id="sg-task-${id}" data-open="false"><div class="acard-fold-inner">${atRest ? '' : `<p class="acard-part acard-text">${esc(text)}</p>`}${task && task !== text ? `<p class="acard-part acard-text">${esc(task)}</p>` : ''}</div></div>`}
    </div>
    ${answers || moreBtn ? `<footer class="decide-bar"><div class="acard-actions">${answers}${moreBtn}</div></footer>` : ''}
  </article>`;
}

export function initTodo(ctx) {
  const { api, post, showNotice, state, icon } = ctx;
  const t = { data: null, busy: new Map() };
  const apiBase = () => (ctx.apiBase ? ctx.apiBase() : '');
  const looks = () => ({ busy: t.busy, apiBase: apiBase(), botAvatar: apiBase() ? `${apiBase()}/avatar` : '', botTitle: ctx.botTitle || 'Blatbot', icon });
  const view = createDecide({ host: () => document.getElementById('todo-content'), name: 'suggested', icon, tabs: TABS, mark: 'auto', onTab: () => render() });

  function renderOff() {
    const bar = document.querySelector('#todo .pb-actions');
    if (!bar) return;
    // Suggestions turned off: the one way to turn them on, as a value that leads to its setting.
    bar.innerHTML = t.data && t.data.enabled === false ? '<a class="button button-secondary sg-off" href="/console/settings" data-route="settings">Off</a>' : '';
  }
  function render(options) {
    const host = document.getElementById('todo-content');
    if (!host || !t.data) return;
    host.setAttribute('aria-busy', 'false');
    renderOff();
    const nowS = Date.now() / 1000;
    const look = looks();
    view.render(shownRows(t.data, view.tab, nowS).map(row => ({ key: String(row.id), row: rowOf(row, look, nowS), html: () => openHTML(row, look),
      sign: JSON.stringify([row.status, row.title, row.text, row.why, row.task, t.busy.get(String(row.id)) || '']) })), options);
  }

  async function refresh({ throwOnError = false, arrived = false } = {}) {
    try {
      if (!t.data) view.waiting(true);
      t.data = await api(`/suggestions?limit=${LIMIT}`);
      view.waiting(false);
      render({ arrived });
    } catch (error) {
      view.failed();
      if (throwOnError) throw error;
      showNotice(`Suggested not refreshed: ${error.message}`, 'error');
    }
  }

  // His answer: the same route a card's button takes from the console, the same answer as the Telegram button.
  async function act(id, decision) {
    if (t.busy.has(id)) return;
    t.busy.set(id, decision); render();
    let done = false;
    try {
      await post('/requests/decide', { id: Number(id), decision });
      done = true;
    } catch (error) {
      showNotice(error.message, 'error', 8000);
    }
    t.busy.delete(id);
    if (done) {
      await view.leave(id);
      t.data = { ...t.data, rows: t.data.rows.map(r => (String(r.id) === id ? { ...r, status: decision === 'yes' ? 'accepted' : 'dismissed' } : r)) };
    }
    render();
    await refresh();
  }

  document.addEventListener('click', event => {
    const act_ = event.target.closest?.('#todo [data-sg-act]');
    if (act_) act(act_.closest('[data-sg]').dataset.sg, act_.dataset.sgAct);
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

  return { refresh, onEvent, onKey: event => view.onKey(event), invalidate: () => { if (state.activeView === 'todo') refresh(); } };
}
