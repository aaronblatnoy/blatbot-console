import { kindIcon, loadExtraRules } from './iconrules.js';
import { initPrepared } from './prepared.js?v=pa2';
import { initMemGraph } from './memgraph.js?v=gearpages1';
import { initBrain } from './brain.js?v=textepisode1';
import { initBrainAccess } from './brainaccess.js?v=viewas1';
import { initGoals } from './goals.js?v=goalpanel1';
import { initTodo } from './todo.js?v=sugg2';
import { initTerminal } from './terminal.js?v=links2';
import { initDreams } from './dreams.js';
import { initArchitecture } from './architecture.js?v=upcoming1';
import { initDuet } from './duet.js?v=caps4';
import { initApprovalCards } from './approvalcard.js?v=fold2';
import { initTools } from './tools.js?v=tools3';
import { capabilityGroups, capabilitiesHTML, inListOrder } from './capgroups.js?v=names1';
import { logoFor } from './logos.js?v=tools2';
import { inboxEvents, barHTML, inboxListHTML, openedHTML, INBOX_PAGE } from './inbox.js?v=ref2';
import { showText, foldAt, wholeSentences, dropClippedTail } from './clean.js';

// Config comes from config.js, served beside this page. Every request this client
// makes, including the live event stream, goes through these two values.
const CONFIG = window.CONSOLE_CONFIG || { apiBase: '/console/api', eventsUrl: '/console/events' };
// The server's own console API: the list of every bot on this server lives here.
const HOME_API = CONFIG.apiBase;
// The bot this page shows. Every other view reads and writes that bot's own console API, so
// switching bots switches everything; the choice is kept in this browser only.
const BOT_KEY = 'console.bot';
const SELECTED_BOT = (() => {
  try { const b = JSON.parse(localStorage.getItem(BOT_KEY) || 'null'); return b && b.api_base ? b : null; } catch { return null; }
})();
const API = SELECTED_BOT ? SELECTED_BOT.api_base : CONFIG.apiBase;
const EVENTS_URL = SELECTED_BOT ? SELECTED_BOT.events_url : CONFIG.eventsUrl;
const BOT_TITLE = SELECTED_BOT ? SELECTED_BOT.title : 'Blatbot';
const CURRENT_BOT = SELECTED_BOT?.slug || 'blatbot';
// The chosen bot is in the address too (?bot=<slug>, absent for the server's own bot), so a link
// opens the right bot; the browser also remembers the last choice.
if (SELECTED_BOT) {
  const u = new URL(location.href);
  if (!u.searchParams.has('bot')) { u.searchParams.set('bot', SELECTED_BOT.slug); history.replaceState(null, '', u.pathname + u.search + u.hash); }
}
function withBot(path) {
  const u = new URL(path, location.origin);
  if (SELECTED_BOT) u.searchParams.set('bot', SELECTED_BOT.slug); else u.searchParams.delete('bot');
  return u.pathname + u.search + u.hash;
}

const state = {
  proofs: [],
  overview: null,
  home: null,
  streamState: 'connecting',
  people: [],
  unassigned: [],
  personDirty: false,
  editorPerson: null,
  ownEvents: [],
  roles: [],
  rolesSummary: null,
  whoCanMatches: [],
  roleOpen: new Set(),
  roleAffectsText: new Map(),
  roleAffectsTimers: new Map(),
  scopes: [],
  scopesBreakdown: [],
  requests: [],
  tasks: [],
  schedules: [],
  schedulesPaused: false,
  groups: [],
  connections: null,
  bots: null,
  openBots: new Set(),
  botBusy: '',
  openConnections: new Set(),
  connectionPick: '',
  connectionBusy: '',
  openGroups: new Set(), // chat ids whose member list is expanded
  health: null,
  inbox: null,
  outbox: null,
  followups: null,
  suggestions: null,
  settings: ['Speaking', 'Safety', 'Memory', 'Engine', 'Pages', 'Other'],
  settingStatus: {},
  selectedPerson: null,
  selectedWaiting: 0,
  activityFilter: 'all',
  activityLimit: 40,
  search: '',
  eventSource: null,
  reconnectTimer: null,
  reconnectAttempt: 0,
  noticeTimer: null,
  activeView: 'overview',
  taskId: null,
  loaded: Object.create(null),
  invalidated: Object.create(null),
  taskLedgers: new Map(),
};

const VIEW_PATHS = {
  everything: '/console/',
  channel: '/console/c',
  workstream: '/console/w',
  session: '/console/s',
  overview: '/console/overview',
  // A node of the Overview's map with no page of its own: /console/overview/<node> (architecture.js screen()).
  card: '/console/overview',
  approvals: '/console/approvals',
  runs: '/console/runs',
  inbox: '/console/inbox',
  timers: '/console/upcoming',
  memory: '/console/memory',
  permissions: '/console/permissions',
  scopes: '/console/permissions/all',
  outbox: '/console/outbox',
  people: '/console/people',
  groups: '/console/groups',
  connections: '/console/connections',
  bots: '/console/bots',
  pages: '/console/pages',
  settings: '/console/settings',
  proactive: '/console/proactive',
  goals: '/console/goals',
  todo: '/console/suggested',
  newbot: '/console/bots/new',
};
// Pages that live under another menu item: the menu marks the parent as current.
const NAV_PARENT = { scopes: 'permissions', card: 'overview' };
const VIEW_TITLES = { everything: 'Conversations', channel: 'Channel', workstream: 'Workstream', session: 'Session', overview: 'Overview', card: 'Overview', approvals: 'Approvals', runs: 'Runs', inbox: 'Event inbox', timers: 'Upcoming', memory: 'Memory',
  permissions: 'Permissions', scopes: 'Every permission', outbox: 'Outbox', people: 'People', groups: 'Group chats', connections: 'Connections', bots: 'Bot', newbot: 'New bot', pages: 'Pages', settings: 'Settings', proactive: 'Proactive', goals: 'Goals', todo: 'Suggested' };
// The chat views sit in the new sidebar; every other view is the console as it was, with its own sidebar.
const CHAT_VIEWS = new Set(['everything', 'channel', 'workstream', 'session', 'newbot']);
// Approvals and Goals also open inside the chat shell (its sidebar stays); the same pages open
// in the console as it was when they are reached from its own sidebar (the address then carries ?mode=console).
const SHELL_PAGES = new Set(['approvals', 'goals', 'todo']);
const SHELL_ROUTES = new Set([...CHAT_VIEWS, ...SHELL_PAGES]);
// Every older address keeps working: each one moves to its new home.
const OLD_PATHS = {
  home: VIEW_PATHS.overview, requests: VIEW_PATHS.approvals, activity: VIEW_PATHS.runs, tasks: VIEW_PATHS.runs,
  messages: VIEW_PATHS.inbox, schedules: VIEW_PATHS.timers, followups: VIEW_PATHS.timers, roles: VIEW_PATHS.permissions,
  health: VIEW_PATHS.settings, scopes: VIEW_PATHS.scopes, overview: VIEW_PATHS.overview, approvals: VIEW_PATHS.approvals,
  runs: VIEW_PATHS.runs, inbox: VIEW_PATHS.inbox, timers: VIEW_PATHS.timers, memory: VIEW_PATHS.memory, permissions: VIEW_PATHS.permissions,
  outbox: VIEW_PATHS.outbox, people: VIEW_PATHS.people, groups: VIEW_PATHS.groups, connections: VIEW_PATHS.connections, bots: VIEW_PATHS.bots, pages: VIEW_PATHS.pages, settings: VIEW_PATHS.settings,
  todo: VIEW_PATHS.todo,
};
const OLD_DEEP_PATHS = { '/console/people/roles': VIEW_PATHS.permissions, '/console/people/groups': VIEW_PATHS.groups, '/console/scopes': VIEW_PATHS.scopes };
// Plain words for values the backend stores as code names. The stored value is unchanged.
const CHOICE_WORDS = {
  GATE_EXECUTOR: { claude: 'Claude Code', jev: 'Jev, the fast engine' },
  GATE_STRONG_MODEL: { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' },
  GATE_FAST_MODEL: { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' },
  GATE_TASK_PICKER: { jev: 'Typed judgments', router: 'The writing model' },
  GATE_HTML_PAGES_AUDIENCE: { off: 'No one', owner: 'Only you', everyone: 'Everyone' },
};
// Switches for finished migrations and engine internals: kept, but out of the everyday list.
const ADVANCED_SETTINGS = new Set(['GATE_INBOX', 'GATE_PERSON_INBOX', 'GATE_RUN_OUTCOMES', 'GATE_NATIVE_DEFER', 'GATE_AUTO_MODE',
  'GATE_DECIDE_GRAPH', 'GATE_TASK_PICKER', 'GATE_EXECUTOR', 'GATE_EXECUTOR_FALLBACK', 'SESSION_MAX_AGE_HOURS',
  'GATE_CONTEXT_BUDGET_CHARS', 'GATE_VAULT_ATTACH_BUDGET_CHARS', 'GATE_TELEGRAM_STALE_MIN', 'GATE_ACCESS_ASKS']);
const sentenceCase = value => { const text = String(value || ''); return text ? text[0].toUpperCase() + text.slice(1) : text; };
const roleLabel = name => sentenceCase(name);

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Accept': 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const message = typeof payload === 'object'
      ? payload.error || payload.detail || payload.message || `Request failed (${response.status})`
      : payload || `Request failed (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }
  return payload;
}

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
// The Proactive view and the Overview diagram's External events node live in prepared.js.
const prepared = initPrepared({ api, post, escapeHTML, icon, kindIcon, relTime, formatTime, showNotice, state, apiBase: () => API,
  statusHTML: (kind, value) => statusHTML(kind, value), statusOf: (kind, value) => statusOf(kind, value), botTitle: BOT_TITLE });
// The runner terminal on a bot card (terminal.js): a live shell in the bot's own environment.
const terminal = initTerminal({
  escapeHTML, icon, homeBase: HOME_API, state, configureBot,
  onChanged: (slug, changes) => {
    // Read back from the terminal: a change restarts the bot a moment later; follow it.
    if (!changes || changes.some(c => c.restart)) { state.botRestartUntil = Date.now() + 60000; watchBots(); }
    refreshBots({ quiet: true });
  },
});
// Who can read the brain (each fact's and episode's access mark and readers, and View as) lives in brainaccess.js.
const access = initBrainAccess({ api, post, escapeHTML, icon, showNotice, ownerName: () => duet.owner(),
  reloadGraph: () => memgraph.reloadPanel(), reloadEpisode: () => brain.reloadPanel(),
  readerChanged: () => { brain.readerChanged(); memgraph.readerChanged(); } });
// The memory graph inside the Memory view lives in memgraph.js.
const memgraph = initMemGraph({ api, escapeHTML, icon, showNotice, state, factEpisodes: (id, text) => brain.showFact(id, text), accessLine: f => access.line(f),
  reader: () => access.reader() });
// The brain's episodes and files (read whole, found and fetched) sit above the graph, in brain.js.
const brain = initBrain({ api, escapeHTML, icon, avatar: (...a) => avatar(...a), channelMark: (...a) => channelMark(...a), showNotice, state,
  apiBase: () => API, ownerName: () => duet.owner(), focusNode: id => memgraph.focus(id), accessLine: (e, kind) => access.line(e, kind), reader: () => access.reader() });
// The Goals view and the Overview diagram's Goals node live in goals.js.
const goalsView = initGoals({ ownerName: () => duet.owner(), api, post, escapeHTML, icon, relTime, formatTime, showNotice, state, approvalCards: () => approvalCards });
// The Suggested view: the tasks Blatbot suggests, as their cards' rows (todo.js).
const todoView = initTodo({ ownerName: () => duet.owner(), api, post, escapeHTML, icon, relTime, formatTime, showNotice, state, apiBase: () => API, botTitle: BOT_TITLE });
// The Overview's architecture diagram lives in architecture.js.
const architecture = initArchitecture({
  api, icon, kindIcon, state, escapeHTML,
  path: route => VIEW_PATHS[route] || VIEW_PATHS.overview, pageTitle: route => VIEW_TITLES[route] || 'Open',
  sourcesNode: () => prepared.loopNode(), sourceIcon: f => prepared.sourceIcon(f), goalsNode: () => goalsView.loopNode(),
  timerCounts: () => timerCounts(), pendingRequests: () => pendingRequests(), recentFailures: kind => recentFailures(kind),
  navigate: path => navigate(path),
});
// An approval drawn as the card he gets on Telegram (the gateway serves it as data) lives in approvalcard.js.
const approvalCards = initApprovalCards({ escapeHTML, icon, avatar, apiBase: () => API, scopeChips: scopes => scopeLabelChips(scopes) });
// The Dreams card under the graph (the nightly memory review) lives in dreams.js.
const dreams = initDreams({ api, post, escapeHTML, icon, showNotice });
// The Tools section of the Settings page (every tool's class and the permission that applies to it) lives in tools.js.
const toolsView = initTools({ api, post, escapeHTML, icon, formatTime, botTitle: () => BOT_TITLE, avatarUrl: () => `${API}/avatar` });
const duet = initDuet({ botTitle: BOT_TITLE, apiBase: () => API, api, post, escapeHTML, icon, avatar: (...a) => avatar(...a), channelMark: (...a) => channelMark(...a), formatTime, showNotice, state, navigate: (...a) => navigate(...a), surfaceWord: (...a) => surfaceWord(...a) });

function escapeHTML(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
}

function formatTime(value) {
  if (!value) return 'unknown';
  // The API stamps times as unix SECONDS; Date wants milliseconds. Without this every
  // timestamp in the console renders as January 1970, which is what it used to do.
  const number = Number(value);
  const date = new Date(Number.isFinite(number) && number > 0 && number < 1e12 ? number * 1000 : value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
}

function formatDuration(seconds) {
  if (!Number.isFinite(Number(seconds))) return 'unknown';
  let remaining = Math.max(0, Number(seconds));
  const days = Math.floor(remaining / 86400); remaining %= 86400;
  const hours = Math.floor(remaining / 3600); remaining %= 3600;
  const minutes = Math.floor(remaining / 60);
  return [days && `${days}d`, (hours || days) && `${hours}h`, `${minutes}m`].filter(Boolean).join(' ');
}

function showNotice(message, type = 'info', timeout = 5000) {
  const notice = $('#notice');
  notice.textContent = message;
  notice.className = `notice${type === 'error' ? ' is-error' : ''}`;
  notice.hidden = false;
  clearTimeout(state.noticeTimer);
  if (timeout) state.noticeTimer = setTimeout(() => { notice.hidden = true; }, timeout);
}

function setStarting(isStarting, detail = '') {
  $('#startup-banner').hidden = !isStarting;
  if (detail) $('#startup-detail').textContent = detail;
}

// The one way a status is shown (the owner, 2026-12-21): a plain word coloured by tone, in its own column
// (<span class="st" data-tone>, frame.css). The word and the tone come from the kind of record and its state,
// one table per kind; never from one map keyed only on a stored state name: a follow-up timer stored as
// "pending" is merely set and not due yet, while a request stored as "pending" waits on his yes. That shared
// map made timers he had approved read "Waiting on you". Tones: wait (needs him), bad (failed, declined),
// run (working now), ok (done, sent, scheduled), off (cancelled, expired, lapsed).
const STATUS = {
  request: { pending: ['Waiting on you', 'wait'], queued: ['Queued', 'run'], approved: ['Approved', 'run'], running: ['Running', 'run'],
    done: ['Done', 'ok'], failed: ['Failed', 'bad'], interrupted: ['Interrupted', 'bad'], rejected: ['Declined', 'bad'],
    cancelled: ['Cancelled', 'off'], expired: ['Expired', 'off'], suggested: ['Suggested', 'ok'] },
  task: { open: ['Open', 'run'], running: ['Running', 'run'], done: ['Done', 'ok'], failed: ['Failed', 'bad'], closed: ['Closed', 'off'] },
  // An inbox event: "open" is a proof review kept open until a later proof answers it; "held" is a message whose
  // request waits for his go after a usage limit.
  event: { pending: ['Queued', 'run'], queued: ['Queued', 'run'], running: ['Running', 'run'], done: ['Done', 'ok'], failed: ['Failed', 'bad'],
    open: ['Open', 'run'], held: ['Held for you', 'wait'] },
  message: { queued: ['Queued', 'run'], sending: ['Sending', 'run'], held: ['Held', 'wait'], failed: ['Failed', 'bad'],
    sent: ['Sent', 'ok'], delivered: ['Delivered', 'ok'], quiet: ['Quiet', 'off'] },
  // A follow-up timer: the gateway's derived state (console/timerstate.py) first; its stored status only on an
  // older gateway, where "pending" is a timer not fired yet.
  followup: { scheduled: ['Scheduled', 'ok'], due: ['Due now', 'run'], running: ['Running', 'run'], waiting: ['Waiting on you', 'wait'],
    done: ['Done', 'ok'], declined: ['Declined', 'bad'], failed: ['Failed', 'bad'], cancelled: ['Cancelled', 'off'],
    pending: ['Scheduled', 'ok'], fired: ['Done', 'ok'] },
  // A prepared action on the Proactive page, by its outcome (gate/prepared.py).
  prepared: { preparing: ['Preparing', 'run'], pending: ['Asked', 'wait'], asked: ['Asked', 'wait'], deferred: ['Asked', 'wait'],
    done: ['Done', 'ok'], taken: ['Taken', 'ok'], delivered: ['Delivered', 'ok'], already: ['Already done', 'ok'],
    declined: ['Declined', 'bad'], failed: ['Failed', 'bad'], no_route: ['No way to send', 'bad'],
    lapsed: ['Lapsed', 'off'], dropped: ['Dropped', 'off'], withdrawn: ['Withdrawn', 'off'], dismissed: ['Dismissed', 'off'] },
  schedule: { proposed: ['Needs your yes', 'wait'], active: ['Scheduled', 'ok'], running: ['Running', 'run'], failing: ['Failing', 'bad'],
    paused: ['Paused', 'off'], ended: ['Ended', 'off'], stopped: ['Stopped', 'off'] },
  suggestion: { pending: ['Suggested', 'run'], accepted: ['Accepted', 'ok'], approved: ['Accepted', 'ok'], dismissed: ['Dismissed', 'off'],
    rejected: ['Dismissed', 'off'], expired: ['Expired', 'off'] },
  connection: { connected: ['Connected', 'ok'], pending: ['Waiting', 'wait'], failed: ['Not working', 'bad'], unavailable: ['Off', 'off'] },
};
// A request or task state of the form waiting_<who> waits on the owner.
const WAITING_STATE = /^waiting_[a-z]+$/;
function statusOf(kind, value) {
  const v = String(value || '');
  if ((kind === 'request' || kind === 'task') && WAITING_STATE.test(v)) return { word: 'Waiting on you', tone: 'wait' };
  const hit = STATUS[kind]?.[v];
  return hit ? { word: hit[0], tone: hit[1] } : { word: v.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()), tone: 'ok' };
}
function stateWord(value, kind = 'request') { return statusOf(kind, value).word; }
function statusHTML(kind, value) {
  const s = statusOf(kind, value);
  return `<span class="st" data-tone="${s.tone}">${escapeHTML(s.word)}</span>`;
}
const SURFACE_WORDS = { telegram: 'Telegram', imessage: 'iMessage', sms: 'Text', text: 'Text', email: 'Email', voice: 'Phone', web: 'Web', schedule: 'Schedule', timer: 'Timer', console: 'Console', a2a: 'Agent' };
function surfaceWord(value) { return SURFACE_WORDS[String(value || '').toLowerCase()] || (value ? String(value) : ''); }

// Group messages are stored with a routing note in front ("[telegram group: X | from: Y |
// your reply goes to ...]") and runs sometimes start with "STATUS: OK". Neither is for a person
// to read: show the message itself, and the group as its own label.
function cleanText(value) {
  let text = String(value || '');
  let group = '';
  const m = text.match(/^\s*\[telegram group:\s*([^|\]]+)(?:\|[^\]]*)?\]\s*/i);
  if (m) { group = m[1].trim(); text = text.slice(m[0].length); }
  text = text.replace(/^((?:[^:\n]{1,60}):\s*)?STATUS:\s*(OK|DONE|STOP|INCOMPLETE|FAILED)\b[\s.:]*/i, '$1');
  // An inbox routing header ("[inkbox:group_whatsapp conversation_id=... from=...]") is for the gate, not a person.
  text = text.replace(/^\s*\[inkbox:[^\]]*\]\s*/i, '');
  // A goal check that answered in raw JSON shows its progress line, not the JSON.
  const json = text.match(/^((?:[^:{\n]{1,60}):\s*)?\{\s*"progress"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (json) { try { text = (json[1] || '') + JSON.parse(`"${json[2]}"`); } catch { text = (json[1] || '') + json[2]; } }
  return { text: text.trim(), group };
}
// What a row may show: no ids, no internal instruction, no private-use card markers (clean.js decides).
const clean = value => showText(cleanText(value).text);

// A row shows its lead, never a paragraph: whole sentences up to about max characters.
function lead(text, max = 160) {
  const t = dropClippedTail(String(text || '').replace(/\s+/g, ' ').trim());
  if (t.length <= max) return t;
  const { head } = foldAt(t, max);
  if (head && head.length < t.length && head.length <= max * 1.5) return head;
  // No sentence end near the limit: the last whole sentence before it, else the words that fit.
  const ends = [...t.slice(0, max).matchAll(/[.!?][)"'\u201d\u2019]*(?=\s)/g)];
  if (ends.length) { const last = ends[ends.length - 1]; return t.slice(0, last.index + last[0].length); }
  return wholeSentences(t.slice(0, max), true);
}
// The lead at rest and the rest behind a More control, which ends on whole sentences.
function foldedText(text, max = 160) {
  const t = dropClippedTail(String(text || '').replace(/[ \t]+/g, ' ').trim());
  const head = lead(t, max);
  const flat = t.replace(/\s+/g, ' ');
  if (!head || head.length >= flat.length) return escapeHTML(t);
  const rest = flat.slice(head.length).trim();
  return `${escapeHTML(head)} <details class="fold-more"><summary>More</summary><span class="fold-rest">${escapeHTML(rest)}</span></details>`;
}
function uniqueNames(list = []) {
  return [...new Set(list.map(person => typeof person === 'string' ? person : (person.display || person.key || '')).filter(Boolean))];
}

function scopeChips(scopes = []) {
  return scopes.length
    ? scopes.map(scope => `<span class="scope-chip">${escapeHTML(scope)}</span>`).join('')
    : '<span class="muted">no scopes</span>';
}

function routeFromPath(pathname = location.pathname) {
  const path = pathname.replace(/\/+$/, '') || '/console';
  if (path === '/console') return { view: 'everything', taskId: null };
  for (const [prefix, view, key] of [['/console/c/', 'channel', 'channelKey'], ['/console/w/', 'workstream', 'workstreamKey'], ['/console/s/', 'session', 'sessionId'], ['/console/todo/', 'todo', 'todoKey']]) {
    if (path.startsWith(prefix)) {
      let value = path.slice(prefix.length);
      try { value = decodeURIComponent(value); } catch { /* keep the raw value */ }
      return { view, taskId: null, [key]: value };
    }
  }
  if (path.startsWith(`${VIEW_PATHS.overview}/`)) {
    let cardId = path.slice(VIEW_PATHS.overview.length + 1);
    try { cardId = decodeURIComponent(cardId); } catch { /* keep the raw id */ }
    return { view: 'card', taskId: null, cardId };
  }
  for (const prefix of ['/console/runs/', '/console/activity/', '/console/tasks/']) {
    if (path.startsWith(prefix)) {
      const encodedId = path.slice(prefix.length);
      let taskId = encodedId;
      try { taskId = decodeURIComponent(encodedId); } catch { /* keep the raw id */ }
      const canonical = `${VIEW_PATHS.runs}/${encodeURIComponent(taskId)}`;
      return { view: 'runs', taskId, redirect: path === canonical ? null : canonical };
    }
  }
  const view = Object.keys(VIEW_PATHS).find(name => VIEW_PATHS[name].replace(/\/+$/, '') === path);
  if (view) return { view, taskId: null };
  if (OLD_DEEP_PATHS[path]) return { ...routeFromPath(OLD_DEEP_PATHS[path]), redirect: OLD_DEEP_PATHS[path] };
  const old = path.match(/^\/console\/([a-z]+)$/);
  if (old && OLD_PATHS[old[1]]) {
    const target = OLD_PATHS[old[1]];
    return { ...routeFromPath(target), redirect: target };
  }
  return { view: 'everything', taskId: null, unknown: true };
}

// A bookmark with an old #page address goes to that page's new home.
function oldHashTarget() {
  const name = (location.hash || '').replace(/^#\/?/, '').toLowerCase();
  return name && OLD_PATHS[name] ? OLD_PATHS[name] : null;
}

function updateWaitingCount() {
  const count = pendingRequests().length + (state.proofs || []).length;
  for (const navBadge of $$('#nav-waiting-count, #duet-waiting-count')) {
    navBadge.hidden = !count;
    navBadge.textContent = count;
  }
  const approvalsCount = $('#approvals-count');
  if (approvalsCount) { approvalsCount.textContent = count; approvalsCount.className = `badge${count ? ' tone-waiting' : ''}`; }
}

// Cards answered elsewhere (on Telegram, or in another window) fold away before the list is drawn again.
async function foldGone(pending) {
  const still = new Set(pending.map(request => String(request.id)));
  const gone = pendingRequests().filter(request => !still.has(String(request.id)));
  await Promise.all(gone.map(request => approvalCards.foldAway($(`#main [data-view]:not([hidden]) .acard[data-request-id="${CSS.escape(String(request.id))}"]`))));
}

// A card answered on Telegram closes here too: while a page that shows the waiting asks is open they are read
// again every 20 s (and as soon as the window is back), and drawn again only when they changed.
const waitingSignature = list => list.map(request => `${request.id}:${request.updated_at}`).join(',');
async function checkWaiting() {
  if (document.hidden || !['overview', 'approvals'].includes(state.activeView) || !state.loaded[state.activeView]) return;
  if (document.activeElement?.closest?.('.acard textarea')) return;      // never under his typing
  let pending;
  try { pending = await api('/requests?state=pending'); } catch { return; }
  if (waitingSignature(pending) === waitingSignature(pendingRequests())) return;
  await foldGone(pending);
  state.requests = [...pending, ...state.requests.filter(request => request.state !== 'pending')]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  if (state.activeView === 'approvals') renderApprovals();
  else { const block = $('#home-content .home-waiting'); if (block) block.outerHTML = homeWaitingBlock(); updateWaitingCount(); }
}
setInterval(checkWaiting, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkWaiting(); });

async function refreshWaitingCount() {
  const pending = await api('/requests?state=pending');
  state.requests = [...pending, ...state.requests.filter(request => request.state !== 'pending')]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  updateWaitingCount();
}

// The gateway answers one request at a time: what the first view does not draw (the waiting count, the
// bot list) is asked once that view has its content, or after 1.5 s at the latest.
let firstViewDone;
const firstView = new Promise(resolve => { firstViewDone = resolve; });
const afterFirstView = fn => Promise.race([firstView, new Promise(r => setTimeout(r, 1500))]).then(fn);

async function loadView(view = state.activeView, { force = false } = {}) {
  if (!force && state.loaded[view] && !state.invalidated[view]) {
    if (view === 'runs' && state.taskId) await openTask(state.taskId);
    return;
  }
  try {
    const t = { throwOnError: true };
    if (CHAT_VIEWS.has(view)) await duet.refresh(view, t);
    if (view === 'overview') await refreshHome(t);
    if (view === 'card') await refreshCardScreen(t);
    if (view === 'approvals') await refreshApprovals(t);
    if (view === 'runs') await refreshActivity(t);
    if (view === 'inbox' || view === 'outbox') await refreshMessages(t);
    // Upcoming reads only its own two routes. The timers first: they come back in a tenth of a second, while the
    // schedules route holds the gateway for seconds (2026-12-21) and anything asked beside it waits behind it.
    if (view === 'timers') { renderUpcoming(); await refreshFollowups(t); await refreshSchedules(t); }
    if (view === 'memory') { brain.refresh(); access.refresh(); memgraph.refresh(); dreams.refresh(); await refreshMemory(t); }
    if (view === 'permissions') await Promise.all([refreshRoles(t), refreshSettings(t)]);
    if (view === 'scopes') await refreshScopesBreakdown(t);
    if (view === 'people') await refreshPeople(t);
    if (view === 'groups') await refreshGroups(t);
    if (view === 'connections') await refreshConnections(t);
    if (view === 'bots') { await refreshBots(t); watchBots(); }
    if (view === 'pages') await refreshPages(t);
    if (view === 'proactive') { await prepared.refresh(t); refreshSuggestions(); }
    if (view === 'goals') await goalsView.refresh(t);
    if (view === 'todo') await todoView.refresh(t);
    if (view === 'settings') { toolsView.refresh(); await Promise.all([refreshSettings(t), refreshHealth(t)]); }
    state.loaded[view] = true; state.invalidated[view] = false;
    refreshPageParts(view).catch(() => {});
    if (state.networkTries?.[view]) {
      state.networkTries[view] = 0;
      const notice = $('#notice');
      if (notice?.classList.contains('is-error') && /^Could not load /.test(notice.textContent)) notice.hidden = true;
    }
    setStarting(false);
    firstViewDone();
    if (view === 'runs' && state.taskId) await openTask(state.taskId);
  } catch (error) {
    if ([502, 503, 504].includes(error.status)) {
      // 502 and 504 are the proxy answering while the bot restarts: wait and retry, like 503.
      setStarting(true, (error.status === 503 && error.message) || 'The console will retry when the API is ready.');
      renderUnavailable();
      window.setTimeout(() => loadSnapshot({ quiet: true }), 4000);
      return;
    }
    setStarting(false);
    if (!(error instanceof ApiError)) {
      // A dropped connection (the bot restarting, a network blip): try again after a growing
      // pause before showing an error, and keep trying quietly after it, so a view that failed
      // while its bot was away fills in by itself once the bot answers.
      const tries = state.networkTries?.[view] || 0;
      state.networkTries = { ...(state.networkTries || {}), [view]: tries + 1 };
      if (tries < NETWORK_PAUSES.length) {
        window.setTimeout(() => { if (state.activeView === view) loadView(view, { force: true }); }, NETWORK_PAUSES[tries]);
        return;
      }
      showNotice(`Could not load ${VIEW_TITLES[view] || view}: ${error.message}`, 'error', 0);
      renderUnavailable();
      window.setTimeout(() => { if (state.activeView === view && !state.loaded[view]) loadView(view, { force: true }); }, NETWORK_QUIET_RETRY);
      return;
    }
    showNotice(`Could not load ${VIEW_TITLES[view] || view}: ${error.message}`, 'error', 0);
    renderUnavailable();
  }
}
const NETWORK_PAUSES = [1500, 4000, 9000];
const NETWORK_QUIET_RETRY = 15000;

async function loadSnapshot({ quiet = false } = {}) {
  state.invalidated[state.activeView] = true;
  const loads = [loadView(state.activeView, { force: true })];
  if (state.activeView !== 'overview') loads.push(refreshWaitingCount());
  await Promise.all(loads);
  if (!quiet) showNotice('Console refreshed.');
}

function renderUnavailable() {
  for (const selector of ['#home-content', '#approvals-content', '#activity-list', '#inbox-content', '#outbox-content', '#memory-content', '#pages-content', '#people-list', '#groups-list', '#health-content', '#settings-list']) {
    const target = $(selector);
    if (target && !target.children.length) target.innerHTML = '<div class="empty-state">Data is not available yet.</div>';
  }
}

function pendingRequests() {
  return state.requests.filter(request => request.state === 'pending');
}

function relativeAge(value) {
  if (!value) return 'unknown';
  const number = Number(value);
  const ms = Number.isFinite(number) && number > 0
    ? (number < 1e12 ? number * 1000 : number)
    : Date.parse(value);
  if (!Number.isFinite(ms)) return 'unknown';
  let seconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

async function refreshHome({ throwOnError = false } = {}) {
  try {
    const [overview, pending] = await Promise.all([api('/overview'), api('/requests?state=pending')]);
    if (state.loaded.overview) await foldGone(pending);
    state.overview = overview;
    state.requests = [...pending, ...state.requests.filter(request => request.state !== 'pending')]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    loadScopeLabels();
    // Older overview APIs omit the actual error; resolve it from the last run.
    if ((state.overview.stuck || []).some(row => row.kind === 'schedule' && /it did not say why/i.test(row.sentence))) {
      try {
        const payload = await api('/schedules');
        for (const row of state.overview.stuck) {
          const run = (payload.schedules || []).find(item => String(item.id) === String(row.id))?.last_run;
          if (row.kind === 'schedule' && /it did not say why/i.test(row.sentence) && (run?.result_line || run?.final_status)) {
            row.sentence = `${row.title}: ${run.result_line || run.final_status}`;
          }
        }
      } catch { /* Keep the overview usable if schedule details are unavailable. */ }
    }
    state.loaded.overview = true;
    state.invalidated.overview = false;
    renderHome();
    refreshLoopData();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Overview not refreshed: ${error.message}`, 'error');
  }
}

// The loop diagram's counts come from several read-only endpoints; any that fail leave their node at its last value.
async function refreshLoopData() {
  const get = path => api(path).catch(() => null);
  const [health, followups, schedules, memory, summary, groups, directory, settings, inboxData, outboxData] = await Promise.all([
    get('/health'), get('/followups'), get('/schedules'), get('/memory'), state.rolesSummary ? state.rolesSummary : get('/roles/summary'),
    get('/groups'), get('/people/directory'), state.settings.length ? state.settings : get('/settings'), get('/inbox'), get('/outbox')]);
  if (inboxData) state.inbox = inboxData;
  if (outboxData) state.outbox = outboxData;
  if (health) state.health = health;
  if (followups) state.followups = followups;
  if (schedules) state.schedules = schedules.schedules || state.schedules;
  if (memory) state.memory = memory;
  if (summary) state.rolesSummary = summary;
  if (groups) state.groups = groups.groups || state.groups;
  if (directory) { state.people = directory.people || state.people; state.contactKinds = directory.contact_kinds || state.contactKinds; }
  if (Array.isArray(settings)) state.settings = settings;
  drawLoop();
  updateMessagesBadge();
  updateNavCounts();
}

// Overview wording comes from the API; legacy missing reasons are resolved
// from the schedule last run above. Labels and empty states are UI chrome.
const HOME_OUTCOME_STATE = { finished: 'done', could_not_finish: 'pending', declined: 'neutral', failed: 'failed' };
const HOME_OUTCOME_WORD = { finished: 'Finished', could_not_finish: 'Could not finish', declined: 'Declined', failed: 'Failed' };

function homeActionButtons(actions) {
  return (actions || [])
    .map(a => a.action === 'wait' ? `<span class="muted">${escapeHTML(a.label)}</span>` : `<button type="button" class="button ${a.action === 'approve' ? 'button-primary' : 'button-secondary'}" data-home-action="${escapeHTML(JSON.stringify(a))}">${escapeHTML(a.label)}</button>`)
    .join('');
}

// A block that opens in place (2026-12-12: fewer things on screen at once): at rest only its
// title bar shows; a click on the bar or its chevron opens it, and the page remembers that while it
// stays loaded, so a live redraw never folds it again.
function foldIsOpen(key, byDefault = false) { return state.folds?.[key] ?? byDefault; }
function foldChevron(key, title) {
  const open = foldIsOpen(key);
  return `<button type="button" class="icon-button fold-chev" data-fold-toggle aria-expanded="${open}" aria-controls="${escapeHTML(key)}-body" aria-label="${escapeHTML(title)}">${icon('chev')}</button>`;
}
function foldBody(key, body) {
  return `<div class="fold-body" id="${escapeHTML(key)}-body"${foldIsOpen(key) ? '' : ' inert'}><div class="fold-inner">${body}</div></div>`;
}
function toggleFold(box) {
  const key = box.dataset.fold;
  const open = box.classList.contains('is-folded');
  state.folds = { ...(state.folds || {}), [key]: open };
  box.classList.toggle('is-folded', !open);
  box.querySelector(':scope > .fold-body, :scope > * > .fold-body')?.toggleAttribute('inert', !open);
  for (const chev of box.querySelectorAll('[data-fold-toggle]')) if (chev.closest('[data-fold]') === box) chev.setAttribute('aria-expanded', String(open));
}
document.addEventListener('click', event => {
  const hit = event.target.closest('[data-fold-toggle], [data-fold] > .title-bar, [data-fold] > [data-fold-head]');
  if (!hit || (event.target.closest('a, button, input, select, textarea, summary') && !event.target.closest('[data-fold-toggle]'))) return;
  const box = hit.closest('[data-fold]');
  if (box) toggleFold(box);
});

// ---- At rest, fewer things at once (2026-12-12: fewer things on screen at once) ------------
// Shared rules every list page follows, applied to whatever a view has drawn (so a live redraw keeps
// them): a page's secondary cards are their title bar at rest and open in place; a long list shows
// its first rows and the rest one click away. Nothing is removed: every row and value is still
// drawn, only folded. What each page folds is named here.
const REST_FOLD = {
  memory: ['User instructions', 'Past messages', 'User notes', 'Who can read it', 'Graph memory', 'Task progress', 'Workstreams'],
  proactive: ['Settings', 'Sources', 'Learned', 'Downgraded'],
  goals: ['Heartbeat'],
  permissions: ['Always allowed', 'Notes and memory'],
  settings: ['Speaking', 'Safety', 'Memory', 'Engine', 'Pages', 'Other'],
};
// Sections inside a card that fold under their own band: [heading selector, its text].
const REST_SECTIONS = {
  bots: [['.bot-choice > .bot-choice-title', 'Contact'], ['.bot-choice > .bot-choice-title', 'Connections'], ['.bot-choice > .bot-choice-title', 'Keys'], ['.bot-choice > .bot-choice-title', 'Owner'], ['.bot-choice > .bot-choice-title', 'Model']],
};
// [container selector, the rows in it, how many show at rest]
const REST_LISTS = [
  ['#activity-list', ':scope > .activity-row', 5],
  ['#suggestions-content > .msg-list', ':scope > .msg-row', 6],
  ['#outbox-content .msg-list', ':scope > .msg-row', 3],
  ['#goal-list-card .prep-table', ':scope > .goal-row:not(.prep-head)', 8],
  ['#people-list', ':scope > .person-row', 8],
  ['#connections-list .conn-group', ':scope > .conn-row', 8],
  ['#groups-list', ':scope > .group-card', 10],
  ['#pages-content .page-cards', ':scope > .page-card', 9],
];
function restKey(view, text) { return `${view}:${String(text).trim()}`; }
function foldCardAtRest(card, key, bar = card.querySelector(':scope > .title-bar')) {
  if (!bar || card.querySelector(':scope > .fold-body')) return;
  if (!bar.matches('.title-bar')) bar.setAttribute('data-fold-head', '');
  const body = document.createElement('div');
  body.className = 'fold-body';
  body.id = `${key.replace(/[^\w-]+/g, '-')}-body`;
  const inner = document.createElement('div');
  inner.className = 'fold-inner';
  while (bar.nextSibling) inner.appendChild(bar.nextSibling);
  body.appendChild(inner);
  card.appendChild(body);
  card.dataset.fold = key;
  const open = foldIsOpen(key);
  card.classList.toggle('is-folded', !open);
  body.inert = !open;
  let actions = bar.querySelector(':scope > .tb-actions');
  if (!actions) { actions = document.createElement('div'); actions.className = 'tb-actions'; bar.appendChild(actions); }
  for (const child of [...bar.children]) if (child !== actions && child.matches('.pill, .badge, .button, .prep-chips, .segmented, .search-field, a, button')) { child.classList.add('fold-show'); actions.appendChild(child); }
  actions.insertAdjacentHTML('beforeend', `<button type="button" class="icon-button fold-chev" data-fold-toggle aria-expanded="${open}" aria-controls="${body.id}" aria-label="${escapeHTML(bar.querySelector('h2, h3')?.textContent.trim() || 'Open')}">${icon('chev')}</button>`);
}
function limitListAtRest(list, rows, n, key) {
  const items = [...list.querySelectorAll(rows)];
  list.querySelector(':scope > .rest-more')?.remove();
  items.forEach((item, k) => item.classList.toggle('rest-hidden', k >= n && !item.matches('.is-selected, .is-open')));
  if (items.length <= n) { list.classList.remove('rest-limited'); return; }
  list.classList.add('rest-limited');
  list.classList.toggle('rest-all', Boolean(state.restAll?.[key]));
  const tag = /^(UL|OL)$/.test(list.tagName) ? 'li' : 'div';
  if (!state.restAll?.[key]) list.insertAdjacentHTML('beforeend', `<${tag} class="rest-more row-list-more"><button type="button" class="button button-secondary button-small" data-rest-all="${escapeHTML(key)}">Show all ${items.length}</button></${tag}>`);
}
let restQueued = false;
function applyRest() {
  restQueued = false;
  const view = state.activeView;
  const section = document.querySelector(`#main [data-view="${view}"]:not([hidden])`);
  if (!section) return;
  for (const title of REST_FOLD[view] || []) {
    for (const h of section.querySelectorAll('.card > .title-bar h2')) {
      if (h.textContent.trim() !== title) continue;
      foldCardAtRest(h.closest('.card'), restKey(view, title));
    }
  }
  // A section inside a card (the Bot card's blocks) folds the same way under its own band.
  for (const [where, title] of REST_SECTIONS[view] || []) {
    for (const head of section.querySelectorAll(where)) {
      if (head.textContent.trim() !== title) continue;
      foldCardAtRest(head.parentElement, restKey(view, title), head);
    }
  }
  for (const [where, rows, n] of REST_LISTS) {
    for (const list of section.querySelectorAll(where)) {
      const key = restKey(view, where);
      const count = list.querySelectorAll(rows).length;
      if (list.dataset.restCount === String(count) && (count <= n || list.querySelector(':scope > .rest-more') || list.classList.contains('rest-all'))) continue;
      list.dataset.restCount = String(count);
      limitListAtRest(list, rows, n, key);
    }
  }
}
function queueRest() { if (!restQueued) { restQueued = true; requestAnimationFrame(applyRest); } }
document.addEventListener('click', event => {
  const more = event.target.closest('[data-rest-all]');
  if (!more) return;
  const list = more.closest('.rest-limited');
  state.restAll = { ...(state.restAll || {}), [more.dataset.restAll]: true };
  list?.classList.add('rest-all');
  more.closest('.rest-more')?.remove();
});
new MutationObserver(queueRest).observe(document.getElementById('main'), { childList: true, subtree: true });

// A count or a state on a page opens the section it counts: the section opens in place (its own fold
// eases open) and the page scrolls to it. The address carries it (?open=<section>), so a reload or a
// link comes back to the same section; a page reached from another page opens its section there.
function revealFold(key, view = state.activeView, tries = 0) {
  const box = document.querySelector(`#main [data-fold="${CSS.escape(key)}"]`);
  if (!box) { if (tries < 40) setTimeout(() => revealFold(key, view, tries + 1), 100); return; }
  if (state.activeView !== view) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (box.classList.contains('is-folded')) toggleFold(box);
  const behavior = reduce ? 'auto' : 'smooth';
  box.scrollIntoView({ behavior, block: 'start' });
  // The section grows as it opens, so the first scroll can stop short of it: settle once it has opened.
  setTimeout(() => { if (state.activeView === view && Math.abs(box.getBoundingClientRect().top) > 24) box.scrollIntoView({ behavior, block: 'start' }); }, reduce ? 0 : 420);
  box.querySelector(':scope > .title-bar [data-fold-toggle]')?.focus({ preventScroll: true });
  const url = new URL(location.href);
  url.searchParams.set('open', key.slice(view.length + 1));
  history.replaceState(history.state, '', url);
}
function openFromAddress(view) {
  const want = new URLSearchParams(location.search).get('open');
  if (want && REST_FOLD[view]?.includes(want)) revealFold(restKey(view, want), view);
  const tool = new URLSearchParams(location.search).get('tool');
  if (view === 'settings' && tool) toolsView.reveal(tool);
}
document.addEventListener('click', event => {
  const go = event.target.closest('[data-open-section]');
  if (go) revealFold(restKey(state.activeView, go.dataset.openSection));
});

// A row at rest is its mark, its name, one value and at most one pill (a state that is not normal).
// The rest of what it shows is marked .at-open: a row with its own opened view (a dialog, a panel)
// carries those parts into it; any other row opens in place on a click (data-row-open).
document.addEventListener('click', event => {
  const row = event.target.closest('[data-row-open]');
  if (!row || event.target.closest('a, button, input, select, textarea, summary, details')) return;
  const open = !row.classList.contains('is-open');
  row.classList.toggle('is-open', open);
  row.setAttribute('aria-expanded', String(open));
});
document.addEventListener('keydown', event => {
  if (!event.target.matches?.('[data-row-open]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  event.target.click();
});
const rowOpenAttrs = ' data-row-open tabindex="0" aria-expanded="false"';
// The parts of a row that are not at rest, as they go into its opened view.
function restFactsHTML(row) {
  const parts = [...(row?.querySelectorAll('.at-open') || [])].map(el => el.innerHTML.trim()).filter(Boolean);
  return parts.length ? `<div class="detail-facts">${parts.join('')}</div>` : '';
}

function homeSection(id, title, count, body, { link = '', linkLabel = '', tone = '', icon: iconName = 'list' } = {}) {
  const key = `home-${id}`;
  // Waiting on you stays open: approvals are drawn as the owner's Telegram card (another change).
  if (id === 'waiting' && state.folds?.[key] === undefined) state.folds = { ...(state.folds || {}), [key]: true };
  return `<section class="card home-block home-${id}${foldIsOpen(key) ? '' : ' is-folded'}" data-fold="${key}" aria-labelledby="home-${id}-title">
    <header class="title-bar">
      <span class="tb-icon${tone ? ` tone-${tone}` : ''}">${icon(iconName)}</span>
      <h2 id="home-${id}-title">${escapeHTML(title)}</h2>
      <div class="tb-actions">${link ? `<a class="button button-secondary button-small fold-show" href="${VIEW_PATHS[link]}" data-route="${link}">${escapeHTML(linkLabel)}</a>` : ''}${foldChevron(key, title)}</div>
    </header>
    ${foldBody(key, body)}
  </section>`;
}

function homeWaitingBlock() {
  const waiting = pendingRequests();
  const row = request => {
    const message = cleanText(request.original_message);
    const who = request.sender_name || request.sender || 'Someone';
    const ask = request.outcome?.ask?.question ? request.outcome.ask.question.replace(/^Asked you:\s*/, '') : '';
    return `<div class="row approval-row" data-request-id="${escapeHTML(request.id)}">
      <div class="row-lead">${avatar(who)}<div class="row-main"><span class="row-title">${escapeHTML(lead(clean(request.title || request.summary) || message.text || 'No summary', 160))}</span>
        <span class="row-meta">${channelMark(request.surface)}<span class="pill">${escapeHTML(who)}</span>${message.group ? `<span class="pill">${escapeHTML(message.group)}</span>` : ''}${ask ? `<span class="outcome-pill outcome-asked" title="${escapeHTML(clean(ask))}">${icon('approvals')}<span>Needs your yes</span></span>` : ''}</span></div></div>
      <div class="row-actions"><button class="button button-primary button-small" type="button" data-decision="yes">Approve</button><button class="button button-secondary button-small" type="button" data-decision="no">Decline</button></div>
    </div>`;
  };
  const cards = waiting.some(request => request.card);
  // Something that wants his yes is waiting on him, never stuck (the owner, 2026-12-21): a schedule proposed to him
  // sits here with its Approve and Reject, as on Approvals.
  const proposals = waitingProposals();
  const proposalRows = proposals.length ? `<ul class="row-list">${proposals.map(p => `<li class="row stuck-row">
          <div class="row-main">
            <p class="row-title">${escapeHTML(clean(p.title || p.sentence))}</p>
            ${p.since_text ? `<span class="row-meta">${escapeHTML(p.since_text)}</span>` : ''}
          </div>
          <div class="row-actions">${homeActionButtons(p.actions)}</div>
        </li>`).join('')}</ul>` : '';
  return homeSection('waiting', 'Waiting on you', waiting.length + proposals.length,
    waiting.length || proposals.length ? ((waiting.length ? (cards
      ? `<div class="acard-list">${waiting.map((request, index) => request.card ? approvalCards.html(request, index) : `<div class="row-list">${row(request)}</div>`).join('')}</div>`
      : `<div class="row-list">${waiting.map(row).join('')}</div>`) : '') + proposalRows)
      : `<div class="approval-empty"><span class="tb-icon">${icon('done')}</span><span>Nothing is waiting on you.</span></div>`,
    { tone: 'waiting', icon: 'approvals', link: 'approvals', linkLabel: 'Open approvals' });
}

// What the overview lists as wanting his yes that is not already a pending request's card: proposed schedules.
function waitingProposals() {
  const pendingIds = new Set(pendingRequests().map(request => String(request.id)));
  return (state.overview?.stuck || []).filter(row => row.kind === 'approval' && !pendingIds.has(String(row.id)));
}

function homeStuckBlock() {
  // Anything that wants his yes sits in Waiting on you; Stuck lists only what failed or cannot go on.
  const rows = (state.overview?.stuck || []).filter(row => row.kind !== 'approval');
  return homeSection('stuck', 'Stuck', rows.length, `<div>${rows.length
    ? `<ul class="row-list">${rows.map(row => `<li class="row stuck-row">
          <div class="row-main">
            <p class="row-title">${foldedText(clean(row.sentence), 150)}</p>
            ${row.since_text ? `<span class="row-meta">${escapeHTML(row.since_text)}</span>` : ''}
          </div>
          <div class="row-actions">${homeActionButtons(row.actions)}</div>
        </li>`).join('')}</ul>`
    : '<p class="empty-line">Nothing is stuck.</p>'}</div>`, { tone: 'failed', icon: 'stuck' });
}

function homeRunningBlock() {
  const rows = state.overview?.running || [];
  return homeSection('running', 'Running', rows.length, `<div>${rows.length
    ? `<ul class="row-list">${rows.map(row => `<li class="row">
          <span class="state state-running">Running</span>
          <div class="row-main"><p class="row-title">${foldedText(clean(row.sentence), 150)}</p>${row.latest_step ? `<span class="row-meta">${escapeHTML(row.latest_step)}</span>` : ''}</div>
          <span class="row-time">${escapeHTML(row.started_text || '')}</span>
        </li>`).join('')}</ul>`
    : '<p class="empty-line">Nothing is running.</p>'}</div>`, { link: 'runs', linkLabel: 'Runs', tone: 'running', icon: 'running' });
}

function homeDoneTodayBlock() {
  const rows = state.overview?.done_today || [];
  return homeSection('done', 'Done today', rows.length, `<div>${rows.length
    ? `<ul class="row-list">${rows.map(row => `<li class="row">
          <span class="state state-${HOME_OUTCOME_STATE[row.outcome] || 'neutral'}">${escapeHTML(HOME_OUTCOME_WORD[row.outcome] || row.outcome)}</span>
          <div class="row-main"><p class="row-title">${foldedText(clean(row.sentence), 150)}</p></div>
          <span class="row-time">${escapeHTML(shortTimeText(row.time_text))}</span>
        </li>`).join('')}</ul>`
    : '<p class="empty-line">Nothing finished today yet.</p>'}</div>`, { link: 'runs', linkLabel: 'Runs', tone: 'done', icon: 'done' });
}

function homeComingUpBlock() {
  const rows = state.overview?.coming_up || [];
  return homeSection('coming', 'Coming up', rows.length, `<div>${rows.length
    ? `<ul class="row-list">${rows.map(s => `<li class="row">
          <div class="row-main"><p class="row-title">${escapeHTML(s.title)}</p><span class="row-meta">${escapeHTML(sentenceCase(s.cadence_text))}</span></div>
          <span class="row-time">${escapeHTML(shortTimeText(s.next_run_text))}</span>
        </li>`).join('')}</ul>`
    : '<p class="empty-line">Nothing scheduled.</p>'}</div>`, { link: 'timers', linkLabel: 'Upcoming', icon: 'coming' });
}

// "Mon Nov 16, 9:57 PM EST" reads as just the time when it is today.
function shortTimeText(text) {
  const value = String(text || '');
  const now = new Date();
  const part = options => new Intl.DateTimeFormat('en-US', options).format(now);
  const today = `${part({ weekday: 'short' })} ${part({ month: 'short' })} ${part({ day: 'numeric' })}`;
  return value.startsWith(`${today}, `) ? value.slice(today.length + 2) : value;
}

async function homeAction(action) {
  const target = action?.target || {};
  try {
    let result = null;
    if (target.endpoint === 'requests/decide') {
      await post('/requests/decide', { id: target.id, decision: target.decision });
    } else if (target.endpoint === 'requests/retry') {
      result = await post('/requests/retry', { id: target.id });
    } else if (target.endpoint === 'requests/dismiss') {
      result = await post('/requests/dismiss', { id: target.id });
    } else if (target.endpoint === 'schedules/approve') {
      await post('/schedules/approve', { id: target.id, approve: target.approve });
    } else if (target.endpoint === 'schedules/action') {
      await post('/schedules/action', { id: target.id, action: target.action });
    } else if (target.endpoint === 'schedules/edit') {
      await post('/schedules/edit', { id: target.id, scopes: target.scopes });
    } else if (target.endpoint === 'schedules/repair') {
      openRepairDialog(target.id);
      return;
    } else if (target.endpoint === 'schedules') {
      navigate(VIEW_PATHS.timers);
      return;
    } else {
      // An action target this build does not recognize must never fail
      // silently -- say so inline rather than doing nothing.
      showNotice(`I don't know how to do "${action?.label || 'that'}" yet.`, 'error');
      return;
    }
    showNotice((result && result.message) || 'Done.');
    await refreshHome({ throwOnError: false });
  } catch (error) {
    showNotice(`Could not do that: ${error.message}`, 'error');
  }
}

function renderHome() {
  const host = $('#home-content');
  host.setAttribute('aria-busy', 'false');
  if (!state.overview) { host.innerHTML = '<div class="empty-state">Data is not available yet.</div>'; return; }
  host.innerHTML = `<section class="card loop-card" aria-labelledby="loop-title">
      <header class="title-bar"><span class="tb-icon tone-flow">${icon('overview')}</span><h2 id="loop-title">Architecture</h2></header>
      <div id="loop-slot" class="loop-wrap">${loopHTML()}</div>
    </section>
    ${homeWaitingBlock()}
    <div class="overview-columns">${homeStuckBlock()}<div class="overview-side">${homeRunningBlock()}${homeComingUpBlock()}</div></div>
    ${homeDoneTodayBlock()}`;
  architecture.bind($('#loop-slot'));
  updateWaitingCount();
  updateNavCounts();
}

function renderRequests() {
  if (state.activeView === 'overview' && state.overview) renderHome();
  else if (state.activeView === 'approvals') renderApprovals();
  else updateWaitingCount();
}

// Plain names for the systems a request would use, from the scope registry.
async function loadScopeLabels() {
  if (state.scopeLabels || state.scopeLabelsLoading) return;
  state.scopeLabelsLoading = true;
  try {
    const [scopes, summary] = await Promise.all([api('/scopes'), state.rolesSummary ? state.rolesSummary : api('/roles/summary')]);
    const systems = Object.fromEntries((summary.systems || []).map(sys => [sys.system, sys.system_label]));
    state.scopeLabels = Object.fromEntries(scopes.map(scope => [scope.name, systems[scope.group] || sentenceCase(String(scope.group || scope.name).replace(/_/g, ' '))]));
    if (pendingRequests().some(request => (request.scopes || []).length)) renderRequests();
  } catch { state.scopeLabels = {}; }
  finally { state.scopeLabelsLoading = false; }
}
function scopeLabelChips(scopes = []) {
  const labels = [...new Set(scopes.map(scope => state.scopeLabels?.[scope] || sentenceCase(String(scope).replace(/[_:]/g, ' '))))];
  return labels.map(label => `<span class="tag">${escapeHTML(label)}</span>`).join('');
}

function requestCard(request, index) {
  if (request.card) return approvalCards.html(request, index, { selected: index === state.selectedWaiting });
  const message = cleanText(request.original_message);
  const summary = clean(request.summary) || message.text || 'No summary';
  const where = [surfaceWord(request.surface), message.group].filter(Boolean).join(' in ');
  return `<article class="request-card${index === state.selectedWaiting ? ' is-selected' : ''}" data-request-id="${escapeHTML(request.id)}" data-waiting-index="${index}" data-request-detail="${escapeHTML(request.id)}" role="button" tabindex="0" aria-label="Waiting request from ${escapeHTML(request.sender_name || request.sender)}">
    <div class="request-main">
      <div class="request-who">
        ${avatar(request.sender_name || request.sender || '?', 'lg')}
        <div class="request-who-text">
          <div class="sender">${escapeHTML(request.sender_name || request.sender || 'Unknown sender')}</div>
          <div class="surface">${channelMark(request.surface)}<span>${escapeHTML(where || 'Unknown surface')}</span></div>
          <div class="request-id"><span class="pill">${escapeHTML(relativeAge(request.created_at))}</span></div>
        </div>
      </div>
      <div class="request-body">
        <p class="request-summary">${foldedText(summary, 180)}</p>
        ${request.outcome?.ask?.question ? `<details class="request-ask"><summary><span class="pill tone-waiting">${request.outcome.ask.kind === 'permission' ? 'Needs your yes' : 'Needs your answer'}</span></summary><p>${escapeHTML(clean(request.outcome.ask.question.replace(/^Asked you:\s*/, '')))}</p></details>` : ''}
        ${request.scopes?.length ? `<div class="tag-line">${scopeLabelChips(request.scopes)}</div>` : ''}
        ${message.text && message.text !== summary ? `<details class="original-message"><summary>What they wrote</summary><blockquote>${escapeHTML(message.text)}</blockquote></details>` : ''}
      </div>
      <div class="request-actions">
        <button class="button button-primary" type="button" data-decision="yes">Approve</button>
        <button class="button button-secondary" type="button" data-decision="no">Decline</button>
        <button class="button button-quiet" type="button" data-show-edit aria-expanded="false">Edit</button>
      </div>
    </div>
    <div class="decision-note" hidden>
      <textarea aria-label="Edited instruction" placeholder="What it should do instead"></textarea>
      <button class="button button-primary" type="button" data-decision="edit">Run edit</button>
    </div>
  </article>`;
}


async function decide(requestId, decision, note, element = null, extra = {}) {
  const card = element || $(`#main [data-view]:not([hidden]) [data-request-id="${CSS.escape(requestId)}"]`) || $(`[data-request-id="${CSS.escape(requestId)}"]`);
  if (!card) return;
  // A question's own words go as its answer (the card's Answer box), as a reply to it does on Telegram.
  if (decision === 'edit' && card.querySelector('[data-edit-answers]')) decision = 'answer';
  if ((decision === 'edit' || (decision === 'answer' && extra.answer === undefined)) && !note?.trim()) {
    showNotice('An edited instruction is required.', 'error');
    card.querySelector('textarea')?.focus();
    return;
  }
  $$('button', card).forEach(button => { button.disabled = true; });
  try {
    const payload = { id: /^\d+$/.test(String(requestId)) ? Number(requestId) : requestId, decision, ...extra };
    if (note?.trim()) payload.note = note.trim();
    const result = await post('/requests/decide', payload);
    if (result && result.ok === false) throw Object.assign(new Error(result.error || 'Not done.'), { payload: result });
    const actualState = result?.state || (decision === 'no' ? 'rejected' : 'approved');
    showNotice(result?.line ? result.line : `${stateWord(actualState)}.`);
    // A settled card folds away (approvalcard.js) before the list is drawn again.
    if (card.matches('.acard')) await approvalCards.foldAway(card);
  } catch (error) {
    const actual = error.payload?.state || error.payload?.current_state || error.payload?.request?.state;
    const detail = actual ? `${error.message} Current state: ${actual}.` : error.message;
    showNotice(`Decision not applied: ${detail}`, 'error', 8000);
  } finally {
    state.invalidated.runs = true;
    if (state.activeView === 'approvals') await refreshApprovals(); else await refreshHome();
  }
}

async function refreshRoles({ throwOnError = false } = {}) {
  try {
    const [summary, directory, knowledge, always] = await Promise.all([api('/roles/summary'), api('/people/directory'), api('/knowledge').catch(() => null), api('/always-rules').catch(() => null)]);
    state.rolesSummary = summary;
    state.knowledge = knowledge;
    state.alwaysRules = always ? (always.rules || []) : null;
    state.people = directory.people || []; state.unassigned = directory.unlinked || []; state.contactKinds = directory.contact_kinds || [];
    renderRolesPage();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Roles not refreshed: ${error.message}`, 'error');
  }
}

function heldRoles(value) { return String(value || '').split(',').map(n => n.trim()).filter(Boolean); }
function addableRoleOptions(p) {
  const held = new Set((p?.role_badges || []).map(rb => rb.name));
  return (state.rolesSummary?.roles || []).filter(r => !r.locked && !held.has(r.name))
    .map(r => `<option value="${escapeHTML(r.name)}">${escapeHTML(roleLabel(r.name))}</option>`).join('');
}
function personRoleChips(p) {
  const chips = (p.role_badges || []).map(rb => `<span class="tag person-role-chip${rb.locked ? ' person-role-chip-locked' : ''}">${escapeHTML(roleLabel(rb.name))}${chatMark(rb.chats)}${rb.locked || rb.hand === false ? '' : `<button type="button" class="person-role-chip-remove" data-remove-person-role="${escapeHTML(rb.name)}" aria-label="Remove ${escapeHTML(roleLabel(rb.name))} from ${escapeHTML(personName(p))}">&times;</button>`}</span>`).join('');
  const addControl = p.commander ? '' : `<span class="person-role-add"><select data-add-person-role aria-label="Add a role"><option value="">Add a role</option>${addableRoleOptions(p)}</select></span>`;
  return `<div class="person-role-chips">${chips || '<span class="muted">No roles.</span>'}${addControl}</div>`;
}
const personName = p => p?.display || '(unnamed)';
// A role held through a bound group chat (the chat's name on hover); no text.
const chatMark = chats => (chats || []).length ? `<span class="role-chat-mark" role="img" aria-label="${escapeHTML(chats.join(', '))}" title="${escapeHTML(chats.join(', '))}">${icon('groups')}</span>` : '';
// A small generic contact card beside a name that came from Apple Contacts; no text.
const contactMark = p => p?.display_source === 'apple' ? '<svg class="contact-mark" role="img" aria-label="Contact" viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="3" width="13" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="6" cy="7" r="1.6" fill="currentColor"/><path d="M3.6 11c.4-1.4 1.4-2 2.4-2s2 .6 2.4 2M10 6.6h2.6M10 9h2.6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>' : '';
const contactsOf = p => (p?.contacts || []).filter(c => c.kind !== 'name');
const contactKind = kind => (state.contactKinds || []).find(k => k.kind === kind) || {kind, label: kind, hint: ''};
function kindOptions(kind) { return (state.contactKinds || []).filter(k => k.kind !== 'name' && (k.addable || k.kind === kind)).map(k => `<option value="${escapeHTML(k.kind)}" ${k.kind === kind ? 'selected' : ''}>${escapeHTML(k.label)}</option>`).join(''); }
function personOptions(exclude) { return state.people.filter(p => p.id !== exclude).map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(personName(p))}</option>`).join(''); }
function filteredPeople() {
  const term = state.search.trim().toLowerCase();
  return state.people.filter(p => [p.display, p.role, p.contact_name, ...(p.alt_names || []), ...(p.effective_scopes || []), ...(p.contacts || []).flatMap(c => [c.value, c.raw_value])].some(v => String(v || '').toLowerCase().includes(term)));
}
function renderPeople() {
  state.people.sort((a,b) => personName(a).localeCompare(personName(b)));
  if (state.selectedPerson && !state.people.some(p => p.id === state.selectedPerson) && !state.personDirty) state.selectedPerson = null;
  const people = filteredPeople();
  $('#people-count').textContent = state.search ? `${people.length} of ${state.people.length}` : `${state.people.length}`;
  const peopleBadge = $('#people-badge'); if (peopleBadge) peopleBadge.textContent = state.people.length;
  $('#people-list').innerHTML = people.length ? people.map(p => `<button type="button" class="person-row${p.id === state.selectedPerson ? ' is-selected' : ''}" role="option" aria-selected="${p.id === state.selectedPerson}" data-person-key="${escapeHTML(p.id)}">${avatar(personName(p))}<span class="person-name">${escapeHTML(personName(p))}${contactMark(p)}</span><span class="person-role">${escapeHTML(heldRoles(p.role).map(roleLabel).join(', ') || 'No role')}</span><span class="person-impact">${contactsOf(p).length} contact${contactsOf(p).length === 1 ? '' : 's'}</span></button>`).join('') : `<div class="empty-state">${state.people.length ? 'No people match this search.' : 'No people yet'}</div>`;
  const selected = state.people.find(p => p.id === state.selectedPerson);
  const unassigned = state.unassigned.filter(c => c.kind !== 'name');
  $('#unassigned-count').textContent = unassigned.length;
  $('#switch-unassigned-count').textContent = unassigned.length;
  $('#unassigned-list').innerHTML = unassigned.filter(c => !state.search || `${c.value} ${c.raw_value || ''} ${contactKind(c.kind).label}`.toLowerCase().includes(state.search.toLowerCase())).map(c => `<div class="unassigned-row" data-contact-id="${escapeHTML(c.id)}"><strong>${escapeHTML(c.raw_value || c.value)}</strong><span class="row-meta">${escapeHTML(contactKind(c.kind).label)}, seen ${escapeHTML(formatTime(c.last_seen))}</span><div class="unassigned-actions"><button type="button" class="button button-secondary button-small" data-assign ${selected ? '' : 'disabled'}>Assign to ${escapeHTML(selected ? personName(selected) : 'selected person')}</button><button type="button" class="button button-quiet button-small" data-new-contact-person>New person</button><button type="button" class="button button-quiet button-small is-danger" data-delete-unassigned>Delete</button></div></div>`).join('') || '<p class="empty-line">No unassigned contacts.</p>';
  renderReview();
  $(`[data-person-key="${CSS.escape(state.selectedPerson || '')}"]`)?.scrollIntoView({block:'nearest'});
}
// The review list: records whose names match, and keys a source tied to someone that could not be put
// there on an exact key. Names, keys and marks at rest; where it came from opens on a click.
const linkMark = conflict => `<span class="review-tie${conflict ? ' is-conflict' : ''}" role="img" aria-label="${conflict ? 'Key on another person' : 'Same name'}"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M6.5 9.5l3-3M5 11a2.1 2.1 0 0 1 0-3l1.5-1.5M11 5a2.1 2.1 0 0 1 0 3L9.5 9.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></span>`;
const reviewKey = k => { const [kind, ...rest] = String(k).split(':'); const value = rest.join(':'); return `<span class="pill" title="${escapeHTML(contactKind(kind).label)}">${channelMark(kind.startsWith('telegram') ? 'telegram' : kind)}${escapeHTML(value)}</span>`; };
function renderReview() {
  const items = state.review || [];
  const dot = $('#switch-review-dot'); if (dot) dot.hidden = !items.length;
  const list = $('#review-list'); if (!list) return;
  list.innerHTML = items.map(it => {
    const who = it.people.map(p => `<span class="review-who">${avatar(p.display || '?')}${escapeHTML(p.display || '(unnamed)')}</span>`);
    const offered = it.people.length === 1 ? (it.names || []).find(n => n && n !== it.people[0].display) : '';
    const left = offered ? `<span class="review-who">${avatar(offered)}${escapeHTML(offered)}</span>` : '';
    const pair = [left || who[0], ...(left ? who : who.slice(1))].join(linkMark(it.kind === 'conflict'));
    const why = [it.source, it.detail, formatTime(it.created_at)].filter(Boolean).map(t => `<span class="pill">${escapeHTML(t)}</span>`).join('');
    return `<div class="review-row" data-review-id="${escapeHTML(it.id)}" tabindex="0"><div class="review-pair">${pair}</div><div class="review-actions"><button type="button" class="button button-secondary button-small" data-review-link>Link</button><button type="button" class="button button-quiet button-small" data-review-dismiss aria-label="Dismiss">&times;</button></div>${it.keys.length ? `<div class="review-keys">${it.keys.map(reviewKey).join('')}</div>` : ''}<div class="review-why" hidden>${why}</div></div>`;
  }).join('') || `<div class="empty-state empty-mark">${icon('user')}<span class="visually-hidden">Nothing to review</span></div>`;
}
// Where Blatbot met this person and when, from auto-indexing; nothing for a record made by hand.
function personMet(p) {
  const places = p.met_in || [];
  if (!p.first_seen && !places.length) return '';
  const where = places.length ? `Met in ${places.map(escapeHTML).join(', ')}` : 'Met';
  return `<p class="person-met"><span class="pill">${where}</span>${p.first_seen ? `<span class="pill">First seen ${escapeHTML(formatTime(p.first_seen))}</span>` : ''}</p>`;
}
function renderPersonEditor() {
  const p = state.people.find(p => p.id === state.selectedPerson);
  state.editorPerson = p ? structuredClone(p) : null;
  state.personDirty = false;
  if (!p) { $('#person-editor').innerHTML = `<div class="empty-state empty-mark">${icon('user')}<span class="visually-hidden">Select a person</span></div>`; return; }
  const contacts = contactsOf(p);
  $('#person-editor').innerHTML = `<div class="editor-head title-bar"><button type="button" class="button button-quiet button-small" data-person-back>All people</button>${avatar(personName(p), 'lg')}<h2>${escapeHTML(personName(p))}${contactMark(p)}</h2><span class="chan-row">${[...new Set(contacts.map(c => c.kind))].map(kind => channelMark(kind)).join('')}</span></div><p id="person-external-change" hidden>Changed elsewhere. <button type="button" class="button button-secondary button-small" data-reload-person>Reload</button></p>
    <form id="person-form"><label class="field">Name<input name="display" value="${escapeHTML(p.display || '')}"></label><label class="field">Note<textarea name="note" rows="3">${escapeHTML(p.note || '')}</textarea></label><div class="person-save-actions"><button class="button button-primary" type="submit" disabled>Save</button><button class="button button-quiet" type="button" data-discard-person disabled>Discard</button><span id="person-dirty-label" class="row-meta" hidden>Unsaved changes</span></div></form>
    ${personMet(p)}${subBar('Contacts', 'user', contacts.length)}<div id="person-contacts">${contacts.length ? contacts.map(c => `<div class="person-contact" data-contact-id="${escapeHTML(c.id)}"><select aria-label="Contact type" data-contact-kind>${kindOptions(c.kind)}</select><input aria-label="Contact value" data-contact-value value="${escapeHTML(c.raw_value || c.value)}" placeholder="${escapeHTML(contactKind(c.kind).hint)}"><button class="button button-quiet button-small" type="button" data-remove-contact>Remove</button><div class="contact-status" role="status"></div></div>`).join('') : '<p class="empty-line">No contacts.</p>'}</div>
    <form id="contact-add-form" class="person-contact"><select aria-label="New contact type" name="kind">${kindOptions()}</select><input name="value" aria-label="New contact value" required placeholder="${escapeHTML((state.contactKinds || []).find(k => k.addable)?.hint || '')}"><button class="button button-secondary button-small" type="submit">Add</button><div class="contact-status" role="status"></div></form>
    <div class="person-access">${subBar('Roles', 'roles', heldRoles(p.role).length)}${personRoleChips(p)}<p class="person-can-text">${escapeHTML(p.can_text || '')}</p><p class="person-can-text-link"><a class="button button-secondary button-small" href="/console/permissions" data-route="permissions">Edit roles</a></p></div>
    ${p.commander ? '<p class="person-commander-note"><span class="pill tone-accent" title="This person cannot be deleted or merged into another person here.">${icon(\'approvals\')}Locked</span></p>' : `<details class="person-advanced"><summary>Move or merge</summary><form id="contact-move-form"><label class="field">Contact<select name="contact_id" required><option value="">Choose contact</option>${contacts.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(contactKind(c.kind).label + ' ' + (c.raw_value || c.value))}</option>`).join('')}</select></label><label class="field">To person (or Unassigned)<select name="person_id"><option value="">Unassigned</option>${personOptions(p.id)}</select></label><button class="button button-secondary button-small" type="submit">Move</button></form><form id="person-merge-form"><label class="field">This is the same person as<select name="keep_id" required><option value="">Choose person</option>${personOptions(p.id)}</select></label><p class="row-meta">Their contacts move to that person. Roles and note are not combined.</p><button class="button button-secondary button-small" type="submit">Merge into them</button></form></details><div class="danger-zone"><button class="button button-secondary is-danger" type="button" data-delete-person>Delete person</button></div>`}`;
}
function markPersonDirty() {
  const form = $('#person-form'); if (!form || !state.editorPerson) return;
  const data = new FormData(form), p = state.editorPerson;
  state.personDirty = data.get('display') !== (p.display || '') || data.get('note') !== (p.note || '');
  $('button[type="submit"]',form).disabled = !state.personDirty;
  $('[data-discard-person]',form).disabled = !state.personDirty;
  $('#person-dirty-label').hidden = !state.personDirty;
}
async function refreshPeople({throwOnError = false, external = false, localContacts = false} = {}) {
  try {
    const [directory,summary,review] = await Promise.all([api('/people/directory'),api('/roles/summary'),api('/people/review').catch(() => null)]);
    state.people = directory.people || []; state.unassigned = directory.unlinked || []; state.contactKinds = directory.contact_kinds || []; state.rolesSummary = summary;
    state.review = review ? (review.items || []) : [];
    state.loaded.people = true; state.invalidated.people = false; renderPeople();
    if (state.personDirty) {
      if (localContacts) {
        const oldForm = $('#person-form'), draft = new FormData(oldForm), changed = !$('#person-external-change').hidden;
        renderPersonEditor();
        $('#person-form input[name="display"]').value = draft.get('display');
        $('#person-form textarea[name="note"]').value = draft.get('note');
        $$('#person-form input[name="role"]').forEach(b => {if (!b.disabled) b.checked = draft.getAll('role').includes(b.value);});
        markPersonDirty(); $('#person-external-change').hidden = !changed;
      } else if (external) $('#person-external-change').hidden = false;
    }
    else renderPersonEditor();
  } catch(error) { if(throwOnError) throw error; showNotice(`People not refreshed: ${error.message}`, 'error'); }
}
// Register expected events before the POST: the stream can beat the response.
async function peoplePost(path, body, matches) {
  const token = {matches, expires: Date.now()+10000}; state.ownEvents.push(token);
  try { const result = await post(path,body); if(result?.conflict) throw new ApiError('Contact conflict',409,result); state.invalidated.overview = true; state.invalidated.permissions = true; return result; }
  catch(error) { state.ownEvents = state.ownEvents.filter(t => t !== token); throw error; }
}
function handlePeopleEvent(event) {
  let payload; try { payload = JSON.parse(event.data); } catch { payload = {}; }
  state.ownEvents = state.ownEvents.filter(t => t.expires > Date.now());
  const index = state.ownEvents.findIndex(t => t.matches(payload));
  if(index >= 0) { state.ownEvents.splice(index,1); invalidateView('permissions',refreshRoles); invalidateHome(); return; }
  state.invalidated.people = true;
  if(state.activeView === 'people') refreshPeople({external:true});
  invalidateView('permissions',refreshRoles); invalidateHome();
}
async function savePerson(form) {
  if(!state.personDirty || form.dataset.saving) return;
  const id = state.selectedPerson, data = new FormData(form);
  const body = {id,display:data.get('display'),note:data.get('note')};  // roles carry permissions: the gateway refuses scopes on a person, and leaves a legacy direct grant untouched when none are sent
  form.dataset.saving = '1'; setFormBusy($('#person-editor'),true);
  try {
    const result = await peoplePost('/people/update',body,e => e.id === id && e.action === 'updated');
    const person = result.person || result;
    state.people = state.people.map(p => p.id === person.id ? person : p);
    renderPeople();
    if(state.selectedPerson === id) { state.personDirty = false; renderPersonEditor(); }
    state.invalidated.permissions = true; showNotice('Saved.');
  } catch(error) { if(state.selectedPerson === id) { setFormBusy($('#person-editor'),false); markPersonDirty(); } showNotice(`Person not saved: ${error.message}`,'error'); }
  finally { delete form.dataset.saving; }
}
async function createPerson(display = '') {
  const p = await peoplePost('/people/create',{display},e => e.kind === 'person' && e.action === 'created');
  state.personDirty = false; state.selectedPerson = (p.person || p).id; await refreshPeople(); $('#person-form input')?.focus(); return state.selectedPerson;
}
async function immediatePeople(path,body,match) {
  const result = await peoplePost(path,body,match); await refreshPeople({localContacts:true}); state.invalidated.permissions = true; return result;
}
function showContactClash(host,error) {
  const payload = error.payload || {};
  if(error.status !== 409 || !payload.conflict) { showNotice(error.message,'error'); return; }
  const contact = payload.contact || state.people.flatMap(p => p.contacts || []).find(c => c.value === $('[data-contact-value],input[name="value"]',host)?.value);
  const status = $('.contact-status',host);
  const owner = !payload.existing_person_id ? 'Unassigned' : payload.existing_person_display && payload.existing_person_display !== payload.existing_person_id ? payload.existing_person_display : personName(state.people.find(p => p.id === payload.existing_person_id));
  status.innerHTML = `Already belongs to ${escapeHTML(owner)} <button type="button" class="button button-secondary button-small" data-clash-move="${escapeHTML(contact?.id || '')}">Move it here</button>`;
}
async function updateContact(row) {
  const personId = state.selectedPerson;
  const id = row.dataset.contactId, c = contactsOf(state.editorPerson).find(c => c.id === id); if(!c || row.dataset.saving) return;
  const kind = $('[data-contact-kind]',row).value, value = $('[data-contact-value]',row).value;
  if(kind === c.kind && value === (c.raw_value || c.value)) return;
  const attempt = JSON.stringify([kind,value]);
  if(row.dataset.lastAttempt === attempt) return;
  row.dataset.lastAttempt = attempt; row.dataset.saving = '1';
  try {
    const result = await peoplePost('/people/contact/update',{contact_id:id,...(kind !== c.kind ? {kind} : {}),value},e => e.contact_id === id && e.action === 'updated');
    const updated = result.contact;
    if(state.editorPerson?.id === personId) state.editorPerson.contacts = state.editorPerson.contacts.map(c => c.id === id ? updated : c);
    const p = state.people.find(p => p.id === personId);
    if(p) p.contacts = p.contacts.map(c => c.id === id ? updated : c);
    $('[data-contact-value]',row).value = updated.raw_value || updated.value;
    $('.contact-status',row).textContent = 'Saved'; setTimeout(() => { if(row.isConnected) $('.contact-status',row).textContent = ''; },2000); renderPeople();
  } catch(error) { showContactClash(row,error); }
  finally { delete row.dataset.saving; }
}
async function syncPeopleFromInkbox() {
  try { await post('/people/sync',{}); await refreshPeople({external:true}); invalidateHome(); showNotice('Refreshed from Inkbox.'); } catch(error) { showNotice(error.message,'error'); }
}

async function setPersonRole(personId, roleName, add) {
  const p = state.people.find(pp => pp.id === personId);
  if (!p) return;
  const current = heldRoles(p.role);
  const next = add ? [...new Set([...current, roleName])] : current.filter(n => n !== roleName);
  try {
    const result = await peoplePost('/people/update', { id: personId, role: next.join(', ') }, e => e.id === personId && e.action === 'updated');
    const person = result.person || result;
    state.people = state.people.map(pp => pp.id === person.id ? person : pp);
    if (state.selectedPerson === personId) { state.editorPerson = structuredClone(person); state.personDirty = false; renderPersonEditor(); }
    renderPeople();
    return person;
  } catch (error) { showNotice(`Could not change roles: ${error.message}`, 'error'); throw error; }
}


// -- Scopes page: every scope, grouped by system, read-only -------------------

async function refreshScopesBreakdown({ throwOnError = false } = {}) {
  try {
    state.scopesBreakdown = await api('/scopes/breakdown');
    state.loaded.scopes = true;
    state.invalidated.scopes = false;
    renderScopesBreakdown();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Scopes not refreshed: ${error.message}`, 'error');
  }
}

function treeNode(labelHTML, children = [], { collapsed = false, cls = '', title = '' } = {}) {
  const kids = children.filter(Boolean);
  return `<div class="h-node ${cls}${kids.length ? ' has-children' : ''}${collapsed && kids.length ? ' is-collapsed' : ''}">
    <${kids.length ? 'button type="button" data-tree-toggle' : 'div'} class="h-label"${title ? ` title="${escapeHTML(title)}"` : ''}>${labelHTML}</${kids.length ? 'button' : 'div'}>
    ${kids.length ? `<div class="h-children">${kids.join('')}</div>` : ''}
  </div>`;
}

function scopeTreeNode(scope) {
  if (!scope) return '';
  const tools = scope.tools || [];
  const roles = scope.roles || [];
  const label = `<span class="scope-name">${escapeHTML(scope.name)}</span>
    <span class="scope-detail-kind is-${escapeHTML(scope.kind)}">${escapeHTML(scope.read ? 'read' : scope.kind)}</span>
    <span class="h-count">${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}</span>
    ${roles.length ? `<span class="h-roles">${escapeHTML(roles.join(', '))}</span>` : ''}`;
  return treeNode(label, tools.map(tool => treeNode(escapeHTML(String(tool).split('__').slice(2).join('__') || tool), [], { cls: 'h-tool' })),
    { collapsed: true, cls: 'h-scope', title: scope.description || scope.purpose || '' });
}

function renderScopesBreakdown() {
  const host = $('#scopes-breakdown');
  host.setAttribute('aria-busy', 'false');
  if (!host.dataset.treeBound) {
    host.dataset.treeBound = '1';
    host.addEventListener('click', event => {
      const toggle = event.target.closest('[data-tree-toggle]');
      if (toggle) toggle.parentElement.classList.toggle('is-collapsed');
    });
  }
  const groups = state.scopesBreakdown || [];
  if (!groups.length) { host.innerHTML = '<div class="empty-state">No scopes in the registry.</div>'; return; }
  const systems = groups.map(group => {
    const byName = Object.fromEntries((group.scopes || []).map(scope => [scope.name, scope]));
    const always = (group.always || []).filter(name => byName[name]);
    const leaves = group.leaves || [];
    const placed = new Set([...always, ...leaves.flatMap(leaf => leaf.grants || [])]);
    const rest = (group.scopes || []).filter(scope => !placed.has(scope.name));
    const branches = [
      always.length ? treeNode('<span class="h-always">always</span>', always.map(name => scopeTreeNode(byName[name])), { cls: 'h-branch', title: 'Granted whenever this system is picked' }) : '',
      ...leaves.map(leaf => treeNode(escapeHTML(leaf.question || leaf.name), (leaf.grants || []).map(name => scopeTreeNode(byName[name])), { cls: 'h-branch' })),
      rest.length ? treeNode('not on a branch', rest.map(scopeTreeNode), { cls: 'h-branch' }) : '',
    ];
    return treeNode(escapeHTML(group.system), branches, { collapsed: true, cls: 'h-system', title: group.description || '' });
  });
  host.innerHTML = `<div class="h-tree">${treeNode(BOT_TITLE, systems, { cls: 'h-rootnode' })}</div>`;
  const scopesBadge = $('#scopes-badge'); if (scopesBadge) scopesBadge.textContent = groups.reduce((n, g) => n + (g.scopes || []).length, 0);
}

function systemBySummary(name) {
  return (state.rolesSummary?.systems || []).find(s => s.system === name);
}

function roleSystemControl(sv) {
  const sysDef = systemBySummary(sv.system);
  const levels = sysDef?.levels || [];
  const levelOptions = levels.map(l => `<option value="${escapeHTML(l.value)}" ${l.value === sv.level ? 'selected' : ''}>${escapeHTML(l.label)}</option>`).join('');
  const customOption = sv.level === 'custom' ? `<option value="custom" selected hidden>${escapeHTML(sv.level_label)}</option>` : '';
  const sendControl = sv.send_label ? `<label class="role-system-send"><input type="checkbox" data-role-send data-system="${escapeHTML(sv.system)}" ${sv.send ? 'checked' : ''}> ${escapeHTML(sv.send_label)}</label>` : '';
  // The custom-level phrases, when present, read as the plain-words explanation of
  // what this grant currently does -- they must appear BEFORE the three-way control
  // that would replace them, not after it.
  const customPhrases = sv.level === 'custom' && (sv.phrases || []).length
    ? `<ul class="role-custom-phrases">${sv.phrases.map(p => `<li>${escapeHTML(p)}</li>`).join('')}</ul>` : '';
  return `<div class="role-system-row">
    <div class="role-system-head">
      <span class="role-system-label">${escapeHTML(sv.system_label)}</span>
    </div>
    ${customPhrases}
    <div class="role-system-controls">
      <select class="role-system-level-select" data-role-level data-system="${escapeHTML(sv.system)}" aria-label="${escapeHTML(sv.system_label)} level">${levelOptions}${customOption}</select>
      ${sendControl}
    </div>
    ${sv.send ? '<p class="role-system-send-warning">Blatbot can send as itself here without the owner seeing it first.</p>' : ''}
  </div>`;
}

function roleNotesRow(role) {
  const folders = state.rolesSummary?.note_folders || [];
  const notes = role.notes || { level: 'none', folders: [] };
  const folderList = notes.level === 'some' ? `<ul class="role-notes-folders">${folders.map(f => {
    const on = (notes.folders || []).find(x => x.scope === f.scope)?.on;
    return `<li><label><input type="checkbox" data-role-note-folder data-scope="${escapeHTML(f.scope)}" ${on ? 'checked' : ''}> ${escapeHTML(sentenceCase(f.label))}</label></li>`;
  }).join('')}</ul>` : '';
  return `<div class="role-notes-row">
    <div class="role-notes-head">
      <span class="role-system-label">Notes</span>
    </div>
    <div class="role-system-controls">
      <select class="role-system-level-select" data-role-notes-level aria-label="Notes level">
        <option value="none" ${notes.level === 'none' ? 'selected' : ''}>None</option>
        <option value="all" ${notes.level === 'all' ? 'selected' : ''}>All notes</option>
        <option value="some" ${notes.level === 'some' ? 'selected' : ''}>Some folders</option>
      </select>
    </div>
    ${folderList}
  </div>`;
}

const MEMORY_LEVEL_WORDS = { own: 'Own conversations', groups: 'Plus every group chat', all: 'Every conversation' };

function roleMemoryRow(role) {
  const levels = state.rolesSummary?.memory_levels || Object.entries(MEMORY_LEVEL_WORDS).map(([value, label]) => ({ value, label }));
  const level = role.memory?.level || 'own';
  return `<div class="role-notes-row">
    <div class="role-notes-head">
      <span class="role-system-label">Memory</span>
    </div>
    <div class="role-system-controls">
      <select class="role-system-level-select" data-role-memory-level aria-label="Memory reach">
        ${levels.map(l => `<option value="${escapeHTML(l.value)}" ${l.value === level ? 'selected' : ''}>${escapeHTML(l.label)}</option>`).join('')}
      </select>
    </div>
    ${(role.memory?.chats || []).length ? `<p class="role-knowledge-extra">Also: ${escapeHTML(role.memory.chats.join(', '))}</p>` : ''}
  </div>`;
}

function notesPill(notes) {
  const level = notes?.level || 'none';
  if (level === 'all') return `<span class="pill tone-accent">${icon('notes')}All notes</span>`;
  if (level === 'some') {
    const names = (notes.folders || []).filter(f => f.on !== false).map(f => typeof f === 'string' ? f : f.label).map(folderName);
    return names.map(n => `<span class="pill tone-waiting">${icon('notes')}${escapeHTML(n)}</span>`).join('');
  }
  return '';
}

function memoryPill(memory) {
  const level = memory?.level || 'own';
  const tone = level === 'all' ? ' tone-accent' : level === 'groups' ? ' tone-waiting' : '';
  return `<span class="pill${tone}">${icon('graph')}${escapeHTML(MEMORY_LEVEL_WORDS[level] || 'Own conversations')}</span>`;
}

function folderName(label) {
  return String(label || '').replace(/^read (all of )?your notes (in|on) /i, '');
}

function roleKnowledgeLine(role) {
  const folders = role.notes?.level === 'some' ? { ...role.notes, folders: (role.notes.folders || []).filter(f => f.on) } : role.notes;
  return `<div class="tag-line role-knowledge-line">${notesPill(folders)}${memoryPill(role.memory)}</div>`;
}

function roleMembersBlock(role) {
  const held = new Set((role.members || []).map(m => m.person_id));
  const addable = (state.people || []).filter(p => !held.has(p.id));
  return `<div class="role-members">
    <ul class="role-member-list">${(role.members || []).length ? role.members.map(m => `<li class="role-member-row"><span class="role-member-name">${escapeHTML(m.name || m.person_id)}</span>${chatMark(m.chats)}${role.locked || m.hand === false ? '' : `<button type="button" class="button button-quiet button-small role-member-remove" data-remove-role-member="${escapeHTML(m.person_id)}">Remove</button>`}</li>`).join('') : '<li class="muted">No members</li>'}</ul>
    ${role.locked ? '' : `<div class="role-add-member"><select data-add-role-member aria-label="Add person to ${escapeHTML(roleLabel(role.name))}"><option value="">Add a person</option>${addable.map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(personName(p))}</option>`).join('')}</select></div>`}
  </div>`;
}

// Group chats bound to the role: everyone in one holds the role while they are in it.
function roleChatChips(role) {
  return (role.chats || []).map(c => `<span class="pill role-chat-chip">${icon('groups')}${escapeHTML(c.title || '')}</span>`).join('');
}

function roleChatsBlock(role) {
  if (role.locked) return '';
  const bound = new Set((role.chats || []).map(c => c.id));
  const offer = (state.rolesSummary?.bindable_chats || []).filter(c => !bound.has(c.id));
  return `<div class="role-chats">
    <ul class="role-member-list">${(role.chats || []).map(c => `<li class="role-member-row role-chat-row"><span class="tb-icon">${icon('groups')}</span><span class="role-member-name">${escapeHTML(c.title || '')}</span><button type="button" class="button button-quiet button-small role-member-remove" data-unbind-role-chat="${escapeHTML(c.id)}" aria-label="Unbind ${escapeHTML(c.title || '')}">${icon('close')}</button></li>`).join('')}</ul>
    ${offer.length ? `<div class="role-add-member"><select data-bind-role-chat aria-label="Bind a group chat to ${escapeHTML(roleLabel(role.name))}"><option value="">Add a group chat</option>${offer.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.title || '')}</option>`).join('')}</select></div>` : ''}
  </div>`;
}

async function bindRoleChat(name, chat, on) {
  if (!chat) return;
  try {
    await post(on ? '/roles/chats/bind' : '/roles/chats/unbind', { name, chat });
    state.roleOpen.add(name);
    await refreshRoles();
  } catch (error) { showNotice(`Could not change ${roleLabel(name)}: ${error.message}`, 'error'); await refreshRoles(); }
}

function roleDeleteBlock(role) {
  if (!(role.actions || []).includes('delete')) return '';
  return `<div class="role-delete-block">
    <button type="button" class="button button-secondary is-danger" data-delete-role-preview>Delete role</button>
    <div class="role-delete-confirm" hidden></div>
  </div>`;
}

function renderRoleRow(role) {
  const isOpen = state.roleOpen.has(role.name);
  const affects = state.roleAffectsText.get(role.name);
  const canRename = (role.actions || []).includes('rename');
  const renameHTML = canRename
    ? `<label class="field role-rename">Name<input class="role-name-input" data-role-name-input data-original-name="${escapeHTML(role.name)}" value="${escapeHTML(role.name)}" aria-label="Role name"></label>`
    : '';
  return `<div class="role-row${isOpen ? ' is-open' : ''}" role="button" tabindex="0" aria-expanded="${isOpen}" aria-label="${escapeHTML(roleLabel(role.name))} details" data-role-name="${escapeHTML(role.name)}">
    <div class="role-row-head">
      <div class="role-row-title"><span class="tb-icon">${icon(role.locked ? 'approvals' : 'roles')}</span><h3>${escapeHTML(roleLabel(role.name))}</h3>${role.locked ? '<span class="pill tone-accent">Built in</span>' : ''}${roleChatChips(role)}</div>
      <span class="pill role-member-count">${role.member_count} ${role.member_count === 1 ? 'member' : 'members'}</span>
      <button type="button" class="button button-secondary button-small role-row-toggle" data-toggle-role aria-expanded="${isOpen}">${isOpen ? 'Done' : 'Edit'}</button>
    </div>
    <p class="role-row-can-text">${escapeHTML(role.can_text || '')}</p>
    ${roleKnowledgeLine(role)}
    ${isOpen ? `<div class="role-row-body">
      ${renameHTML}
      ${roleMembersBlock(role)}
      ${roleChatsBlock(role)}
      ${role.locked ? '' : `<div class="role-systems">${(role.systems || []).map(roleSystemControl).join('')}</div>`}
      ${role.locked ? '' : roleNotesRow(role)}
      ${role.locked ? '' : roleMemoryRow(role)}
      ${roleDeleteBlock(role)}
    </div>` : ''}
    ${affects ? `<p class="role-affects-text${affects.fading ? ' is-fading' : ''}">${escapeHTML(affects.text)}</p>` : ''}
  </div>`;
}

function renderWhoCanResults() {
  const host = $('#who-can-results');
  if (!host) return;
  const term = $('#who-can-search')?.value.trim() || '';
  if (!term) { host.hidden = true; host.innerHTML = ''; return; }
  host.hidden = false;
  const matches = state.whoCanMatches || [];
  host.innerHTML = matches.length
    ? matches.map(m => `<div class="who-can-match"><div class="who-can-phrase">${escapeHTML(sentenceCase(m.phrase))}</div>${(m.roles || []).map(r => `<div class="who-can-role-line"><strong>${escapeHTML(roleLabel(r.name))}</strong>: ${(r.members || []).length ? r.members.map(mm => escapeHTML(mm.name)).join(', ') : 'no members'}</div>`).join('')}</div>`).join('')
    : '<p class="who-can-empty">No matches.</p>';
}

let whoCanDebounceTimer;
function bindWhoCanSearch() {
  const input = $('#who-can-search');
  if (!input || input.dataset.bound) return;
  input.dataset.bound = '1';
  input.addEventListener('input', () => {
    clearTimeout(whoCanDebounceTimer);
    const q = input.value.trim();
    if (!q) { state.whoCanMatches = []; renderWhoCanResults(); return; }
    whoCanDebounceTimer = setTimeout(async () => {
      try {
        const result = await api(`/roles/who_can?q=${encodeURIComponent(q)}`);
        if (input.value.trim() !== q) return; // stale response, typed on
        state.whoCanMatches = result.matches || [];
        renderWhoCanResults();
      } catch (error) { showNotice(`Search failed: ${error.message}`, 'error'); }
    }, 250);
  });
}

function renderRolesPage() {
  const summary = state.rolesSummary;
  const host = $('#roles-list');
  host.setAttribute('aria-busy', 'false');
  if (!summary) { host.innerHTML = '<div class="empty-state">Roles not loaded.</div>'; return; }
  // The locked (built-in) role, if present, is shown first -- it is a fixed
  // fact about the system, not something this list can rearrange or edit.
  const ordered = [...(summary.roles || [])].sort((a, b) => (b.locked ? 1 : 0) - (a.locked ? 1 : 0));
  host.innerHTML = ordered.length ? ordered.map(renderRoleRow).join('') : '<p class="empty-line">No roles yet.</p>';
  const rolesBadge = $('#roles-badge'); if (rolesBadge) rolesBadge.textContent = ordered.length;
  renderKnowledgeAccess();
  renderAlwaysRules();
  renderAutoMode();
  bindWhoCanSearch();
  renderWhoCanResults();
}

function knowledgeRules(rules) {
  return `<div class="knowledge-rules">${(rules || []).map(r => `<details class="knowledge-rule"><summary class="knowledge-rule-title">${escapeHTML(r.title)}</summary><span class="knowledge-rule-text">${escapeHTML(r.text)}</span></details>`).join('')}</div>`;
}

// Steps the owner said to always allow (the Always button on a card). Names and a remove control only.
function renderAlwaysRules() {
  const host = $('#always-rules');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const rules = state.alwaysRules;
  if (!rules) { host.innerHTML = '<li class="empty-line">Not loaded</li>'; return; }
  if (!rules.length) { host.innerHTML = '<li class="empty-line">None</li>'; return; }
  // A rule for one tool's step is that tool's own permission in the tool table (id "tool:<tool>"): its name opens
  // the tool in Settings, where the same permission is shown and changed; taking it back here clears it there.
  const toolOf = r => (String(r.id).startsWith('tool:') ? String(r.tool || String(r.id).slice(5).split('#')[0]) : '');
  host.innerHTML = rules.map(r => `<li class="row always-rule" data-always-id="${escapeHTML(String(r.id))}">
      <span class="tb-icon">${icon('check')}</span>
      <div class="row-main">${toolOf(r) ? `<a class="row-title" href="${VIEW_PATHS.settings}?tool=${encodeURIComponent(toolOf(r))}" data-route="settings">${escapeHTML(r.label)}</a>` : `<span class="row-title">${escapeHTML(r.label)}</span>`}</div>
      <button type="button" class="button button-quiet button-small" data-always-remove="${escapeHTML(String(r.id))}" aria-label="Ask again for ${escapeHTML(r.label)}">${icon('close')}</button>
    </li>`).join('');
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-always-remove]');
  if (!button) return;
  button.disabled = true;
  try {
    const id = button.dataset.alwaysRemove;
    const out = await post('/always-rules/remove', { id: id.startsWith('tool:') ? id : Number(id) });
    state.alwaysRules = out.rules || [];
    renderAlwaysRules();
    // the same permission shows on the tool in Settings: read the tool table again there
    if (id.startsWith('tool:')) state.invalidated.settings = true;
  } catch (error) {
    button.disabled = false;
    showNotice(error.message, 'error');
  }
});

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-not-wanted-undo]');
  if (!button) return;
  button.disabled = true;
  try {
    const out = await post('/suggestions/not-wanted/undo', { id: Number(button.dataset.notWantedUndo) });
    if (state.suggestions) state.suggestions.not_wanted = out.not_wanted || [];
    renderSuggestions();
  } catch (error) {
    button.disabled = false;
    showNotice(error.message, 'error');
  }
});

function renderKnowledgeAccess() {
  const host = $('#knowledge-access');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const k = state.knowledge;
  if (!k) { host.innerHTML = '<p class="empty-line">Not loaded.</p>'; return; }
  const badge = $('#knowledge-badge'); if (badge) badge.textContent = k.counts?.beyond_own ?? 0;
  const people = k.people || [];
  const reach = people.filter(p => p.you || p.notes.level !== 'none' || p.memory.level !== 'own');
  const rest = people.filter(p => !reach.includes(p));
  const row = p => `<li class="row knowledge-person">
      <div class="row-main"><span class="row-title">${escapeHTML(p.you ? `${p.name} (you)` : p.name)}</span>
        <span class="row-sub tag-line">${(p.roles || []).map(r => `<span class="tag">${escapeHTML(r)}</span>`).join('')}</span></div>
      <span class="row-meta tag-line">${notesPill({ level: p.notes.level, folders: (p.notes.folders || []).map(label => ({ label })) })}${memoryPill(p.memory)}</span>
    </li>`;
  host.innerHTML = `${knowledgeRules(k.rules)}
    ${subBar('Reach beyond their own conversations', 'people', reach.length)}
    <ul class="row-list">${reach.map(row).join('')}</ul>
    ${rest.length ? `<details class="lane-more"><summary><span class="pill tone-accent">${escapeHTML(pl(rest.length, 'person', 'people'))} with no notes and their own conversations only</span></summary><ul class="row-list">${rest.map(row).join('')}</ul></details>` : ''}`;
}

function showRoleAffects(name, text) {
  if (!text) return;
  if (!state.roleAffectsTimers) state.roleAffectsTimers = new Map();
  clearTimeout(state.roleAffectsTimers.get(name));
  state.roleAffectsText.set(name, { text, fading: false });
  renderRolesPage();
  state.roleAffectsTimers.set(name, setTimeout(() => {
    const cur = state.roleAffectsText.get(name);
    if (cur) { cur.fading = true; renderRolesPage(); }
    state.roleAffectsTimers.set(name, setTimeout(() => { state.roleAffectsText.delete(name); renderRolesPage(); }, 700));
  }, 3000));
}

async function renameRole(oldName, newName) {
  newName = (newName || '').trim();
  if (!newName || newName === oldName) { renderRolesPage(); return; }
  try {
    await post('/roles/rename', { name: oldName, new_name: newName });
    if (state.roleOpen.has(oldName)) { state.roleOpen.delete(oldName); state.roleOpen.add(newName); }
    await refreshRoles();
    showNotice(`Renamed to ${roleLabel(newName)}.`);
  } catch (error) { showNotice(`Could not rename: ${error.message}`, 'error'); await refreshRoles(); }
}

async function setRoleLevel(name, system, level) {
  try {
    const result = await post('/roles/set_level', { role: name, system, level });
    state.roleOpen.add(name);
    await refreshRoles();
    showRoleAffects(name, result.affects_text);
  } catch (error) { showNotice(`Could not change ${name}: ${error.message}`, 'error'); await refreshRoles(); }
}

async function setRoleSend(name, system, on) {
  try {
    const result = await post('/roles/set_send', { role: name, system, on });
    state.roleOpen.add(name);
    await refreshRoles();
    showRoleAffects(name, result.affects_text);
  } catch (error) { showNotice(`Could not change ${name}: ${error.message}`, 'error'); await refreshRoles(); }
}

async function setRoleNotesLevel(name, level) {
  const role = (state.rolesSummary?.roles || []).find(r => r.name === name);
  const folders = ((role?.notes || {}).folders || []).filter(f => f.on).map(f => f.scope);
  try {
    const result = await post('/roles/set_notes', { role: name, level, folders });
    state.roleOpen.add(name);
    await refreshRoles();
    showRoleAffects(name, result.affects_text);
  } catch (error) { showNotice(`Could not change ${name}: ${error.message}`, 'error'); await refreshRoles(); }
}

async function setRoleMemoryLevel(name, level) {
  try {
    const result = await post('/roles/set_memory', { role: name, level });
    state.roleOpen.add(name);
    await refreshRoles();
    showRoleAffects(name, result.affects_text);
  } catch (error) { showNotice(`Could not change ${name}: ${error.message}`, 'error'); await refreshRoles(); }
}

async function setRoleNotesFolders(name) {
  const row = $(`[data-role-name="${CSS.escape(name)}"]`);
  const folders = row ? $$('[data-role-note-folder]', row).filter(cb => cb.checked).map(cb => cb.dataset.scope) : [];
  try {
    const result = await post('/roles/set_notes', { role: name, level: 'some', folders });
    state.roleOpen.add(name);
    await refreshRoles();
    showRoleAffects(name, result.affects_text);
  } catch (error) { showNotice(`Could not change ${name}: ${error.message}`, 'error'); await refreshRoles(); }
}

async function addRoleMemberByPerson(name, personId) {
  if (!personId) return;
  const p = state.people.find(pp => pp.id === personId);
  if (!p) return;
  try {
    await setPersonRole(personId, name, true);
    state.roleOpen.add(name);
    await refreshRoles();
    showNotice(`Added ${personName(p)} to ${roleLabel(name)}.`);
  } catch { /* setPersonRole already reported the error */ }
}

async function removeRoleMemberByPerson(name, personId) {
  try {
    await setPersonRole(personId, name, false);
    state.roleOpen.add(name);
    await refreshRoles();
  } catch { /* setPersonRole already reported the error */ }
}

async function createRole(name) {
  name = (name || '').trim();
  if (!name) return;
  try {
    await post('/roles', { name, scopes: [], note: '' });
    state.roleOpen.add(name.toLowerCase());
    await refreshRoles();
    showNotice(`Created ${roleLabel(name)}.`);
  } catch (error) { showNotice(`Could not create role: ${error.message}`, 'error'); }
}

async function showRoleDeletePreview(name) {
  const row = $(`[data-role-name="${CSS.escape(name)}"]`);
  if (!row) return;
  const confirmHost = row.querySelector('.role-delete-confirm');
  const trigger = row.querySelector('[data-delete-role-preview]');
  if (!confirmHost) return;
  try {
    const preview = await api(`/roles/delete_preview?role=${encodeURIComponent(name)}`);
    confirmHost.innerHTML = `<p class="role-delete-confirm-text">${escapeHTML(preview.text || '')}</p><div class="role-delete-confirm-actions"><button type="button" class="button button-danger" data-confirm-delete-role="${escapeHTML(name)}">Confirm delete</button><button type="button" class="button button-quiet" data-cancel-delete-role>Cancel</button></div>`;
    confirmHost.hidden = false;
    if (trigger) trigger.hidden = true;
  } catch (error) { showNotice(`Could not load delete preview: ${error.message}`, 'error'); }
}

function hideRoleDeletePreview(name) {
  const row = $(`[data-role-name="${CSS.escape(name)}"]`);
  if (!row) return;
  const confirmHost = row.querySelector('.role-delete-confirm');
  const trigger = row.querySelector('[data-delete-role-preview]');
  if (confirmHost) { confirmHost.hidden = true; confirmHost.innerHTML = ''; }
  if (trigger) trigger.hidden = false;
}

async function confirmDeleteRole(name) {
  try {
    await post('/roles/delete', { name });
    state.roleOpen.delete(name);
    showNotice(`Deleted ${roleLabel(name)}.`);
    await refreshRoles();
  } catch (error) { showNotice(`Could not delete role: ${error.message}`, 'error'); }
}

function setFormBusy(form, busy) {
  $$('button, input, select, textarea', form).forEach(control => { control.disabled = busy; });
}

// ---- How a run ended, and the always-on loop (inbox, outbox, timers) ----------------
// Every sentence here comes from the console API (outcome.text, kind_label, ...).
const RUN_OUTCOME_CLASS = { sent: 'done', quiet: 'neutral', asked: 'pending', deferred: 'pending', failed: 'failed', none: 'neutral' };
const OUTCOME_WORD = { sent: 'Sent', quiet: 'Quiet', asked: 'Asked you', deferred: 'Asked you', failed: 'Did not finish', none: 'Replied' };
function outcomeLine(outcome) {
  // "Replied with its closing text" is how every run ended before runs chose their own
  // ending, so it says nothing; only the choices a run made are shown.
  if (!outcome || !outcome.text || outcome.kind === 'none') return '';
  return outcomePill(outcome);
}

function relTime(value) {
  const n = Number(value);
  if (!n) return '';
  const diff = n - Date.now() / 1000;
  const abs = Math.abs(diff);
  const unit = abs < 90 ? [Math.round(abs), 's'] : abs < 5400 ? [Math.round(abs / 60), 'm'] : abs < 129600 ? [Math.round(abs / 3600), 'h'] : [Math.round(abs / 86400), 'd'];
  const text = `${unit[0]}${unit[1]}`;
  return diff > 0 ? `in ${text}` : `${text} ago`;
}

function pulseHTML() {
  const inbox = state.inbox?.counts || state.health?.inbox || {};
  const outbox = state.outbox?.counts || state.health?.outbox || {};
  const timers = state.followups ? state.followups.pending : null;
  const cell = (label, value, cls = '') => `<div class="pulse-cell${cls && value ? ` ${cls}` : ''}"><span class="pulse-count">${escapeHTML(value ?? 0)}</span><span class="pulse-label">${escapeHTML(label)}</span></div>`;
  return `<div class="pulse" role="group" aria-label="Messages moving through Blatbot">
    <div class="pulse-stage"><span class="pulse-stage-name">In</span>${cell('waiting', inbox.pending, 'is-warn')}${cell('being handled', inbox.running, 'is-live')}${cell('failed', inbox.failed, 'is-bad')}</div>
    <div class="pulse-arrow" aria-hidden="true"></div>
    <div class="pulse-stage"><span class="pulse-stage-name">Out</span>${cell('sending', (outbox.queued || 0) + (outbox.sending || 0), 'is-live')}${cell('held', outbox.held, 'is-warn')}${cell('failed', outbox.failed, 'is-bad')}${cell('sent', outbox.sent)}</div>
    ${timers === null ? '' : `<div class="pulse-arrow" aria-hidden="true"></div><div class="pulse-stage"><span class="pulse-stage-name">Later</span>${cell('follow-ups set', timers, 'is-live')}</div>`}
  </div>`;
}

state.inboxTab = 'all';
state.inboxSource = 'all';
state.outboxStatus = 'all';
// The event inbox as an inbox (static/inbox.js): which rows are open, how many show, the whole texts read so far.
state.inboxOpen = new Set();
state.inboxShown = INBOX_PAGE;
state.inboxWhole = new Map();

// An item on the Claude Code session surface: when it was sent, delivered and acted on, as marks (values only).
function sessionTimes(row) {
  const s = row.session;
  if (!s) return '';
  return [['Sent', s.sent_at], ['Delivered', s.delivered_at], ['Acted', s.acted_at]]
    .filter(([, at]) => at)
    .map(([word, at]) => `<span class="pill" title="${escapeHTML(formatTime(at))}">${word} ${escapeHTML(relTime(at))}</span>`).join('');
}

function outboxRowHTML(row) {
  return `<li class="msg-row${row.status === 'failed' ? ' is-failed' : row.status === 'held' ? ' is-held' : ''}"${rowOpenAttrs}>
    ${statusHTML('message', row.status)}
    <span class="msg-main"><span class="msg-meta">${channelMark(row.surface)}<strong>${escapeHTML(row.to)}</strong><span class="at-open">${row.kind_label ? `<span class="pill">${escapeHTML(row.kind_label)}</span>` : ''}${row.attempts > 1 ? `<span class="pill tone-waiting">${escapeHTML(row.attempts)} tries</span>` : ''}${sessionTimes(row)}</span></span><span class="msg-text at-open">${foldedText(clean(row.preview) || 'No text', 180)}</span>${row.error ? `<span class="msg-error at-open">${escapeHTML(row.error)}</span>` : ''}</span>
    <time title="${escapeHTML(formatTime(row.sent_at || row.created_at))}">${escapeHTML(relTime(row.sent_at || row.created_at))}</time>
  </li>`;
}

// A schedule is a follow-up (the article's sense: a run checks back until something
// happens) when it was stored with a stop condition. Decided from the stored cadence,
// never from the title.
function isFollowupSchedule(schedule) { return Boolean(schedule?.cadence?.stop_when); }
function timerCounts() {
  const active = (state.schedules || []).filter(sch => sch.state === 'active');
  const followSchedules = active.filter(isFollowupSchedule).length;
  return { followups: (state.followups?.pending || 0) + followSchedules, schedules: active.length - followSchedules };
}

function segmentedHTML(name, options, current, counts = {}) {
  return `<div class="segmented" role="group" aria-label="${escapeHTML(name)}">${options.map(([value, label]) => `<button type="button" data-seg="${escapeHTML(name)}" data-value="${escapeHTML(value)}" aria-pressed="${value === current}">${escapeHTML(label)}${counts[value] != null && Number(counts[value]) !== 0 ? ` <span class="seg-count">${escapeHTML(counts[value])}</span>` : ''}</button>`).join('')}</div>`;
}

function inboxHelpers() {
  return { esc: escapeHTML, clean, icon, formatTime, surfaceWord, paths: VIEW_PATHS, open: state.inboxOpen, now: Date.now(),
    status: (st, kind = 'event') => statusHTML(kind, st), botAvatar: `${API}/avatar`, botTitle: BOT_TITLE,
    body: (event, lane) => inboxOpenedHTML(event, lane) };
}
function inboxOpenedHTML(event, lane) {
  const whole = state.inboxWhole.get(Number(event.id));
  return openedHTML(event, lane, { ...inboxHelpers(), whole: whole && whole !== '[withheld]' ? clean(whole) : undefined });
}
function inboxEventById(id) {
  for (const lane of state.inbox?.lanes || []) for (const event of lane.events || []) if (Number(event.id) === id) return { event, lane };
  return null;
}

function renderInbox() {
  const host = $('#inbox-content');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const data = state.inbox;
  const items = inboxEvents(data, { tab: state.inboxTab, source: state.inboxSource });
  const shown = items.slice(0, state.inboxShown);
  const total = Object.values(data?.counts || {}).reduce((n, v) => n + (Number(v) || 0), 0);
  const loaded = (data?.lanes || []).reduce((n, lane) => n + (lane.events || []).length, 0);
  const more = items.length > shown.length || (state.inboxTab === 'all' && state.inboxSource === 'all' && total > loaded && loaded < 1000);
  const h = inboxHelpers();
  // Nothing in a tab is a quiet mark, never a sentence.
  const empty = data ? `<div class="prep-empty ib-empty" aria-hidden="true">${icon('check')}</div>` : '';
  const next = `<div class="ib-bar">${barHTML(data, { tab: state.inboxTab, source: state.inboxSource, botAvatar: h.botAvatar, botTitle: BOT_TITLE }, escapeHTML)}</div>
    <section class="card ib-card">
      ${shown.length ? `<div class="ib-list">${inboxListHTML(shown, h)}</div>` : empty}
      ${more ? '<div class="ib-more"><button type="button" class="button button-quiet button-small" data-ib-more>More</button></div>' : ''}
    </section>`;
  // A redraw that changes nothing is skipped; one that does keeps focus on the same row.
  if (host._drawn === next) return;
  const had = host.contains(document.activeElement) ? document.activeElement.closest('[data-ib-toggle], [data-ib-tab], [data-ib-source], [data-ib-source-menu], [data-ib-more]') : null;
  const pick = !had ? '' : had.dataset.ibToggle ? `[data-ib-toggle="${had.dataset.ibToggle}"]` : had.dataset.ibTab ? `[data-ib-tab="${had.dataset.ibTab}"]`
    : had.dataset.ibSource ? `[data-ib-source="${had.dataset.ibSource}"]` : had.matches('[data-ib-source-menu]') ? '[data-ib-source-menu]' : '[data-ib-more]';
  host.innerHTML = next;
  host._drawn = next;
  if (pick) host.querySelector(pick)?.focus({ preventScroll: true });
}

// A row opens in place (its fold eases open); the whole text of a long message is read once, on first open.
async function toggleInboxRow(id) {
  const row = $(`#inbox-content [data-ev="${id}"]`);
  const found = inboxEventById(id);
  if (!row || !found) return;
  const open = !state.inboxOpen.has(id);
  if (open) state.inboxOpen.add(id); else state.inboxOpen.delete(id);
  const inner = row.querySelector('.ib-open-inner');
  if (open) inner.innerHTML = inboxOpenedHTML(found.event, found.lane);
  row.querySelector('.ib-open').toggleAttribute('inert', !open);
  row.querySelector('[data-ib-toggle]').setAttribute('aria-expanded', String(open));
  requestAnimationFrame(() => row.classList.toggle('is-open', open));
  $('#inbox-content')._drawn = null;
  const preview = String(found.event.preview || '');
  if (open && Number(found.event.chars) > preview.length && !state.inboxWhole.has(id)) {
    try {
      const res = await api(`/messages/text?in=${id}&out=`);
      state.inboxWhole.set(id, String(res?.in?.[id] ?? res?.in?.[String(id)] ?? '[withheld]'));
    } catch { return; }
    if (state.inboxOpen.has(id)) { const now = $(`#inbox-content [data-ev="${id}"] .ib-open-inner`); if (now) now.innerHTML = inboxOpenedHTML(found.event, found.lane); }
  }
}
document.addEventListener('change', event => {
  const menu = event.target.closest('#inbox-content [data-ib-source-menu]');
  if (!menu) return;
  state.inboxSource = menu.value;
  state.inboxShown = INBOX_PAGE;
  renderInbox();
});
document.addEventListener('click', event => {
  const toggle = event.target.closest('#inbox-content [data-ib-toggle]');
  if (toggle) { toggleInboxRow(Number(toggle.dataset.ibToggle)); return; }
  const tab = event.target.closest('#inbox-content [data-ib-tab], #inbox-content [data-ib-source]');
  if (tab) {
    if (tab.dataset.ibTab) state.inboxTab = tab.dataset.ibTab; else state.inboxSource = tab.dataset.ibSource;
    state.inboxShown = INBOX_PAGE;
    renderInbox();
    return;
  }
  if (!event.target.closest('#inbox-content [data-ib-more]')) return;
  const loaded = (state.inbox?.lanes || []).reduce((n, lane) => n + (lane.events || []).length, 0);
  state.inboxShown += INBOX_PAGE;
  if (state.inboxShown > loaded && loaded < 1000) refreshInbox({ limit: Math.min(1000, loaded + 200) });
  else renderInbox();
});

// The list follows the record by itself: every hint on the event stream that work moved re-reads it, an event that
// arrives or moves included ("inbox.changed", the gateway's console/timerstate.py). Only until the page has heard
// that hint once (a gateway older than it never tells it) is the list also read every 20 seconds while on screen.
state.inboxLimit = 200;
state.inboxHeard = false;
async function refreshInbox({ limit } = {}) {
  if (limit) state.inboxLimit = limit;
  try {
    state.inbox = await api(`/inbox?limit=${state.inboxLimit}`);
    renderInbox();
    updateNavCounts();
  } catch { /* the rows on screen stay; the next hint or tick reads again */ }
}
function inboxListen(source) {
  source.addEventListener('inbox.changed', () => { state.inboxHeard = true; });
  for (const kind of ['requests.changed', 'proof.changed', 'todo.changed']) {
    source.addEventListener(kind, () => invalidateView('inbox', refreshInbox));
  }
}
const inboxTick = setInterval(() => {
  if (state.inboxHeard) { clearInterval(inboxTick); return; }
  if (state.activeView === 'inbox' && document.visibilityState === 'visible') refreshInbox();
}, 20000);

function renderOutbox() {
  const host = $('#outbox-content');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const counts = state.outbox?.counts || {};
  const rank = { failed: 0, held: 1, sending: 2, queued: 3, sent: 4, delivered: 4 };
  const rows = [...(state.outbox?.rows || [])].sort((a, b) => (rank[a.status] ?? 5) - (rank[b.status] ?? 5) || b.id - a.id);
  const shown = rows.filter(row => state.outboxStatus === 'all' || row.status === state.outboxStatus);
  const trouble = (counts.failed || 0) + (counts.held || 0);
  const moving = (counts.queued || 0) + (counts.sending || 0);
  const dispatcher = trouble ? ['Needs you', 'failed'] : moving ? ['Sending', 'running'] : ['Idle', 'done'];
  const cell = (label, value, tone) => !Number(value) ? '' : `<div class="dispatch-cell"><span class="stat-card-label">${escapeHTML(label)}</span><span class="stat-card-value"${value && tone ? ` style="color:var(--${tone})"` : ''}>${escapeHTML(value || 0)}</span></div>`;
  const days = dayBuckets(rows.filter(r => r.status === 'sent').map(r => r.sent_at || r.created_at), 14);
  host.innerHTML = `<section class="card">
      <header class="title-bar"><span class="tb-icon tone-flow">${icon('dispatcher')}</span><h2>Dispatcher</h2>${dispatcher[0] === 'Idle' ? '' : `<span class="pill tone-${dispatcher[1]}">${dispatcher[0]}</span>`}</header>
      <div class="dispatch-strip">${cell('Queued', counts.queued, 'running')}${cell('Sending', counts.sending, 'running')}${cell('Held', counts.held, 'waiting')}${cell('Failed', counts.failed, 'failed')}</div>
    </section>
    <div class="stat-cards">
      ${statCard({ label: 'Sends per day', icon: 'chart', value: days.reduce((a, b) => a + b, 0), unit: 'in 14 days', chart: sparkBars(days), axis: ['14 days ago', 'Today'] })}
      ${statCard({ label: 'Replies', icon: 'outbox', value: rows.filter(r => r.kind === 'reply').length })}
      ${statCard({ label: 'Notices to you', icon: 'reported', value: rows.filter(r => r.kind === 'notice').length })}
      ${statCard({ label: 'Approval asks', icon: 'approvals', value: rows.filter(r => r.kind === 'approval').length, tone: 'waiting' })}
    </div>
    <section class="card">
      <header class="title-bar"><span class="tb-icon">${icon('outbox')}</span><h2>Outcomes delivered</h2>
        <div class="tb-actions">${segmentedHTML('Outbox status', [['all', 'All'], ['queued', 'Queued'], ['sending', 'Sending'], ['held', 'Held'], ['failed', 'Failed'], ['sent', 'Sent'], ['delivered', 'Delivered']], state.outboxStatus, { all: rows.length, ...countBy(rows, 'status') })}</div></header>
      ${shown.length ? `<ul class="msg-list">${shown.slice(0, 40).map(outboxRowHTML).join('')}</ul>` : '<p class="empty-line">Nothing here.</p>'}
    </section>`;
}

function suggestionRowHTML(row) {
  const refs = (row.refs || []).join(', ');
  return `<li class="msg-row"${rowOpenAttrs}>
    ${statusHTML('suggestion', row.status)}
    <span class="msg-main"><span class="msg-meta at-open">${row.why ? `<span>${escapeHTML(row.why)}</span>` : ''}</span><span class="msg-text">${escapeHTML(row.text)}</span>${refs ? `<span class="msg-meta at-open">${escapeHTML(refs)}</span>` : ''}</span>
    <time title="${escapeHTML(formatTime(row.created_at))}">${escapeHTML(relTime(row.decided_at || row.created_at))}</time>
  </li>`;
}

// A family of work the owner left without acting (gate/notwanted.py): its name, the kind of action and who,
// as values; the undo is the one control. Nothing of that family is prepared or suggested until it is undone.
const NOT_WANTED_ACTION = { 'reply:acknowledge': 'Thank-you reply', 'reply:confirm': 'Confirming reply', reply: 'Reply',
  'email:acknowledge': 'Thank-you email', 'email:confirm': 'Confirming email', email: 'Email', rsvp: 'Invite answer',
  submit: 'Submission', post: 'Post', fix: 'Fix', agent: 'Build', other: 'Work', '*': 'Anything' };
function notWantedRowHTML(m) {
  const action = NOT_WANTED_ACTION[m.action] || String(m.action || '');
  const who = (m.group || []).slice(0, 3).map(g => `<span class="pill">${icon('user')}${escapeHTML(g)}</span>`).join('');
  return `<li class="row not-wanted" data-not-wanted-id="${Number(m.id)}">
      <span class="tb-icon">${icon(m.source && /mail/.test(m.source) ? 'mail' : 'chat')}</span>
      <div class="row-main"><span class="row-title">${escapeHTML(m.label || '')}</span>
        <span class="tag-line"><span class="pill">${escapeHTML(action)}</span>${who}${Number(m.held) ? `<span class="pill tone-waiting">${icon('close')}${Number(m.held)}</span>` : ''}</span></div>
      <button type="button" class="button button-quiet button-small" data-not-wanted-undo="${Number(m.id)}" aria-label="Undo for ${escapeHTML(m.label || '')}">${icon('undo')}Undo</button>
    </li>`;
}

function renderSuggestions() {
  const host = $('#suggestions-content');
  if (!host) return;
  const data = state.suggestions;
  const rows = data?.rows || [];
  // On follows what comes up (no fixed times); an older server still lists its times. Off leads to the
  // setting that turns it on.
  const head = data ? `<div class="card-body tag-line">${data.enabled
    ? (data.mode === 'events' ? `<span class="pill tone-running">${icon('auto')}On</span>`
      : (data.times || []).map(t => `<span class="pill">${icon('timers')}${escapeHTML(t)}</span>`).join(''))
    : `<a class="pill tone-failed" href="${VIEW_PATHS.settings}" data-route="settings">Off</a>`}</div>` : '';
  const marks = data?.not_wanted || [];
  const left = marks.length ? subBar('Not wanted', 'archive') + `<ul class="row-list not-wanted-list">${marks.map(notWantedRowHTML).join('')}</ul>` : '';
  host.innerHTML = head + (rows.length ? `<ul class="msg-list">${rows.slice(0, 30).map(suggestionRowHTML).join('')}</ul>` : '') + left;
  const badge = $('#suggestions-badge');
  if (badge) { const n = data?.pending || 0; badge.textContent = n; badge.className = `badge${n ? ' tone-running' : ''}`; }
}

function renderFollowups() {
  renderUpcoming();
  updateTimersBadge();
}

function updateTimersBadge() {
  const badge = $('#timers-badge');
  if (!badge) return;
  const { followups, schedules } = timerCounts();
  badge.textContent = followups + schedules;
  const fb = $('#followups-badge'); if (fb) { fb.textContent = followups; fb.className = `badge${followups ? ' tone-running' : ''}`; }
  const sb = $('#schedules-badge'); if (sb) sb.textContent = (state.schedules || []).filter(sch => !isFollowupSchedule(sch)).length;
}

function renderMessages() {
  renderInbox();
  renderOutbox();
  renderFollowups();
  renderSuggestions();
  updateMessagesBadge();
  updateNavCounts();
}

function updateMessagesBadge() {
  const outbox = state.outbox?.counts || state.health?.outbox || {};
  const inbox = state.inbox?.counts || state.health?.inbox || {};
  const trouble = (outbox.failed || 0) + (outbox.held || 0) + (inbox.failed || 0);
  const badge = $('#nav-messages-count');
  if (!badge) return;
  badge.hidden = !trouble;
  badge.textContent = trouble;
}

async function refreshMessages({ throwOnError = false } = {}) {
  try {
    const [inbox, outbox, followups, suggestions] = await Promise.all([api(`/inbox?limit=${state.inboxLimit || 200}`), api('/outbox'), api('/followups'),
      api('/suggestions').catch(() => null)]);
    Object.assign(state, { inbox, outbox, followups, suggestions });
    renderMessages();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Messages not refreshed: ${error.message}`, 'error');
  }
}

// The follow-up timers alone, for the Upcoming list (refreshMessages reads four routes).
async function refreshFollowups({ throwOnError = false } = {}) {
  try {
    state.followups = await api('/followups');
    renderFollowups();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Follow-ups not refreshed: ${error.message}`, 'error');
  }
}

// Suggestions live on the Proactive page (the owner, 2026-12-21: "suggestions shouldn't be in timers").
async function refreshSuggestions() {
  try { state.suggestions = await api('/suggestions'); renderSuggestions(); } catch { /* an older API without suggestions */ }
}

async function refreshPulse() {
  try {
    state.health = await api('/health');
    updateMessagesBadge();
  } catch { /* An older API without these counts keeps the menu as it was. */ }
}

// ---- Activity: every task, and every run that is not part of a listed task -----------
const ACTIVITY_STATUS_WORD = { waiting: 'Waiting on you', running: 'Running', done: 'Done', failed: 'Failed', open: 'Open' };
const ACTIVITY_STATUS_CLASS = { waiting: 'pending', running: 'running', done: 'done', failed: 'failed', open: 'neutral' };
const REQUEST_STATUS = { pending: 'waiting', running: 'running', done: 'done', failed: 'failed' };
function taskStatus(task) {
  const runs = task.runs || [];
  if (WAITING_STATE.test(task.state) || runs.some(run => run.state === 'pending')) return 'waiting';
  if (task.state === 'running' || runs.some(run => run.state === 'running')) return 'running';
  if (task.state === 'failed') return 'failed';
  if (task.state === 'done' || task.state === 'closed') return 'done';
  return 'open';
}
function activityRows() {
  const inTasks = new Set(state.tasks.flatMap(task => (task.runs || []).map(run => String(run.id))));
  const tasks = state.tasks.map(task => ({
    kind: 'task', id: task.id, status: taskStatus(task), title: clean(task.title) || 'Untitled task', surface: (task.runs || [])[0]?.surface || '',
    where: cleanText(task.title).group, who: uniqueNames(task.participants || []).join(', '),
    outcome: task.outcome, at: Number(task.updated_at) || 0, runs: (task.runs || []).length,
  }));
  const runs = state.requests.filter(request => !inTasks.has(String(request.id))).map(request => ({
    kind: 'run', id: request.id, status: REQUEST_STATUS[request.state] || 'open',
    title: clean(request.title || request.summary) || clean(request.original_message) || 'Run', where: cleanText(request.original_message).group,
    who: request.sender_name || request.sender || '', outcome: request.outcome, at: Number(request.updated_at || request.created_at) || 0, surface: request.surface,
    tmux: request.tmux || '',
  }));
  return [...tasks, ...runs].sort((a, b) => b.at - a.at);
}
function activityRowHTML(row) {
  const attrs = row.kind === 'task' ? `data-task-id="${escapeHTML(row.id)}"` : `data-request-detail="${escapeHTML(row.id)}"`;
  return `<button class="row activity-row" type="button" ${attrs}>
    <span class="state state-${ACTIVITY_STATUS_CLASS[row.status]}">${ACTIVITY_STATUS_WORD[row.status]}</span>
    <span class="row-main"><span class="row-title">${escapeHTML(lead(row.title, 140))}</span><span class="row-meta at-open">${row.surface ? channelMark(row.surface) : ''}${row.kind === 'task' && row.runs ? `<span class="pill">${row.runs} ${row.runs === 1 ? 'run' : 'runs'}</span>` : ''}${row.where ? `<span class="pill">${escapeHTML(row.where)}</span>` : ''}${row.tmux ? `<span class="pill pill-tmux" title="tmux attach -t ${escapeHTML(row.tmux)}">${icon('terminal')}${escapeHTML(row.tmux)}</span>` : ''}${row.outcome && row.outcome.kind !== 'none' && row.outcome.text ? outcomePill(row.outcome) : ''}</span></span>
    <span class="row-who at-open">${row.who ? `${avatar(row.who.split(',')[0])}<span>${escapeHTML(row.who)}</span>` : ''}</span>
    <time class="row-time" datetime="${escapeHTML(row.at ? new Date(row.at * 1000).toISOString() : '')}">${escapeHTML(formatTime(row.at))}</time>
  </button>`;
}
function renderActivity() {
  const host = $('#activity-list');
  host.setAttribute('aria-busy', 'false');
  const rows = activityRows();
  const counts = { all: rows.length };
  rows.forEach(row => { counts[row.status] = (counts[row.status] || 0) + 1; });
  $$('[data-activity-count]').forEach(node => { node.textContent = counts[node.dataset.activityCount] || ''; });
  $$('[data-activity-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.activityFilter === state.activityFilter)));
  const shown = rows.filter(row => state.activityFilter === 'all' || row.status === state.activityFilter);
  const limit = state.activityLimit || 40;
  host.innerHTML = shown.length
    ? shown.slice(0, limit).map(activityRowHTML).join('') + (shown.length > limit ? `<div class="row-list-more"><button type="button" class="button button-secondary" data-activity-more>Show ${Math.min(40, shown.length - limit)} more</button></div>` : '')
    : `<p class="empty-line">${state.activityFilter === 'all' ? 'No runs yet.' : `Nothing ${ACTIVITY_STATUS_WORD[state.activityFilter].toLowerCase()}.`}</p>`;
  const outcomes = countBy(state.requests.map(r => ({ kind: r.outcome?.kind || 'none' })), 'kind');
  const stats = $('#runs-stats');
  if (stats) stats.innerHTML = `
    ${statCard({ label: 'Runs per hour', icon: 'chart', value: state.requests.filter(r => Number(r.created_at) > Date.now() / 1000 - 86400).length, unit: 'today', chart: sparkBars(hourBuckets(state.requests.map(r => r.created_at), 24)), axis: ['24h ago', 'Now'] })}
    ${statCard({ label: 'Sent', icon: 'outbox', value: outcomes.sent || 0, tone: 'done' })}
    ${statCard({ label: 'Stayed quiet', icon: 'runs', value: outcomes.quiet || 0 })}
    ${statCard({ label: 'Deferred to you', icon: 'approvals', value: (outcomes.asked || 0) + (outcomes.deferred || 0), tone: 'waiting', href: VIEW_PATHS.approvals, route: 'approvals' })}
    ${statCard({ label: 'Did not finish', icon: 'stuck', value: outcomes.failed || 0, tone: outcomes.failed ? 'failed' : '' })}`;
  updateNavCounts();
}
async function refreshActivity({ throwOnError = false } = {}) {
  try {
    const [tasks, ...requests] = await Promise.all([api('/tasks'), ...['pending', 'running', 'done', 'failed'].map(requestState => api(`/requests?state=${requestState}`))]);
    state.tasks = tasks;
    state.requests = requests.flat().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    renderActivity();
    updateWaitingCount();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Activity not refreshed: ${error.message}`, 'error');
  }
}

// A task's ledger is the list of events the API returns for it, oldest first. Each one
// is shown whole: when it happened, what kind of event it was, and its full text.
function renderLedger(task) {
  const facts = $('#ledger-facts');
  if (facts) facts.innerHTML = state.taskFacts && state.taskFacts.id === String(state.taskId ?? '') ? state.taskFacts.html : '';
  const events = Array.isArray(task.events) ? task.events : [];
  const host = $('#ledger-content');
  const runs = Array.isArray(task.runs) ? task.runs : [];
  const runsHTML = runs.length ? `<section class="ledger-runs card">${subBar('Runs in this session', 'runs', runs.length)}<ul class="msg-list">${runs.map(run => `<li class="msg-row">${statusHTML('request', run.state)}<span class="msg-main"><span class="msg-meta">${channelMark(run.surface)}</span><span class="msg-text">${foldedText(clean(run.summary) || 'Run', 180)}</span>${outcomeLine(run.outcome)}</span><time>${escapeHTML(relTime(run.created_at))}</time></li>`).join('')}</ul></section>` : '';
  if (!events.length) { host.innerHTML = runsHTML || 'No ledger entries recorded.'; return; }
  host.innerHTML = runsHTML + events.map(event => {
    const when = event.created_at ? new Date(event.created_at * 1000).toISOString() : '';
    return `<article class="ledger-entry">
      <header class="ledger-meta">
        <span class="pill ledger-kind ledger-kind-${escapeHTML(event.kind || 'note')}">${escapeHTML(sentenceCase(String(event.kind || 'note').replace(/_/g, ' ')))}</span>
        <time datetime="${escapeHTML(when)}">${escapeHTML(formatTime(event.created_at))}</time>
      </header>
      <div class="ledger-text">${escapeHTML(cleanText(event.text).group ? `${cleanText(event.text).group}: ${clean(event.text)}` : (event.text || ''))}</div>
    </article>`;
  }).join('');
}

async function openTask(taskId) {
  const dialog = $('#task-dialog');
  if (!dialog.open) dialog.showModal();
  const cached = state.taskLedgers.get(taskId);
  if (cached) {
    $('#ledger-title').textContent = cached.title || 'Task ledger';
    renderLedger(cached);
    return;
  }
  $('#ledger-title').textContent = 'Loading session';
  $('#ledger-content').textContent = '';
  try {
    const task = await api(`/tasks/${encodeURIComponent(taskId)}`);
    state.taskLedgers.set(taskId, task);
    $('#ledger-title').textContent = task.title || 'Task ledger';
    renderLedger(task);
  } catch (error) {
    $('#ledger-title').textContent = 'Ledger unavailable';
    $('#ledger-content').textContent = error.message;
  }
}

function renderHealth() {
  $('#health-content').setAttribute('aria-busy', 'false');
  if (!state.health) return;
  // The API names these interrupted_runs / recent_errors / uptime_seconds, and reports the
  // tunnel as an object. Reading the wrong names is why this panel said [object Object].
  const interruptedRaw = state.health.interrupted ?? state.health.interrupted_runs ?? [];
  const interrupted = Array.isArray(interruptedRaw) ? interruptedRaw : [];
  const interruptedCount = Array.isArray(interruptedRaw) ? interruptedRaw.length : Number(interruptedRaw) || 0;
  const errors = state.health.errors || state.health.recent_errors || [];
  const tunnel = state.health.tunnel;
  const tunnelUp = tunnel === 'up' || tunnel === true || (tunnel && tunnel.connected === true);
  const tunnelWhere = tunnel && typeof tunnel === 'object' ? (tunnel.url || tunnel.mode || '') : '';
  const line = item => escapeHTML(typeof item === 'string' ? item : (item?.text || item?.message || JSON.stringify(item)));
  const problems = interruptedCount + errors.length + (tunnelUp ? 0 : 1);
  $('#health-content').innerHTML = `<section class="card"><header class="title-bar"><span class="tb-icon tone-${problems ? 'waiting' : 'done'}">${icon('system')}</span><h2>System</h2>${tunnelUp && !errors.length ? '' : '<span class="pill tone-waiting">Check</span>'}</header>
  <dl class="stat-strip">
    <div class="stat"><dt>Tunnel</dt><dd>${tunnelUp ? 'Up' : '<span class="state state-failed">Down</span>'}${tunnelWhere ? `<span class="stat-note">${escapeHTML(String(tunnelWhere).replace(/^https?:\/\//, ''))}</span>` : ''}</dd></div>
    <div class="stat"><dt>Uptime</dt><dd class="num">${escapeHTML(formatDuration(state.health.uptime_s ?? state.health.uptime_seconds))}</dd></div>
    <div class="stat"><dt>Last restart</dt><dd class="num">${escapeHTML(formatTime(state.health.last_restart))}</dd></div>
    <div class="stat"><dt>Interrupted runs</dt><dd class="num${interruptedCount ? ' is-warn' : ''}">${interruptedCount}</dd></div>
    <div class="stat"><dt>Recent errors</dt><dd class="num${errors.length ? ' is-bad' : ''}">${errors.length}</dd></div>
  </dl>
  ${interrupted.length || errors.length ? `<ul class="row-list system-log">${interrupted.map(item => `<li class="row"><span class="state state-pending">Interrupted</span><span class="row-main"><span class="row-title">${line(item)}</span></span></li>`).join('')}${errors.map(item => `<li class="row"><span class="state state-failed">Error</span><span class="row-main"><span class="row-title">${line(item)}</span></span></li>`).join('')}</ul>` : ''}</section>`;
}

async function refreshHealth({ throwOnError = false } = {}) {
  try {
    state.health = await api('/health');
    renderHealth();
  }
  catch (error) {
    if (throwOnError) throw error;
    showNotice(`Health not refreshed: ${error.message}`, 'error');
  }
}


// ---- Schedules (second version) -------------------------------------------------
// Every label, option list, state name and time string on this page comes from the
// console API (cadence_text, state_label, outcome_label, next_run_text, ...). The
// only strings owned by this file are interface chrome: button captions, headings,
// and the empty-state message.

const ACTION_LABELS = {
  pause: 'Pause', resume: 'Resume', run_now: 'Run now', stop: 'Stop',
  edit: 'Edit', approve: 'Approve', reject: 'Reject', start_again: 'Start again',
  repair: 'Repair and resume',
};

state.scheduleErrors = new Map();   // schedule id -> inline 409 message
state.scheduleHistory = new Map();  // schedule id -> loaded run history payload
state.scheduleHistoryOpen = new Set(); // schedule ids whose history panel is expanded
state.scheduleKinds = [];
state.reportOptions = [];
state.capabilityOptions = [];
state.weekdayOptions = [];

// Colour comes from `state` + `needs_approval`, never from parsing `state_label` text
// (the label wording -- "Running", "Waiting", "Paused", "Needs your yes", "Stopped",
// "Ended" -- is the API's to change without this breaking).
function stateClassForSchedule(schedule) {
  if (schedule.needs_approval) return 'pending';
  if (schedule.state === 'active') return 'running';
  return 'neutral'; // paused, proposed (without approval pending), ended: no alarm color
}

const OUTCOME_CLASS = { complete: 'neutral', incomplete: 'pending', failed: 'failed', interrupted: 'failed', skipped: 'neutral' };

function relativeFromSeconds(seconds) {
  if (seconds == null) return '';
  const past = seconds < 0;
  let remaining = Math.round(Math.abs(seconds));
  const hours = Math.floor(remaining / 3600); remaining %= 3600;
  const minutes = Math.floor(remaining / 60);
  const parts = [hours && `${hours} h`, (minutes || !hours) && `${minutes} m`].filter(Boolean);
  return `${past ? 'overdue by ' : 'in '}${parts.join(' ')}`;
}

function scheduleLastRunBlock(schedule) {
  const run = schedule.last_run;
  if (!run) return '<p class="schedule-last-run muted">No runs yet.</p>';
  const refused = (run.denied || []).map(d => escapeHTML(d.label)).join(', ');
  const outcomeClass = OUTCOME_CLASS[run.outcome] || 'neutral';
  const failureLabels = { usage_limit: 'Usage limit', missing_permission: 'Missing permission',
    tool_network_error: 'Tool or network error', could_not_finish: 'Could not finish' };
  return `<div class="schedule-last-run">
    <dt>Last run</dt>
    <dd>
      <span class="schedule-outcome schedule-outcome-${outcomeClass}">${escapeHTML(run.outcome_label)}</span>
      ${run.result_line || run.final_status ? `<span>${escapeHTML(run.result_line || run.final_status)}</span>` : ''}
      ${run.failure_class ? `<span>${escapeHTML(failureLabels[run.failure_class] || run.failure_class)}</span>` : ''}
      ${schedule.retry_text ? `<span class="muted">Auto-retrying ${escapeHTML(schedule.retry_text)}</span>` : ''}
      <span class="muted schedule-last-run-time">${escapeHTML(run.started_text)}</span>
      ${run.outcome !== 'complete' && refused ? `<div class="schedule-refused">Refused: ${refused}</div>` : ''}
    </dd>
  </div>`;
}

function scheduleMissingBlock(schedule) {
  const missing = schedule.missing_capabilities || [];
  if (!missing.length) return '';
  const labels = missing.map(m => escapeHTML(m.label)).join(', ');
  return `<p class="schedule-missing">It is not allowed to ${labels}.
    <button class="button button-secondary button-small" type="button" data-schedule-let-it>Let it ${labels}</button>
  </p>`;
}

function scheduleActionButtons(schedule) {
  return (schedule.actions || []).map(action => {
    const danger = action === 'stop' || action === 'reject';
    const primary = action === 'approve' || action === 'repair';
    return `<button class="button ${primary ? 'button-primary' : 'button-secondary'}${danger ? ' is-danger' : ''} button-small" type="button" data-schedule-action="${escapeHTML(action)}">${escapeHTML(ACTION_LABELS[action] || action)}</button>`;
  }).join('');
}

function scheduleCapabilitiesBlock(schedule) {
  const labels = (schedule.capabilities || []).map(c => c.label);
  // Not scopeChips(): that helper's default empty text says "no scopes" and its chip
  // is set in the mono face. Schedules never says the word "scopes" to the owner, and
  // the console's rule is no monospace anywhere, so this renders its own chip markup.
  return labels.length
    ? labels.map(label => `<span class="tag">${escapeHTML(sentenceCase(label))}</span>`).join('')
    : '';
}

function scheduleHistoryBlock(schedule) {
  const loaded = state.scheduleHistory.get(schedule.id);
  if (!loaded) return '<div class="schedule-history-body" aria-busy="true">Loading…</div>';
  if (!loaded.length) return '<div class="schedule-history-body"><p class="empty-state">No runs yet.</p></div>';
  return `<div class="schedule-history-body">
    <table class="schedule-history-table">
      <thead><tr><th>Time</th><th>Duration</th><th>Outcome</th><th>Result</th><th>Refused</th><th>Cost</th></tr></thead>
      <tbody>${loaded.map(run => {
        const refused = (run.denied || []).map(d => escapeHTML(d.label)).join(', ');
        const cost = run.cost_usd == null ? '' : `$${Number(run.cost_usd).toFixed(2)}`;
        return `<tr class="schedule-run-row" data-run-id="${escapeHTML(run.id)}" tabindex="0">
          <td>${escapeHTML(run.started_text)}</td>
          <td>${escapeHTML(formatDuration(run.duration_seconds))}</td>
          <td>${escapeHTML(run.outcome_label)}</td>
          <td>${escapeHTML(run.result_line || run.final_status || 'No result recorded')}</td>
          <td>${refused}</td>
          <td>${escapeHTML(cost)}</td>
        </tr>
        <tr class="schedule-run-detail" data-run-detail="${escapeHTML(run.id)}" hidden><td colspan="6"><pre class="schedule-run-full"></pre><button type="button" class="button button-quiet button-small" data-run-back>Hide</button></td></tr>`;
      }).join('')}</tbody>
    </table>
  </div>`;
}

function renderSchedules() {
  renderUpcoming();
  updateTimersBadge();
}

// ---- Upcoming: one list of what Blatbot will do at a time ----------------------------------------------
// A follow-up timer and a schedule are two records to the gateway and one thing to the owner: something the
// bot will do at a time (the owner, 2026-12-21: "the scheduled tasks should be somewhat nicely formatted
// instead of blobs of text", "SCHEDULES ARE NOWHERE TO BE FOUND IN THIS VIEW"). One list, soonest first; what
// finished, stopped or was cancelled folds shut below, newest first. A row is the reference's anatomy: a dot
// when it needs him, the mark of where it acts, where it goes, a short name in semibold with a muted preview,
// its rhythm, its status word, when it runs. It opens in place to its facts as quiet chips, what will be sent
// as its own block, and its controls with one named primary action. Nothing is merged or folded away from the
// upcoming part: two rows for the same job at the same minute both show.
// Only the owner's own follow-up timers are scheduled work. The gate's own timers (kind proof: a proof review;
// goal; ready and wait; remind and checkback on an ask) are records of other things, with their own pages.
const UPCOMING_FOLLOWUP_KINDS = new Set(['']);
const UP_LIVE_FOLLOWUP = new Set(['scheduled', 'due', 'running', 'waiting', 'pending']);
const UP_LIVE_SCHEDULE = new Set(['proposed', 'active']);
const UP_TZ = 'America/New_York';
// "Fri Jan 15, 9:00 AM": the date and time it runs, in his time zone.
function upWhen(ts) {
  const n = Number(ts);
  if (!n) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: UP_TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    .formatToParts(new Date(n * 1000)).map(x => [x.type, x.value]));
  return `${p.weekday} ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod}`;
}
// The real logo of where it acts (the chat service), else the channel's own mark, else the bot itself.
function upMark(surface) {
  const key = String(surface || '').toLowerCase();
  const file = key && key !== 'console' ? logoFor(key) : '';
  if (file) return `<img class="up-logo" src="${escapeHTML(file)}" alt="" aria-hidden="true">`;
  if (key && key !== 'console') return channelMark(key);
  return `<img class="up-logo up-logo-bot" src="${HOME_API}/avatar" alt="" aria-hidden="true">`;
}
function scheduleStatusKey(sch) {
  if (sch.state === 'active' && sch.state_label === 'Running') return 'running';
  if (sch.state === 'active' && sch.state_label === 'Failing') return 'failing';
  if (sch.state === 'ended' && sch.state_label === 'Stopped') return 'stopped';
  return sch.state;
}
// One item per record, in the one shape the list draws.
function upcomingItems() {
  const items = [];
  for (const row of state.followups?.rows || []) {
    // A gateway that does not send the kind yet: the gate's own timers (a proof review) belong to no task.
    const kind = 'kind' in row ? String(row.kind || '') : (Number(row.task_id) ? '' : 'gate');
    if (!UPCOMING_FOLLOWUP_KINDS.has(kind)) continue;
    const key = row.state || row.status;
    const live = UP_LIVE_FOLLOWUP.has(key);
    const at = row.at ?? (live ? row.due_at : row.fired_at || row.due_at);
    // No raw ids where he reads: a note's "(id ...)" goes and "#1597" reads as a request.
    const preview = clean(row.message || row.note || '').replace(/\s*\(id [\w-]+\)/gi, '').replace(/#\d+\b/g, 'a request').replace(/\s+/g, ' ').trim();
    items.push({ type: 'followup', id: row.id, kind: 'followup', key, live, at: Number(at) || 0, row,
      name: row.name || 'Follow-up', preview, where: row.for || '', surface: row.surface || '', rhythm: 'Once',
      needsHim: key === 'waiting' });
  }
  for (const sch of state.schedules || []) {
    if (sch.system) continue;
    const key = scheduleStatusKey(sch);
    const live = UP_LIVE_SCHEDULE.has(sch.state);
    const at = Number(sch.next_run) || (live ? 0 : Number(sch.last_run?.started_at) || 0);
    items.push({ type: 'schedule', id: sch.id, kind: 'schedule', key, live, at, row: sch,
      name: sch.title || 'Schedule', preview: clean(sch.prompt || '').replace(/\s+/g, ' ').trim(),
      where: sch.where || '', surface: sch.surface || '', rhythm: sch.cadence_kind === 'once' ? 'Once' : sentenceCase(sch.cadence_text || ''),
      needsHim: sch.state === 'proposed' || Boolean(sch.repair_plan) });
  }
  return items;
}
function upcomingSplit(items) {
  const soon = items.filter(i => i.live).sort((a, b) => (a.at || Infinity) - (b.at || Infinity) || a.name.localeCompare(b.name));
  const past = items.filter(i => !i.live).sort((a, b) => b.at - a.at);
  return { soon, past };
}
const upChip = text => text ? `<span class="up-chip">${escapeHTML(text)}</span>` : '';
const upSection = (label, body) => body ? `<div class="up-section"><span class="up-label">${escapeHTML(label)}</span><div class="up-block">${body}</div></div>` : '';
// Its controls: one named primary action when it needs him, every other control quiet.
function upScheduleControls(sch) {
  const actions = sch.actions || [];
  const primary = actions.find(a => a === 'approve' || a === 'repair');
  return actions.map(action => {
    const kind = action === primary ? 'button-primary' : 'button-quiet';
    return `<button class="button ${kind} button-small" type="button" data-schedule-action="${escapeHTML(action)}">${escapeHTML(ACTION_LABELS[action] || sentenceCase(action))}</button>`;
  }).join('');
}
function upcomingRowHTML(item) {
  const row = item.row;
  const key = `${item.type}:${item.id}`;
  const open = Boolean(state.upOpen?.has(key));
  let chips = '';
  let body = '';
  let controls = '';
  if (item.type === 'followup') {
    chips = [upChip(item.live ? upWhen(item.at) : ''), upChip(item.rhythm), upChip(row.asked_by ? `Asked by ${row.asked_by}` : ''), upChip(item.where)].join('');
    body = upSection('Message', row.message ? escapeHTML(row.message) : '')
      + upSection('Instruction', escapeHTML(clean(row.note).replace(/\s*\(id [\w-]+\)/gi, '').replace(/#\d+\b/g, 'a request')))
      + upSection(item.key === 'failed' ? 'What failed' : item.key === 'cancelled' ? 'Why' : 'Result', escapeHTML(clean(row.reason || (item.live ? '' : row.result))));
    if (item.key === 'waiting' && row.answer_request_id) controls = '<button class="button button-primary button-small" type="button" data-decision="yes">Approve</button><button class="button button-quiet button-small" type="button" data-decision="no">Decline</button>';
    else if (item.key === 'failed' && row.task_id) controls = `<button class="button button-quiet button-small" type="button" data-task-id="${escapeHTML(row.task_id)}">Open the run</button>`;
  } else {
    const last = row.last_run ? `Last ran ${row.last_run.started_text || upWhen(row.last_run.started_at)}${row.last_run.outcome_label ? `, ${String(row.last_run.outcome_label).toLowerCase()}` : ''}` : '';
    chips = [upChip(item.live ? upWhen(row.next_run) : ''), upChip(item.rhythm), upChip(row.cadence?.stop_when ? `Stops when ${row.cadence.stop_when}` : ''), upChip(last), upChip(item.where)].join('');
    body = upSection('Instruction', escapeHTML(clean(row.prompt)))
      + upSection('Needs', escapeHTML(row.attention || ''))
      + upSection('Not done', escapeHTML(state.scheduleErrors?.get(row.id) || ''));
    controls = `${upScheduleControls(row)}<button class="button button-quiet button-small schedule-history-toggle" type="button" data-schedule-history="${escapeHTML(row.id)}" aria-expanded="${state.scheduleHistoryOpen.has(row.id)}">${state.scheduleHistoryOpen.has(row.id) ? 'Hide history' : 'Run history'}</button>`;
    body += `<div class="schedule-history-panel" data-schedule-history-panel="${escapeHTML(row.id)}">${state.scheduleHistoryOpen.has(row.id) ? scheduleHistoryBlock(row) : ''}</div>`;
  }
  const ids = item.type === 'schedule' ? ` data-schedule-id="${escapeHTML(row.id)}"`
    : ` data-followup-id="${escapeHTML(row.id)}"${item.key === 'waiting' && row.answer_request_id ? ` data-request-id="${escapeHTML(row.answer_request_id)}"` : ''}`;
  return `<li class="up-row${open ? ' is-open' : ''}${item.needsHim ? ' needs-him' : ''}${item.live ? '' : ' is-past'}" data-up-key="${escapeHTML(key)}"${ids}>
    <div class="up-head" role="button" tabindex="0" aria-expanded="${open}">
      <span class="up-dot" aria-hidden="true"></span>
      <span class="up-mark">${upMark(item.surface)}</span>
      <span class="up-where row-who">${escapeHTML(item.where)}</span>
      <span class="up-what"><span class="up-subject row-title">${escapeHTML(item.name)}</span><span class="up-preview row-title">${escapeHTML(item.preview)}</span></span>
      <span class="up-rhythm">${escapeHTML(item.rhythm)}</span>
      ${statusHTML(item.kind, item.key)}
      <time class="up-when" title="${escapeHTML(relTime(item.at))}">${escapeHTML(upWhen(item.at))}</time>
    </div>
    <div class="up-more"><div class="up-more-in">
      <h3 class="up-title">${escapeHTML(item.name)}</h3>
      ${chips.trim() ? `<div class="up-chips">${chips}</div>` : ''}
      ${body}
      ${controls ? `<div class="up-controls">${controls}</div>` : ''}
    </div></div>
  </li>`;
}
function renderUpcoming() {
  const host = $('#upcoming-list');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const { soon, past } = upcomingSplit(upcomingItems());
  const pastOpen = Boolean(state.upPastOpen);
  // Until both routes have answered, an empty list is not yet "nothing".
  const known = Boolean(state.followups) && Boolean(state.schedulesFetched);
  host.innerHTML = `${soon.length ? `<ul class="up-list">${soon.map(upcomingRowHTML).join('')}</ul>` : known ? '<p class="empty-line">Nothing scheduled.</p>' : ''}${past.length ? `<section class="up-past${pastOpen ? ' is-open' : ''}">
      <button class="up-past-head" type="button" data-up-past aria-expanded="${pastOpen}"><span>Finished and cancelled</span>${icon('chev')}</button>
      <div class="up-more"><div class="up-more-in"><ul class="up-list">${past.slice(0, 40).map(upcomingRowHTML).join('')}</ul></div></div>
    </section>` : ''}`;
}
document.addEventListener('click', event => {
  const past = event.target.closest('[data-up-past]');
  if (past) {
    state.upPastOpen = !state.upPastOpen;
    past.closest('.up-past').classList.toggle('is-open', state.upPastOpen);
    past.setAttribute('aria-expanded', String(state.upPastOpen));
    return;
  }
  const head = event.target.closest('.up-head');
  if (!head || event.target.closest('a, button, input, select, textarea')) return;
  const row = head.closest('.up-row');
  if (!state.upOpen) state.upOpen = new Set();
  const open = !row.classList.contains('is-open');
  row.classList.toggle('is-open', open);
  head.setAttribute('aria-expanded', String(open));
  if (open) state.upOpen.add(row.dataset.upKey); else state.upOpen.delete(row.dataset.upKey);
});
document.addEventListener('keydown', event => {
  if (!event.target.matches?.('.up-head') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  event.target.click();
});

// Updates only the relative "in 3 h 20 m" text on a timer, without re-rendering the
// whole list (which would collapse any open run-history <details>).
function tickScheduleClocks() {
  $$('[data-next-run-rel]').forEach(node => {
    const base = Number(node.dataset.nextRunRel);
    const fetchedAt = Number(node.dataset.nextRunFetched);
    if (!Number.isFinite(base) || !Number.isFinite(fetchedAt)) { node.textContent = ''; return; }
    const elapsed = (Date.now() - fetchedAt) / 1000;
    node.textContent = `(${relativeFromSeconds(base - elapsed)})`;
  });
}
setInterval(tickScheduleClocks, 30000);

async function refreshSchedules({ throwOnError = false } = {}) {
  try {
    const payload = await api('/schedules');
    state.schedules = payload.schedules || [];
    state.schedulesFetched = true;
    state.scheduleKinds = payload.cadence_kinds || [];
    state.capabilityOptions = payload.capability_options || [];
    loadCapabilityGrouping().catch(() => {});
    state.reportOptions = payload.report_options || [];
    state.weekdayOptions = payload.weekdays || [];
    renderSchedules();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Schedules not refreshed: ${error.message}`, 'error');
  }
}

const GROUP_MODE_OPTIONS = [
  { value: 'natural', label: 'Natural' },
  { value: 'mention', label: 'Mention only' },
  { value: 'silent', label: 'Silent' },
];

function groupMemberHTML(m) {
  const name = m.person_id
    ? `<a class="group-member-name" href="${VIEW_PATHS.people}" data-route="people" data-open-person="${escapeHTML(m.person_id)}">${escapeHTML(m.name)}</a>`
    : `<span class="group-member-name">${escapeHTML(m.name)}</span>`;
  const handle = m.person_id && m.handle && formatHandle(m.handle) !== m.name ? `<span class="row-meta">${escapeHTML(formatHandle(m.handle))}</span>` : '';
  const me = m.is_blatbot ? '<span class="pill tone-accent">Blatbot</span>' : '';
  return `<li class="group-member">${avatar(m.name)}${name}${handle}${me}</li>`;
}
// A phone number the way a person reads it; the API already formats unmatched members.
function formatHandle(handle) {
  const digits = String(handle || '').replace(/\D/g, '');
  return String(handle).startsWith('+1') && digits.length === 11 ? `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}` : String(handle || '');
}

function renderGroups() {
  const host = $('#groups-list');
  host.setAttribute('aria-busy', 'false');
  const badge = $('#groups-badge'); if (badge) badge.textContent = state.groups.length;
  if (!state.groups.length) {
    host.innerHTML = '<div class="card"><p class="empty-line">No group chats yet.</p></div>';
    return;
  }
  host.innerHTML = state.groups.map(g => {
    const open = state.openGroups.has(g.chat_id);
    const count = g.member_count ?? (g.members || []).length;
    return `<article class="card group-card group-row${open ? ' is-open' : ''}" data-chat-id="${escapeHTML(g.chat_id)}">
    <header class="title-bar group-row-head" data-group-toggle>${avatar(g.title, 'group')}<h2 class="group-row-title">${escapeHTML(g.title)}</h2>${channelMark(g.channel)}</header>
    <div class="card-body">
      <span class="tag-line at-hover"><button type="button" class="pill group-members-toggle" data-group-toggle aria-expanded="${open}" aria-controls="members-${escapeHTML(g.chat_id)}">${count} member${count === 1 ? '' : 's'}<span class="group-chevron" aria-hidden="true"></span></button>${g.updated_at ? `<span class="pill">${escapeHTML(relTime(g.updated_at))}</span>` : ''}</span>
      <label class="group-row-mode at-hover">
        <span class="visually-hidden">Reply mode for ${escapeHTML(g.title)}</span>
        <select data-group-mode aria-label="Reply mode for ${escapeHTML(g.title)}">${GROUP_MODE_OPTIONS.map(o => `<option value="${o.value}" ${o.value === g.response_mode ? 'selected' : ''}>${o.label}</option>`).join('')}</select>
      </label>
      <span class="group-row-save-state pill" role="status" hidden></span>
    </div>
    ${open ? `<ul class="group-members" id="members-${escapeHTML(g.chat_id)}">${(g.members || []).map(groupMemberHTML).join('') || '<li class="empty-line">No members seen yet.</li>'}</ul>` : ''}
  </article>`;
  }).join('');
}

async function saveGroupMode(chatId, mode) {
  const row = $(`.group-row[data-chat-id="${CSS.escape(chatId)}"]`);
  const status = row ? $('.group-row-save-state', row) : null;
  if (status) { status.hidden = false; status.textContent = 'Saving'; }
  try {
    const result = await post('/groups/mode', { chat_id: chatId, response_mode: mode });
    state.groups = result.groups || state.groups;
    if (status) status.textContent = 'Saved';
    showNotice('Group chat mode saved.');
  } catch (error) {
    if (status) status.textContent = error.message;
    showNotice(`Mode not saved: ${error.message}`, 'error', 8000);
    renderGroups();
  }
}

async function refreshGroups({ throwOnError = false } = {}) {
  try {
    const payload = await api('/groups');
    state.groups = payload.groups || [];
    renderGroups();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Group chats not refreshed: ${error.message}`, 'error');
  }
}

async function loadScheduleHistory(id) {
  try {
    const payload = await api(`/schedules/${encodeURIComponent(id)}/runs`);
    state.scheduleHistory.set(id, payload.runs || []);
  } catch (error) {
    state.scheduleHistory.set(id, []);
    showNotice(`History not loaded: ${error.message}`, 'error');
  }
  renderSchedules();
}

function cadenceFieldsHTML(kind) {
  if (kind === 'once') return '<label>Date and time<input type="datetime-local" name="cadence_at"></label>';
  if (kind === 'every') return `<label>Every<span class="cadence-every"><input type="number" min="1" name="cadence_every_value" value="1"><select name="cadence_every_unit"><option value="minutes">minutes</option><option value="hours">hours</option></select></span></label>`;
  // Separate field names per kind even where two kinds look identical ("daily" and
  // "weekdays" both ask for just a time): both fields exist in the DOM at once (only
  // hidden, not removed), so a shared name makes form.cadence_time ambiguous --
  // accessing .value on it then silently reads as empty instead of throwing.
  if (kind === 'daily') return '<label>Time<input type="time" name="cadence_daily_time"></label>';
  if (kind === 'weekdays') return '<label>Time<input type="time" name="cadence_weekdays_time"></label>';
  if (kind === 'weekly') return `<label>Day<select name="cadence_day">${state.weekdayOptions.map(w => `<option value="${escapeHTML(w.value)}">${escapeHTML(w.label)}</option>`).join('')}</select></label><label>Time<input type="time" name="cadence_weekly_time"></label>`;
  if (kind === 'cron') return '<label>Cron<input type="text" name="cadence_expr" placeholder="0 9 * * 1-5"></label>';
  return '';
}

function cadenceOptionsHTML(selectedKind) {
  return `<label>Frequency<select name="cadence_kind">${state.scheduleKinds.map(k => `<option value="${escapeHTML(k.kind)}" ${selectedKind === k.kind ? 'selected' : ''}>${escapeHTML(k.label)}</option>`).join('')}</select></label>`
    + state.scheduleKinds.map(k => `<div class="cadence-fields" data-cadence-fields="${escapeHTML(k.kind)}" ${selectedKind === k.kind ? '' : 'hidden'}>${cadenceFieldsHTML(k.kind)}</div>`).join('');
}

function renderCadenceOptions(selectedKind) {
  $('#schedule-cadence-options').innerHTML = cadenceOptionsHTML(selectedKind);
  $('#schedule-cadence-advanced').innerHTML = '';
  $('.cadence-advanced').hidden = true;
}

function fillCadenceFields(form, kind, cadence = {}) {
  if (!cadence) return;
  if (kind === 'once' && cadence.at) form.cadence_at.value = String(cadence.at).slice(0, 16);
  if (kind === 'every' && cadence.minutes != null) {
    const minutes = Number(cadence.minutes);
    if (minutes % 60 === 0 && minutes >= 60) { form.cadence_every_value.value = minutes / 60; form.cadence_every_unit.value = 'hours'; }
    else { form.cadence_every_value.value = minutes; form.cadence_every_unit.value = 'minutes'; }
  }
  if (kind === 'daily' && cadence.time) form.cadence_daily_time.value = cadence.time;
  if (kind === 'weekdays' && cadence.time) form.cadence_weekdays_time.value = cadence.time;
  if (kind === 'weekly') { if (cadence.day) form.cadence_day.value = cadence.day; if (cadence.time) form.cadence_weekly_time.value = cadence.time; }
  if (kind === 'cron' && cadence.expr) form.cadence_expr.value = cadence.expr;
}

function openScheduleEditor(schedule = null) {
  // Remembered so saveSchedule can tell whether the owner actually touched the
  // prompt or capabilities (which need a fresh yes) versus just cadence/report/
  // title/until (which the contract applies at once).
  state.editingSchedule = schedule || null;
  $('#schedule-dialog-title').textContent = schedule ? `Edit ${schedule.title}` : 'New schedule';
  $('#schedule-id').value = schedule?.id || '';
  $('#schedule-title').value = schedule?.title || '';
  $('#schedule-prompt').value = schedule?.prompt || '';
  renderCadenceOptions(schedule?.cadence_kind || state.scheduleKinds[0]?.kind || 'once');
  const form = $('#schedule-form');
  fillCadenceFields(form, schedule?.cadence_kind, schedule?.cadence);
  $('#schedule-report-options').innerHTML = `<label>Report<select name="report_every_time">${state.reportOptions.map((opt, index) => `<option value="${escapeHTML(opt.value)}" ${(schedule ? String(schedule.report_every_time) === String(opt.value) : index === 0) ? 'selected' : ''}>${escapeHTML(schedule && String(schedule.report_every_time) === String(opt.value) && schedule.report_text ? schedule.report_text : opt.label)}</option>`).join('')}</select></label>`;
  $('#schedule-until').value = schedule?.until ? new Date(Number(schedule.until) * 1000).toISOString().slice(0, 10) : '';
  const ticked = new Set((schedule?.capabilities || []).map(c => c.scope));
  // The grouping is read once (usually already, with the Timers page). Until it is here the section waits empty,
  // so the list never shows unsorted first; if it cannot be read, the list is drawn in one group.
  const grouped = state.scopesBreakdown?.length && state.rolesSummary?.systems;
  if (grouped) drawScheduleCapabilities(ticked); else $('#schedule-scopes').innerHTML = '';
  $('#schedule-dialog').showModal();
  if (!grouped) loadCapabilityGrouping().catch(() => false).then(() => { if ($('#schedule-dialog').open && !$('#schedule-scopes').children.length) drawScheduleCapabilities(ticked); });
}

// Capabilities sorted by the system each belongs to in the gateway's scope registry (static/capgroups.js).
function drawScheduleCapabilities(selected) {
  const groups = capabilityGroups(state.capabilityOptions, state.scopesBreakdown, state.rolesSummary?.systems);
  $('#schedule-scopes').innerHTML = capabilitiesHTML(groups, selected, escapeHTML);
}
async function loadCapabilityGrouping() {
  const have = state.scopesBreakdown?.length && state.rolesSummary?.systems;
  if (have) return false;
  const [breakdown, summary] = await Promise.all([state.scopesBreakdown?.length ? state.scopesBreakdown : api('/scopes/breakdown'),
    state.rolesSummary?.systems ? state.rolesSummary : api('/roles/summary')]);
  state.scopesBreakdown = breakdown || [];
  if (!state.rolesSummary?.systems) state.rolesSummary = summary;
  return true;
}

function cadencePayload(form) {
  const kind = form.cadence_kind.value;
  // The data contract's "at" is an ISO LOCAL datetime read in the schedule's own
  // timezone field, not a UTC instant -- the <input type=datetime-local> value is
  // already exactly that ("YYYY-MM-DDTHH:MM"), so send it as-is. Running it through
  // new Date(...).toISOString() would convert through the browser's own local zone
  // and tag it "Z" (UTC), shifting the time the owner actually picked.
  if (kind === 'once') return { at: form.cadence_at.value ? `${form.cadence_at.value}:00` : null };
  if (kind === 'every') {
    let minutes = Number(form.cadence_every_value.value || 0);
    if (form.cadence_every_unit.value === 'hours') minutes *= 60;
    return { minutes };
  }
  if (kind === 'daily') return { time: form.cadence_daily_time.value };
  if (kind === 'weekdays') return { time: form.cadence_weekdays_time.value };
  if (kind === 'weekly') return { day: form.cadence_day.value, time: form.cadence_weekly_time.value };
  if (kind === 'cron') return { expr: form.cadence_expr.value };
  return {};
}

async function saveSchedule(form) {
  const data = new FormData(form);
  const cadenceKind = data.get('cadence_kind');
  const reportValue = data.get('report_every_time');
  const prompt = data.get('prompt');
  // The ticked capabilities in the order the schedule API lists them, whatever order the groups draw them in.
  const scopes = inListOrder(data.getAll('capabilities'), state.capabilityOptions);
  const id = $('#schedule-id').value;
  const editing = state.editingSchedule;
  // On edit, the contract applies cadence/report/title/until at once but needs a
  // fresh yes for a prompt or capabilities change -- decided by whether the key is
  // even present in the request, not its value. Sending prompt/scopes unconditionally
  // (their current, often-unchanged, values) would ask for approval on every edit,
  // including a plain cadence change. Only include them when they actually differ,
  // or on create, where both are required regardless.
  const promptChanged = !editing || prompt !== editing.prompt;
  const scopesChanged = !editing || JSON.stringify([...scopes].sort()) !== JSON.stringify((editing.capabilities || []).map(c => c.scope).sort());
  const payload = {
    title: data.get('title'),
    cadence_kind: cadenceKind,
    cadence: cadencePayload(form),
    report_every_time: reportValue === 'true' ? true : reportValue === 'false' ? false : reportValue,
    // The data contract's `until` is epoch seconds (a number), not an ISO string.
    until: data.get('until') ? Math.floor(new Date(data.get('until')).getTime() / 1000) : null,
  };
  if (!id || promptChanged) payload.prompt = prompt;
  if (!id || scopesChanged) payload.scopes = scopes;
  if (id) payload.id = Number(id);
  setFormBusy(form, true);
  try {
    const result = await post(id ? '/schedules/edit' : '/schedules', payload);
    $('#schedule-dialog').close();
    // On create this is the full plain proposal paragraph (what it will do, when,
    // and whether it needs a yes) -- shown whole, with no auto-dismiss timeout so
    // it does not vanish before it is read.
    showNotice(result.message || 'Schedule saved.', 'info', 0);
    await refreshSchedules({ throwOnError: false });
  } catch (error) { showNotice(`Schedule not saved: ${error.message}`, 'error'); }
  finally { setFormBusy(form, false); }
}

// -- one-step repair dialog (ScheduleService.repair_plan/repair_apply) ------

state.repairPlan = null;

function renderRepairCadenceOptions(selectedKind) {
  $('#repair-cadence-options').innerHTML = cadenceOptionsHTML(selectedKind);
}

function renderRepairDialog() {
  const plan = state.repairPlan;
  if (!plan) return;
  $('#repair-sentence').textContent = plan.sentence;
  const timingFieldset = $('#repair-timing-fieldset');
  if (plan.timing) {
    // A timing the plan already recovered: shown prefilled, still editable with the
    // same "When" control the edit form uses, but not required -- it is already set.
    timingFieldset.hidden = false;
    renderRepairCadenceOptions(plan.timing.cadence_kind);
    fillCadenceFields($('#repair-form'), plan.timing.cadence_kind, plan.timing.cadence);
  } else {
    // No timing recovered from the old instructions: the owner must choose one.
    timingFieldset.hidden = false;
    renderRepairCadenceOptions(state.scheduleKinds[0]?.kind || 'every');
  }
  $('#repair-capabilities-block').innerHTML = (plan.add_capabilities || []).length
    ? `<fieldset><legend>New permission</legend>${plan.add_capabilities.map(c => `<span class="schedule-capability-chip">${escapeHTML(c.label)}</span>`).join('')}</fieldset>`
    : '';
  $('#repair-removals-block').innerHTML = (plan.prompt_changes || []).length
    ? `<fieldset><legend>Instructions to remove</legend>${plan.prompt_changes.map(c => `<p class="repair-removed">${escapeHTML(c.remove)}</p><p class="muted repair-removed-why">${escapeHTML(c.why)}</p>`).join('')}</fieldset>`
    : '';
  $('#repair-submit').textContent = (plan.add_capabilities || []).length || (plan.prompt_changes || []).length
    ? 'Apply and ask me to approve' : 'Apply and resume';
}

async function openRepairDialog(id) {
  try {
    const plan = await api(`/schedules/${encodeURIComponent(id)}/repair`);
    state.repairPlan = plan;
    $('#repair-id').value = id;
    renderRepairDialog();
    $('#repair-dialog').showModal();
  } catch (error) {
    showNotice(`Could not load the repair plan: ${error.message}`, 'error');
  }
}

async function saveRepair(form) {
  const id = Number($('#repair-id').value);
  const plan = state.repairPlan;
  const payload = { id };
  if (!plan?.timing) {
    payload.timing = { cadence_kind: form.cadence_kind.value, cadence: cadencePayload(form) };
  }
  setFormBusy(form, true);
  try {
    const result = await post('/schedules/repair', payload);
    $('#repair-dialog').close();
    showNotice(result.message || 'Repaired.', 'info', 0);
    await refreshSchedules({ throwOnError: false });
    await refreshHome({ throwOnError: false });
  } catch (error) { showNotice(`Could not repair it: ${error.message}`, 'error'); }
  finally { setFormBusy(form, false); }
}

async function scheduleAction(id, action) {
  state.scheduleErrors.delete(id);
  try {
    if (action === 'approve' || action === 'reject') {
      await post('/schedules/approve', { id: Number(id), approve: action === 'approve' });
    } else {
      await post('/schedules/action', { id: Number(id), action });
    }
    await refreshSchedules({ throwOnError: false });
  } catch (error) {
    if (error.status === 409) {
      state.scheduleErrors.set(id, error.message);
      renderSchedules();
    } else {
      showNotice(`Schedule not changed: ${error.message}`, 'error');
    }
  }
}

async function letItAddCapabilities(id) {
  const schedule = state.schedules.find(s => s.id === id);
  if (!schedule) return;
  const scopes = [...new Set([...(schedule.capabilities || []).map(c => c.scope), ...(schedule.missing_capabilities || []).map(c => c.scope)])];
  try {
    const result = await post('/schedules/edit', { id: Number(id), title: schedule.title, prompt: schedule.prompt, cadence_kind: schedule.cadence_kind, cadence: schedule.cadence, report_every_time: schedule.report_every_time, until: schedule.until || null, scopes });
    showNotice(result.message || 'Updated.');
    await refreshSchedules({ throwOnError: false });
  } catch (error) { showNotice(`Could not change capabilities: ${error.message}`, 'error'); }
}

const settingSaveTimers = new Map();

function isSeriousSetting(setting) {
  const description = `${setting.name} ${setting.label} ${setting.help}`.toLowerCase();
  return setting.kind === 'bool' && setting.group === 'Safety'
    && /outbound|send|message/.test(description) && /preview|review|approval|confirm|before|shown/.test(description);
}

function settingControl(setting) {
  const value = setting.value;
  if (setting.kind === 'bool') {
    return `<label class="setting-toggle f-switch"><input type="checkbox" data-setting-control data-setting-kind="bool" ${value ? 'checked' : ''}><span class="toggle-track" aria-hidden="true"><span></span></span><span>${value ? 'On' : 'Off'}</span></label>`;
  }
  if (setting.kind === 'number') {
    const bounds = `${setting.min == null ? '' : ` min="${escapeHTML(setting.min)}"`}${setting.max == null ? '' : ` max="${escapeHTML(setting.max)}"`} step="${escapeHTML(setting.step ?? 1)}"`;
    return `<div class="number-control f-range"><input type="range" data-setting-control data-setting-kind="number"${bounds} value="${escapeHTML(value)}" aria-label="${escapeHTML(setting.label)} slider"><input class="f-field" type="number" data-setting-control data-setting-kind="number"${bounds} value="${escapeHTML(value)}" aria-label="${escapeHTML(setting.label)} value"></div>`;
  }
  if (setting.kind === 'choice') {
    const words = CHOICE_WORDS[setting.name] || {};
    return `<select class="f-field" data-setting-control data-setting-kind="choice" aria-label="${escapeHTML(setting.label)}">${(setting.choices || []).map(choice => `<option value="${escapeHTML(choice)}" ${choice === value ? 'selected' : ''}>${escapeHTML(words[choice] || sentenceCase(choice))}</option>`).join('')}</select>`;
  }
  return `<textarea class="f-field" data-setting-control data-setting-kind="text" rows="1" aria-label="${escapeHTML(setting.label)}">${escapeHTML(value ?? '')}</textarea>`;
}

function renderSettings() {
  const host = $('#settings-list');
  host.setAttribute('aria-busy', 'false');
  if (!state.settings.length) {
    host.innerHTML = '<div class="empty-state">No settings are available.</div>';
    return;
  }
  const groups = state.settings.reduce((map, setting) => {
    const group = setting.group || 'Other';
    if (!map.has(group)) map.set(group, []);
    map.get(group).push(setting);
    return map;
  }, new Map());
  const SOURCE_WORDS = { console: 'Changed here', environment: 'Set on the server' };
  const rowHTML = setting => {
    const serious = isSeriousSetting(setting);
    const status = state.settingStatus[setting.name];
    const changed = setting.source === 'console' || setting.value !== setting.default;
    return `<div class="setting-row f-row${serious ? ' is-serious' : ''}" data-setting-name="${escapeHTML(setting.name)}">
        <div class="setting-copy">
          ${setting.help ? `<details class="setting-about f-fold"><summary class="setting-label" title="${escapeHTML(setting.name)}">${escapeHTML(setting.label)}${serious ? '<span class="tag tag-warn">Serious</span>' : ''}</summary><div class="f-fold-body"><p class="setting-help">${escapeHTML(setting.help)}</p></div></details>`
            : `<div class="setting-label" title="${escapeHTML(setting.name)}">${escapeHTML(setting.label)}${serious ? '<span class="tag tag-warn">Serious</span>' : ''}</div>`}
        </div>
        <div class="setting-value">
          ${settingControl(setting)}
          <div class="setting-meta">
            ${SOURCE_WORDS[setting.source] ? `<span class="pill f-chip${setting.source === 'console' ? ' tone-accent' : ''}">${SOURCE_WORDS[setting.source]}</span>` : ''}
            ${changed ? '<button class="button button-quiet button-small setting-reset f-quiet" type="button" data-reset-setting>Reset</button>' : ''}
            <span class="setting-save-state${status?.type === 'error' ? ' is-error' : ''}" role="status">${escapeHTML(status?.text || '')}</span>
          </div>
        </div>
      </div>`;
  };
  const GROUP_ICONS = { Speaking: 'groups', Safety: 'approvals', Memory: 'memory', Pages: 'pages', Schedules: 'schedule', Engine: 'runs', Models: 'runs' };
  const groupHTML = (prefix, entries) => entries.map(([group, settings], groupIndex) => `<section class="card settings-group" aria-labelledby="${prefix}-${groupIndex}">
    <header class="title-bar"><span class="tb-icon">${icon(GROUP_ICONS[group] || 'settings')}</span><h2 id="${prefix}-${groupIndex}">${escapeHTML(group)}</h2></header>
    <div class="settings-panel">${settings.map(rowHTML).join('')}</div>
  </section>`).join('');
  const split = advanced => [...groups.entries()].map(([group, settings]) => [group, settings.filter(setting => ADVANCED_SETTINGS.has(setting.name) === advanced)]).filter(([, settings]) => settings.length);
  host.innerHTML = groupHTML('settings-group', split(false))
    + `<details class="advanced-settings card"${state.advancedOpen ? ' open' : ''}><summary class="title-bar"><span class="tb-icon">${icon('auto')}</span><h2>Advanced</h2></summary><div class="advanced-body">
      ${groupHTML('settings-advanced', split(true))}
      <p class="advanced-link"><a class="button button-secondary button-small" href="${VIEW_PATHS.scopes}" data-route="scopes">Every permission</a></p>
    </div></details>`;
  $('.advanced-settings', host)?.addEventListener('toggle', event => { state.advancedOpen = event.target.open; });
  $$('textarea[data-setting-control]', host).forEach(growSettingTextarea);
}

function growSettingTextarea(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = `${textarea.scrollHeight + 2}px`;
}

function scheduleSettingSave(setting, value, delay) {
  clearTimeout(settingSaveTimers.get(setting.name));
  state.settingStatus[setting.name] = { type: 'saving', text: 'Saving…' };
  const row = $(`[data-setting-name="${CSS.escape(setting.name)}"]`);
  const status = $('.setting-save-state', row);
  if (status) { status.textContent = 'Saving…'; status.classList.remove('is-error'); }
  settingSaveTimers.set(setting.name, setTimeout(() => saveSetting(setting, value), delay));
}

async function saveSetting(setting, value) {
  clearTimeout(settingSaveTimers.get(setting.name));
  settingSaveTimers.delete(setting.name);
  try {
    const result = await post('/settings', { name: setting.name, value });
    state.settings = result.settings || state.settings;
    state.settingStatus[setting.name] = { type: 'saved', text: 'Saved' };
    renderSettings();
    showNotice(`Saved ${setting.label}.`);
  } catch (error) {
    state.settingStatus[setting.name] = { type: 'error', text: error.message };
    renderSettings();
    showNotice(`${setting.label} not saved: ${error.message}`, 'error', 8000);
  }
}

async function refreshSettings({ throwOnError = false } = {}) {
  try {
    state.settings = await api('/settings');
    renderSettings();
    renderAutoMode();
  }
  catch (error) {
    if (throwOnError) throw error;
    showNotice(`Settings not refreshed: ${error.message}`, 'error');
  }
}

// Every page that shows a status, and what makes it read again (the owner, 2026-12-21: "this stuff has to get
// CONSTANTLY UPDATED. if i approve a task, it has to read as approved."). ROUTE_EVENTS: each API route a status
// page reads, and the events told when a record behind it changes (the gateway's console/timerstate.py tells
// every request, schedule and follow-up change; proofs tell their own). LIVE_PAGES: each page, and for each
// event the function that reads it again. connectEvents() wires exactly LIVE_PAGES, and
// tests/live-pages.test.mjs fails when a page reads a route without hearing that route's events.
const ROUTE_EVENTS = {
  '/overview': ['request.state_changed', 'schedules.changed'],
  '/requests': ['request.state_changed'],
  '/approvals/ledger': ['request.state_changed'],
  '/proofs/open': ['proof.changed'],
  '/tasks': ['request.state_changed'],
  '/schedules': ['schedules.changed'],
  '/followups': ['followups.changed', 'request.state_changed'],
  '/inbox': ['request.state_changed', 'inbox.changed'],
  '/outbox': ['request.state_changed'],
  '/suggestions': ['request.state_changed'],
};
const LIVE_PAGES = {
  overview: { 'request.state_changed': 'refreshHome', 'schedules.changed': 'refreshHome' },
  approvals: { 'request.state_changed': 'refreshApprovals', 'schedules.changed': 'refreshApprovals', 'proof.changed': 'proofChanged' },
  inbox: { 'request.state_changed': 'refreshInbox', 'followups.changed': 'refreshInbox', 'inbox.changed': 'refreshInbox', 'schedules.changed': 'refreshInbox' },
  runs: { 'request.state_changed': 'refreshActivity' },
  outbox: { 'request.state_changed': 'refreshMessages', 'followups.changed': 'refreshMessages', 'inbox.changed': 'refreshMessages' },
  timers: { 'schedules.changed': 'refreshSchedules', 'followups.changed': 'refreshFollowups', 'request.state_changed': 'refreshFollowups' },
};
// A burst of changes (a run moving through its states) reads each page once, a quarter second after the last.
const liveTimers = new Map();
function wireLivePages(source) {
  const read = { refreshHome, refreshApprovals, refreshActivity, refreshMessages, refreshSchedules, refreshFollowups, refreshInbox, proofChanged };
  for (const [page, on] of Object.entries(LIVE_PAGES)) {
    for (const [event, name] of Object.entries(on)) {
      source.addEventListener(event, () => {
        const key = `${page} ${name}`;
        clearTimeout(liveTimers.get(key));
        liveTimers.set(key, setTimeout(() => {
          liveTimers.delete(key);
          if (page === 'overview') invalidateHome();
          else if (name === 'proofChanged') proofChanged();      // it keeps a box he is typing in
          else invalidateView(page, () => read[name]());
        }, 250));
      });
    }
  }
}

function connectEvents() {
  clearTimeout(state.reconnectTimer);
  state.eventSource?.close();
  setStreamState('connecting');
  const source = new EventSource(EVENTS_URL);
  state.eventSource = source;
  source.onopen = () => { state.reconnectAttempt = 0; setStreamState('live'); };
  source.addEventListener('ping', () => setStreamState('live'));
  source.addEventListener('request.created', handleRequestEvent);
  source.addEventListener('request.state_changed', handleRequestEvent);
  source.addEventListener('permissions.changed', () => {
    invalidateView('permissions', refreshRoles);
    invalidateView('people', () => refreshPeople({external:true}));
    invalidateView('scopes', refreshScopesBreakdown);
    invalidateHome();
  });
  source.addEventListener('people.synced', () => {
    invalidateView('people', () => refreshPeople({external:true}));
    invalidateHome();
  });
  source.addEventListener('people.changed', handlePeopleEvent);
  source.addEventListener('health.changed', () => { invalidateView('settings', refreshHealth); invalidateView('inbox', refreshMessages); invalidateView('outbox', refreshMessages); invalidateHome(); });
  source.addEventListener('settings.changed', () => { invalidateView('settings', refreshSettings); invalidateView('permissions', refreshSettings); });
  source.addEventListener('request.state_changed', () => prepared.invalidate());
  source.addEventListener('learned.changed', () => prepared.invalidate());
  source.addEventListener('request.state_changed', () => goalsView.invalidate());
  // A suggestion answered anywhere, or one an arriving item brought, is read again on the Suggested page.
  for (const kind of ['request.state_changed', 'requests.changed', 'request.created', 'todo.changed']) source.addEventListener(kind, () => todoView.onEvent());
  // A goal that changed (a step started or ended, a press carried out) reaches the to-do log's event too.
  source.addEventListener('todo.changed', () => goalsView.invalidate());
  source.addEventListener('settings.changed', () => prepared.invalidate());
  wireLivePages(source);
  inboxListen(source);
  source.onerror = async () => {
    source.close();
    if (state.eventSource !== source) return;
    setStreamState('offline');
    Object.keys(VIEW_PATHS).forEach(view => { state.invalidated[view] = true; });
    await loadSnapshot({ quiet: true });
    const delay = Math.min(30000, 1000 * (2 ** state.reconnectAttempt++)) + Math.floor(Math.random() * 500);
    state.reconnectTimer = setTimeout(connectEvents, delay);
  };
}

function invalidateView(view, refresh) {
  state.invalidated[view] = true;
  if (state.activeView === view) refresh();
}

function invalidateHome() {
  invalidateView('overview', refreshHome);
  duet.invalidate();
}

// The pages a request change re-reads are in LIVE_PAGES; this keeps the chat shell and the waiting count.
function handleRequestEvent() {
  duet.invalidate();
  if (state.activeView !== 'overview') refreshWaitingCount().catch(error => showNotice(`Waiting count not refreshed: ${error.message}`, 'error'));
}

function setStreamState(streamState) {
  state.streamState = streamState;
  const dot = $('#stream-dot');
  dot.className = `stream-dot${streamState === 'live' ? ' is-live' : streamState === 'connecting' ? ' is-connecting' : ''}`;
  const duetDot = $('#duet-stream-dot'); if (duetDot) duetDot.className = dot.className;
  $('#stream-pill').className = `pill pill-${streamState === 'live' ? 'live' : streamState === 'connecting' ? 'connecting' : 'offline'}`;
  $('#stream-label').textContent = sentenceCase(streamState);
}

function applyRoute({ replaceUnknown = false } = {}) {
  const hashTarget = oldHashTarget();
  if (hashTarget) history.replaceState(null, '', hashTarget);
  const route = routeFromPath();
  if (route.redirect) history.replaceState(null, '', route.redirect + location.search);
  else if (route.unknown && replaceUnknown) history.replaceState(null, '', VIEW_PATHS.everything);
  state.activeView = route.view;
  state.taskId = route.taskId;
  // Runs opens on one of its filters when the address names it (?show=done): the Overview's chips lead there.
  const show = new URLSearchParams(location.search).get('show');
  if (route.view === 'runs' && ['all', 'waiting', 'running', 'done', 'failed'].includes(show)) state.activityFilter = show;
  state.channelKey = route.channelKey || '';
  state.workstreamKey = route.workstreamKey || '';
  state.todoKey = route.todoKey || '';
  state.sessionId = route.sessionId || '';
  state.cardId = route.cardId || '';
  const inShell = CHAT_VIEWS.has(route.view) || (SHELL_PAGES.has(route.view) && new URLSearchParams(location.search).get('mode') !== 'console');
  document.body.dataset.side = inShell ? 'main' : 'settings';
  if (inShell) state.lastMainPath = location.pathname;
  $$('[data-view]').forEach(section => { section.hidden = section.dataset.view !== route.view; });
  const menuView = NAV_PARENT[route.view] || route.view;
  $$('nav [data-route]:not([data-channel-key]):not([data-session-id]):not([data-ws-key]):not([data-todo-ws])').forEach(link => {
    if (link.dataset.route === menuView) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  applyNavFolds();
  duet.onRoute();
  // On a phone the console's sections are one sideways strip: keep the current one in sight.
  const currentLink = $('.main-nav a[aria-current="page"]');
  const strip = currentLink?.closest('.main-nav');
  if (currentLink && strip && strip.scrollWidth > strip.clientWidth + 1) {
    const box = currentLink.getBoundingClientRect(), stripBox = strip.getBoundingClientRect();
    strip.scrollTo({ left: strip.scrollLeft + box.left - stripBox.left - (stripBox.width - box.width) / 2, behavior: 'smooth' });
  }
  $$('.tabs [data-route]').forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.route === route.view)));
  document.title = `${VIEW_TITLES[route.view] || 'Console'} · ${BOT_TITLE}`;
  const taskDialog = $('#task-dialog');
  if (!route.taskId && taskDialog.open) taskDialog.close();
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (route.view === 'channel' || route.view === 'workstream' || route.view === 'session' || route.view === 'todo' || route.view === 'card') state.invalidated[route.view] = true;
  loadView(route.view);
  openFromAddress(route.view);
}

function navigate(path, { replace = false, shell = false } = {}) {
  const inConsole = !shell && document.body.dataset.side === 'settings';
  const bare = path.replace(/\/+$/, '');
  if (inConsole && (bare === VIEW_PATHS.approvals || bare === VIEW_PATHS.goals)) path = `${bare}?mode=console`;
  history[replace ? 'replaceState' : 'pushState'](null, '', withBot(path));
  applyRoute();
  const heading = $(`[data-view="${state.activeView}"] h1`);
  if (heading && !$('dialog[open]')) {
    heading.tabIndex = -1;
    heading.classList.toggle('quiet-focus', !state.lastInputKeyboard);
    heading.addEventListener('blur', () => heading.classList.remove('quiet-focus'), { once: true });
    heading.focus({ preventScroll: true });
  }
}

function moveWaiting(direction) {
  const waiting = pendingRequests();
  if (!waiting.length) return;
  state.selectedWaiting = (state.selectedWaiting + direction + waiting.length) % waiting.length;
  renderApprovals();
  const selected = $(`#approvals [data-waiting-index="${state.selectedWaiting}"]`);
  selected?.focus({ preventScroll: true });
  selected?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function isTypingTarget(target) {
  return target.matches('input, textarea, select, [contenteditable="true"]');
}

document.addEventListener('click', event => {
  const openPerson = event.target.closest('a[data-open-person]');
  if (openPerson && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    state.selectedPerson = openPerson.dataset.openPerson; state.personDirty = false;
    event.preventDefault();
    navigate(openPerson.pathname);
    if (state.loaded.people) { renderPeople(); renderPersonEditor(); }
    return;
  }
  const groupToggle = event.target.closest('[data-group-toggle]');
  if (groupToggle && !event.target.closest('select, a')) {
    const chatId = groupToggle.closest('[data-chat-id]').dataset.chatId;
    if (state.openGroups.has(chatId)) state.openGroups.delete(chatId); else state.openGroups.add(chatId);
    renderGroups();
    $(`.group-row[data-chat-id="${CSS.escape(chatId)}"] .group-members-toggle`)?.focus({ preventScroll: true });
    return;
  }
  const routeLink = event.target.closest('a[data-route]');
  if (routeLink && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    // In the chat shell only the gear leaves for the console as it was.
    if (routeLink.closest('.topbar .identity')) { navigate(state.lastMainPath || VIEW_PATHS.everything, { shell: true }); return; }
    if (document.body.dataset.side === 'main' && !SHELL_ROUTES.has(routeLink.dataset.route) && !routeLink.closest('.side-foot')) return;
    // a link may carry what to open on its page (?tool= opens one tool in Settings)
    const to = new URL(routeLink.getAttribute('href'), location.href);
    navigate(to.pathname + (to.searchParams.has('tool') ? `?tool=${encodeURIComponent(to.searchParams.get('tool'))}` : ''));
    return;
  }
  const waitingCard = event.target.closest('[data-waiting-index]');
  if (waitingCard) {
    state.selectedWaiting = Number(waitingCard.dataset.waitingIndex);
    $$('#approvals [data-waiting-index]').forEach((card, index) => card.classList.toggle('is-selected', index === state.selectedWaiting));
  }
  const decisionButton = event.target.closest('[data-decision]');
  if (decisionButton) {
    const card = decisionButton.closest('[data-request-id]');
    decide(card.dataset.requestId, decisionButton.dataset.decision, card.querySelector('textarea')?.value, card);
  }
  const choiceButton = event.target.closest('[data-card-choice], [data-card-answer]');
  if (choiceButton) {
    const card = choiceButton.closest('[data-request-id]');
    if (choiceButton.dataset.cardChoice) decide(card.dataset.requestId, choiceButton.dataset.cardChoice, '', card);
    else decide(card.dataset.requestId, 'answer', '', card, { answer: Number(choiceButton.dataset.cardAnswer) });
  }
  const moreButton = event.target.closest('[data-card-more]');
  if (moreButton) approvalCards.toggleFold(moreButton);
  const editButton = event.target.closest('[data-show-edit]');
  if (editButton) {
    const note = editButton.closest('[data-request-id]').querySelector('.decision-note');
    note.hidden = !note.hidden;
    editButton.setAttribute('aria-expanded', String(!note.hidden));
    // On a card, the button that opened the box closes it while it is open: one button sends (approvalcard.js).
    if (editButton.closest('.acard')) {
      editButton.dataset.label = editButton.dataset.label || editButton.textContent;
      editButton.textContent = note.hidden ? editButton.dataset.label : 'Cancel';
    }
    if (!note.hidden) $('textarea', note).focus();
  }
  const personButton = event.target.closest('[data-person-key]');
  if (personButton) { state.selectedPerson = personButton.dataset.personKey; state.personDirty = false; renderPeople(); renderPersonEditor(); if (matchMedia('(max-width: 760px)').matches) window.scrollTo({ top: 0 }); $('[data-person-back]')?.focus({ preventScroll: true }); }
  const toggleRole = event.target.closest('[data-toggle-role]');
  if (toggleRole) {
    const name = toggleRole.closest('[data-role-name]').dataset.roleName;
    if (state.roleOpen.has(name)) state.roleOpen.delete(name); else state.roleOpen.add(name);
    renderRolesPage();
  }
  const unbindChatButton = event.target.closest('[data-unbind-role-chat]');
  if (unbindChatButton) bindRoleChat(unbindChatButton.closest('[data-role-name]').dataset.roleName, unbindChatButton.dataset.unbindRoleChat, false);
  const removeRoleMemberButton = event.target.closest('[data-remove-role-member]');
  if (removeRoleMemberButton) removeRoleMemberByPerson(removeRoleMemberButton.closest('[data-role-name]').dataset.roleName, removeRoleMemberButton.dataset.removeRoleMember);
  const removePersonRoleButton = event.target.closest('[data-remove-person-role]');
  if (removePersonRoleButton) setPersonRole(state.selectedPerson, removePersonRoleButton.dataset.removePersonRole, false);
  const deleteRolePreviewButton = event.target.closest('[data-delete-role-preview]');
  if (deleteRolePreviewButton) showRoleDeletePreview(deleteRolePreviewButton.closest('[data-role-name]').dataset.roleName);
  const confirmDeleteRoleButton = event.target.closest('[data-confirm-delete-role]');
  if (confirmDeleteRoleButton) confirmDeleteRole(confirmDeleteRoleButton.dataset.confirmDeleteRole);
  const cancelDeleteRoleButton = event.target.closest('[data-cancel-delete-role]');
  if (cancelDeleteRoleButton) hideRoleDeletePreview(cancelDeleteRoleButton.closest('[data-role-name]').dataset.roleName);
  const taskButton = event.target.closest('[data-task-id]');
  if (taskButton) state.taskFacts = { id: String(taskButton.dataset.taskId), html: restFactsHTML(taskButton) };
  if (taskButton) navigate(`${VIEW_PATHS.runs}/${encodeURIComponent(taskButton.dataset.taskId)}`);
  const scheduleActionButton = event.target.closest('[data-schedule-action]');
  if (scheduleActionButton) {
    const id = Number(scheduleActionButton.closest('[data-schedule-id]').dataset.scheduleId);
    if (scheduleActionButton.dataset.scheduleAction === 'edit') openScheduleEditor(state.schedules.find(schedule => schedule.id === id));
    else if (scheduleActionButton.dataset.scheduleAction === 'repair') openRepairDialog(id);
    else scheduleAction(id, scheduleActionButton.dataset.scheduleAction);
  }
  const letItButton = event.target.closest('[data-schedule-let-it]');
  if (letItButton) {
    const id = Number(letItButton.closest('[data-schedule-id]').dataset.scheduleId);
    letItAddCapabilities(id);
  }
  const runRow = event.target.closest('.schedule-run-row');
  if (runRow) {
    const runId = runRow.dataset.runId;
    const scheduleId = Number(runRow.closest('[data-schedule-id]').dataset.scheduleId);
    const detail = runRow.parentElement.querySelector(`[data-run-detail="${runId}"]`);
    if (detail) {
      detail.hidden = !detail.hidden;
      if (!detail.hidden) {
        const run = (state.scheduleHistory.get(scheduleId) || []).find(r => String(r.id) === runId);
        detail.querySelector('.schedule-run-full').textContent = `${run?.final_status || ''}${run?.note ? `\n\nNOTE: ${run.note}` : ''}`;
      }
    }
  }
  const closeButton = event.target.closest('[data-close-dialog]');
  if (closeButton) $(`#${closeButton.dataset.closeDialog}`).close();
  if (event.target.closest('[data-open-shortcuts]')) $('#shortcuts-dialog').showModal();
  const homeActionButton = event.target.closest('[data-home-action]');
  if (homeActionButton) {
    homeActionButton.disabled = true;
    homeAction(JSON.parse(homeActionButton.dataset.homeAction)).finally(() => { homeActionButton.disabled = false; });
  }
  const resetSetting = event.target.closest('[data-reset-setting]');
  if (resetSetting) {
    const setting = state.settings.find(item => item.name === resetSetting.closest('[data-setting-name]').dataset.settingName);
    if (setting) saveSetting(setting, null);
  }
});

document.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'person-form') savePerson(event.target);
  if (event.target.id === 'schedule-form') saveSchedule(event.target);
  if (event.target.id === 'repair-form') saveRepair(event.target);
  if (event.target.id === 'new-role-form') {
    const input = event.target.querySelector('[name="name"]');
    createRole(input.value);
    event.target.reset();
  }
});

document.addEventListener('focusout', event => {
  if (event.target.matches('[data-role-name-input]')) {
    renameRole(event.target.dataset.originalName, event.target.value);
  }
});

document.addEventListener('keydown', event => {
  if (event.target.matches('[data-role-name-input]') && event.key === 'Enter') {
    event.preventDefault();
    event.target.blur();
  }
});

document.addEventListener('change', event => {
  const levelSelect = event.target.closest('[data-role-level]');
  if (levelSelect) {
    setRoleLevel(levelSelect.closest('[data-role-name]').dataset.roleName, levelSelect.dataset.system, levelSelect.value);
    return;
  }
  const sendToggle = event.target.closest('[data-role-send]');
  if (sendToggle) {
    setRoleSend(sendToggle.closest('[data-role-name]').dataset.roleName, sendToggle.dataset.system, sendToggle.checked);
    return;
  }
  const memoryLevel = event.target.closest('[data-role-memory-level]');
  if (memoryLevel) {
    setRoleMemoryLevel(memoryLevel.closest('[data-role-name]').dataset.roleName, memoryLevel.value);
    return;
  }
  const notesLevel = event.target.closest('[data-role-notes-level]');
  if (notesLevel) {
    setRoleNotesLevel(notesLevel.closest('[data-role-name]').dataset.roleName, notesLevel.value);
    return;
  }
  const notesFolder = event.target.closest('[data-role-note-folder]');
  if (notesFolder) {
    setRoleNotesFolders(notesFolder.closest('[data-role-name]').dataset.roleName);
    return;
  }
  const bindChatSelect = event.target.closest('[data-bind-role-chat]');
  if (bindChatSelect) {
    const chat = bindChatSelect.value;
    bindChatSelect.value = '';
    bindRoleChat(bindChatSelect.closest('[data-role-name]').dataset.roleName, chat, true);
    return;
  }
  const addMemberSelect = event.target.closest('[data-add-role-member]');
  if (addMemberSelect) {
    const name = addMemberSelect.closest('[data-role-name]').dataset.roleName;
    const personId = addMemberSelect.value;
    addMemberSelect.value = '';
    addRoleMemberByPerson(name, personId);
    return;
  }
  const addPersonRole = event.target.closest('[data-add-person-role]');
  if (addPersonRole) {
    const roleName = addPersonRole.value;
    addPersonRole.value = '';
    if (roleName && state.selectedPerson) setPersonRole(state.selectedPerson, roleName, true);
  }
});

document.addEventListener('change', event => {
  if (event.target.matches('[data-group-mode]')) {
    const row = event.target.closest('[data-chat-id]');
    if (row) saveGroupMode(row.dataset.chatId, event.target.value);
    return;
  }
  if (event.target.matches('[data-setting-control]')) {
    const row = event.target.closest('[data-setting-name]');
    const setting = state.settings.find(item => item.name === row.dataset.settingName);
    if (!setting) return;
    if (setting.kind === 'number' || setting.kind === 'text') return;
    const value = setting.kind === 'bool' ? event.target.checked : setting.kind === 'number' ? Number(event.target.value) : event.target.value;
    if (isSeriousSetting(setting) && setting.value === true && value === false
      && !window.confirm('Turn this off? Outbound messages will be sent without being shown to you first.')) {
      event.target.checked = true;
      const label = event.target.closest('.setting-toggle')?.querySelector('span:last-child');
      if (label) label.textContent = 'On';
      return;
    }
    if (setting.kind === 'bool') event.target.closest('.setting-toggle').querySelector('span:last-child').textContent = value ? 'On' : 'Off';
    saveSetting(setting, value);
  }

});

document.addEventListener('input', event => {
  if (!event.target.matches('[data-setting-control]')) return;
  const row = event.target.closest('[data-setting-name]');
  const setting = state.settings.find(item => item.name === row.dataset.settingName);
  if (!setting) return;
  if (setting.kind === 'number') {
    $$('input', row).forEach(input => { if (input !== event.target) input.value = event.target.value; });
    scheduleSettingSave(setting, Number(event.target.value), 350);
  }
  if (setting.kind === 'text') {
    growSettingTextarea(event.target);
    scheduleSettingSave(setting, event.target.value, 600);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === '?' && !isTypingTarget(event.target)) { event.preventDefault(); $('#shortcuts-dialog').showModal(); return; }
  if (event.key === '/' && state.activeView === 'people' && !isTypingTarget(event.target)) { event.preventDefault(); $('#people-search').focus(); return; }
  if (isTypingTarget(event.target) || $('dialog[open]')) return;
  if (state.activeView !== 'approvals') return;
  if (event.key === 'j') { event.preventDefault(); moveWaiting(1); }
  if (event.key === 'k') { event.preventDefault(); moveWaiting(-1); }
  if ((event.key === 'y' || event.key === 'n') && pendingRequests().length) {
    event.preventDefault();
    const request = pendingRequests()[state.selectedWaiting];
    decide(request.id, event.key === 'y' ? 'yes' : 'no');
  }
});

$('#people-search').addEventListener('input',event => {state.search = event.target.value; renderPeople();});
$('#add-person').addEventListener('click',() => createPerson().catch(e => showNotice(e.message,'error')));
document.addEventListener('input',event => { if(event.target.closest('#person-form')) markPersonDirty(); });
document.addEventListener('change',event => {
  if(event.target.closest('#person-form')) markPersonDirty();
  if(event.target.matches('[data-contact-kind], #contact-add-form select')) {
    const row = event.target.closest('.person-contact'); $('input',row).placeholder = contactKind(event.target.value).hint;
  }
});
document.addEventListener('focusout',event => { if(event.target.matches('[data-contact-value], [data-contact-kind]')) updateContact(event.target.closest('.person-contact')); });
document.addEventListener('keydown',event => {
  if(state.activeView !== 'people') return;
  if((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); if($('#person-form')) savePerson($('#person-form')); }
  if(event.target.matches('[data-contact-value], [data-contact-kind]')) {
    const row = event.target.closest('.person-contact');
    if(event.key === 'Enter') {event.preventDefault(); updateContact(row);}
    if(event.key === 'Escape') {event.preventDefault(); const c = contactsOf(state.editorPerson).find(c => c.id === row.dataset.contactId); $('[data-contact-value]',row).value = c.raw_value || c.value; $('[data-contact-kind]',row).value = c.kind; $('.contact-status',row).textContent = ''; delete row.dataset.lastAttempt;}
  } else if(event.key === 'Escape' && state.personDirty) {event.preventDefault(); renderPersonEditor();}
});
document.addEventListener('submit',async event => {
  const form = event.target; if(!['contact-add-form','contact-move-form','person-merge-form'].includes(form.id)) return;
  event.preventDefault(); const data = new FormData(form), id = state.selectedPerson;
  try {
    if(form.id === 'contact-add-form') await immediatePeople('/people/contact/add',{person_id:id,kind:data.get('kind'),value:data.get('value')},e => (e.person_id === id && e.action === 'added') || e.action === 'conflict');
    if(form.id === 'contact-move-form') {const contact_id = data.get('contact_id'); await immediatePeople('/people/contact/move',{contact_id,person_id:data.get('person_id') || null},e => e.contact_id === contact_id && e.action === 'moved');}
    if(form.id === 'person-merge-form') { const keep_id = data.get('keep_id'); if(!keep_id) return; await peoplePost('/people/link',{keep_id,merge_id:id},e => e.merge_id === id && e.action === 'linked'); state.personDirty = false; state.selectedPerson = keep_id; await refreshPeople(); }
  } catch(error) { if(form.id === 'contact-add-form') showContactClash(form,error); else showNotice(error.message,'error'); }
});
document.addEventListener('click',async event => {
  const button = event.target.closest('button'); if(!button) return;
  const row = button.closest('[data-contact-id]'), contact_id = row?.dataset.contactId;
  try {
    if(button.matches('[data-list-mode]')) {
      const unassigned = button.dataset.listMode === 'unassigned'; $('.people-pane').dataset.mode = button.dataset.listMode;
      $$('[data-list-mode]').forEach(b => b.setAttribute('aria-pressed',String(b === button))); if(unassigned) $('#unassigned-block').open = true;
    }
    if(button.matches('[data-review-link],[data-review-dismiss]')) {
      const id = button.closest('[data-review-id]')?.dataset.reviewId; if(!id) return;
      const link = button.matches('[data-review-link]');
      const result = await peoplePost(link ? '/people/review/link' : '/people/review/dismiss', {id}, e => !link || e.action === 'linked' || e.action === 'added');
      if(link && result?.kept) state.selectedPerson = result.kept;
      await refreshPeople(); return;
    }
    if(button.matches('[data-discard-person],[data-reload-person]')) {state.personDirty = false; renderPersonEditor();}
    if(button.matches('[data-assign]')) await immediatePeople('/people/contact/move',{contact_id,person_id:state.selectedPerson},e => e.contact_id === contact_id && e.action === 'moved');
    if(button.matches('[data-new-contact-person]')) { const c = state.unassigned.find(c => c.id === contact_id); const id = await createPerson(c.raw_value || c.value); await immediatePeople('/people/contact/move',{contact_id,person_id:id},e => e.contact_id === contact_id && e.action === 'moved'); }
    if(button.matches('[data-remove-contact],[data-delete-unassigned]')) {
      if(button.matches('[data-delete-unassigned]') && !confirm('Delete this contact? It will reappear on the next sync if seen again.')) return;
      await immediatePeople('/people/contact/remove',{contact_id},e => e.contact_id === contact_id && e.action === 'removed');
    }
    if(button.matches('[data-clash-move]')) {const cid = button.dataset.clashMove; if(!cid) return showNotice('Refresh the page to find this contact.','error'); await immediatePeople('/people/contact/move',{contact_id:cid,person_id:state.selectedPerson},e => e.contact_id === cid && e.action === 'moved');}
    if(button.matches('[data-delete-person]')) { const id = state.selectedPerson; if(!confirm('Delete person? Their contacts become unassigned.')) return; await peoplePost('/people/remove',{id},e => e.id === id && e.action === 'deleted'); state.selectedPerson = null; state.personDirty = false; await refreshPeople(); }
  } catch(error) {showNotice(error.message,'error');}
});

$('#review-list')?.addEventListener('click', event => {
  if (event.target.closest('button')) return;
  const why = event.target.closest('[data-review-id]')?.querySelector('.review-why'); if (why) why.hidden = !why.hidden;
});
$('#sync-people')?.addEventListener('click', syncPeopleFromInkbox);
$('#add-schedule')?.addEventListener('click', () => openScheduleEditor());
// A plain toggle button rather than <details>/<summary>: re-rendering an already-open
// <details> on every unrelated card update risks re-firing its own native toggle
// event (open state re-asserted on the freshly parsed element), which would re-render
// again, forever. A button has no such feedback loop.
document.addEventListener('click', event => {
  const toggle = event.target.closest('[data-schedule-history]');
  if (!toggle) return;
  const id = Number(toggle.dataset.scheduleHistory);
  if (state.scheduleHistoryOpen.has(id)) {
    state.scheduleHistoryOpen.delete(id);
    renderSchedules();
  } else {
    state.scheduleHistoryOpen.add(id);
    if (!state.scheduleHistory.has(id)) loadScheduleHistory(id);
    else renderSchedules();
  }
});
document.addEventListener('change', event => {
  if (!event.target.matches('#schedule-form [name=cadence_kind], #repair-form [name=cadence_kind]')) return;
  $$('.cadence-fields', event.target.form).forEach(el => { el.hidden = el.dataset.cadenceFields !== event.target.value; });
});
$$('[data-activity-filter]').forEach(button => button.addEventListener('click', () => {
  state.activityFilter = button.dataset.activityFilter;
  state.activityLimit = 40;
  renderActivity();
}));
document.addEventListener('click', event => {
  if (!event.target.closest('[data-activity-more]')) return;
  state.activityLimit = (state.activityLimit || 40) + 40;
  renderActivity();
});
$('#retry-all').addEventListener('click', () => loadSnapshot());
$('#refresh-activity').addEventListener('click', () => refreshActivity());
$('#refresh-groups').addEventListener('click', () => refreshGroups());
$('#refresh-connections').addEventListener('click', () => refreshConnections());
$('#add-connection').addEventListener('click', () => toggleConnectionDrawer());
$('#refresh-health').addEventListener('click', () => { refreshHealth(); refreshSettings(); toolsView.refresh(); });
$('#refresh-messages').addEventListener('click', () => refreshMessages());
$('#refresh-inbox').addEventListener('click', () => refreshMessages());
$('#refresh-overview').addEventListener('click', () => refreshHome());
$('#refresh-approvals').addEventListener('click', () => refreshApprovals());
$('#refresh-memory').addEventListener('click', () => { brain.refresh(); access.refresh(); memgraph.refresh({ throwOnError: true }); dreams.refresh({ throwOnError: true }); refreshMemory(); });
$('#refresh-pages').addEventListener('click', () => refreshPages());
$('#refresh-proactive')?.addEventListener('click', () => prepared.refresh());
$('#refresh-goals')?.addEventListener('click', () => goalsView.refresh());
document.addEventListener('click', event => {
  const seg = event.target.closest('[data-seg]');
  if (!seg) return;
  const key = { 'Outbox status': 'outboxStatus' }[seg.dataset.seg];
  if (!key) return;
  state[key] = seg.dataset.value;
  renderOutbox();
});
$$('dialog').forEach(dialog => dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
}));
$('#task-dialog').addEventListener('close', () => {
  if (state.taskId) navigate(VIEW_PATHS.runs, { replace: true });
});
window.addEventListener('popstate', applyRoute);
document.addEventListener('keydown', () => { state.lastInputKeyboard = true; }, true);
document.addEventListener('pointerdown', () => { state.lastInputKeyboard = false; }, true);

await loadExtraRules();
applyRoute({ replaceUnknown: true });
duet.boot();
if (state.activeView !== 'overview') afterFirstView(() => refreshWaitingCount().catch(error => showNotice(`Waiting count not loaded: ${error.message}`, 'error')));
connectEvents();

// Blatbot's picture comes from the backend, which fetches it from its Inkbox identity.
document.querySelectorAll('.brand-avatar').forEach(img => {
  img.addEventListener('error', () => { img.hidden = true; img.closest('.brand-avatar-link')?.classList.add('no-photo'); }, { once: true });
  img.src = `${API}/avatar`;
});
// The tab icon. The default bot's comes from the page's own links (the console's server answers them from
// local files, so it never depends on the gateway being up); another bot chosen in the switcher shows its own
// picture from its own API.
if (SELECTED_BOT) document.querySelectorAll('#favicon, #touch-icon').forEach(link => { link.removeAttribute('type'); link.removeAttribute('sizes'); link.href = `${API}/avatar`; });
// The console's own rail names the one bot it is about: its picture on the Bot item.
document.querySelectorAll('.nav-bot-avatar').forEach(img => {
  img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'nav-bot-avatar is-mark', innerHTML: icon('system') })); }, { once: true });
  img.src = `${API}/avatar`;
});
document.querySelectorAll('.wordmark').forEach(el => { el.textContent = BOT_TITLE; });
// The rail's third group is named for the bot; its fold mark and dot stay beside the name.
{ const label = document.getElementById('nav-g-extra'); const text = label && [...label.childNodes].find(n => n.nodeType === 3); if (text) text.textContent = BOT_TITLE; }
// The tab icon is the same picture; the brand mark stays only if the picture fails to load.

// Card navigation is deliberately read-only. Nested controls retain their own actions.
function openCardDetail(title, text, facts = '') {
  $('#card-detail-facts').innerHTML = facts;
  $('#card-detail-title').textContent = title;
  $('#card-detail-body').textContent = text;
  $('#card-detail-dialog').showModal();
}
const cardSelector = '[data-request-detail], .role-row';
document.addEventListener('click', event => {
  if (event.target.closest('[data-person-back]')) {
    if (state.personDirty && !confirm('Discard unsaved changes?')) return;
    const selected = state.selectedPerson;
    state.selectedPerson = null;
    renderPeople(); renderPersonEditor();
    $(`[data-person-key="${CSS.escape(selected || '')}"]`)?.focus();
    return;
  }
  if (event.target.closest('[data-run-back]')) {
    const detail = event.target.closest('.schedule-run-detail');
    detail.hidden = true;
    detail.previousElementSibling.focus();
    return;
  }
  const card = event.target.closest(cardSelector);
  if (!card || event.target.closest('a, input, textarea, select, label, summary, .role-row-body') || (event.target.closest('button') && event.target.closest('button') !== card)) return;
  if (card.dataset.cardRoute) {
    navigate(VIEW_PATHS[card.dataset.cardRoute]);
  } else if (card.dataset.requestDetail) {
    const request = state.requests.find(r => String(r.id) === card.dataset.requestDetail);
    if (request) openCardDetail(clean(request.summary) || 'Run', [`#${request.id}, ${request.sender_name || request.sender || ''}, ${formatTime(request.created_at)}`, stateWord(request.state), request.outcome?.text, clean(request.original_message), clean(request.result)].filter(Boolean).join('\n\n'), restFactsHTML(card));
  } else if (card.matches('.schedule-card')) {
    card.querySelector('[data-schedule-history]').click();
  } else if (card.matches('.role-row')) {
    card.querySelector('[data-toggle-role]').click();
    $(`.role-row[data-role-name="${CSS.escape(card.dataset.roleName)}"]`)?.focus();
  } else {
    const title = card.querySelector('.group-row-title, .setting-label, dt, h3')?.textContent || 'Details';
    const control = card.querySelector('select, input, textarea');
    const value = control?.tagName === 'SELECT' ? control.selectedOptions[0]?.textContent : control?.type === 'checkbox' ? (control.checked ? 'On' : 'Off') : control?.value;
    openCardDetail(title, [card.innerText, value].filter(Boolean).join('\n\n'), restFactsHTML(card));
  }
});
document.addEventListener('keydown', event => {
  if (event.target.matches(cardSelector + ', .schedule-run-row') && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    event.target.click();
  }
});

// ---- Shared marks: icons, avatars, channel marks, pills, small charts ----------------------
// Declared as functions (hoisted) so the first route, which runs above, can use them.
function pl(n, one, many = `${one}s`) {
  const value = Number(n);
  const shown = Number.isFinite(value) ? value.toLocaleString() : String(n ?? '');
  return `${shown} ${value === 1 ? one : many}`;
}
function icon(name) { return `<svg class="ic" aria-hidden="true"><use href="#i-${escapeHTML(name)}"/></svg>`; }
// Sources and connections are shown as generic line icons chosen by what they are, never as brand logos
// (the rules live in iconrules.js; a machine can add its own).

// A person is drawn as a neutral person mark and a group as a neutral group mark: never initials.
function avatar(name, size = '') {
  const group = String(size).split(' ').includes('group');
  return `<span class="avatar${size ? ` ${size}` : ''}" aria-hidden="true">${icon(group ? 'groups' : 'user')}</span>`;
}
function channelMark(surface) {
  const key = String(surface || '').toLowerCase();
  if (!key) return '';
  const marks = {
    // Generic line glyphs in one neutral tile: no service's logo or brand colour.
    telegram: ['telegram', 'Telegram', '<path d="M5 6.5h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-8l-4 3v-3H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z"/>'],
    imessage: ['imessage', 'iMessage', '<path d="M12 5.5c-4.4 0-8 2.8-8 6.3 0 1.9 1 3.6 2.7 4.8L6 19.5l3.4-1.6c.8.2 1.7.3 2.6.3 4.4 0 8-2.8 8-6.4S16.4 5.5 12 5.5z"/>'],
    sms: ['sms', 'Text message', '<path d="M5 6h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/>'],
    email: ['email', 'Email', '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4.5 7l7.5 6 7.5-6"/>'],
    phone: ['phone', 'Phone', '<path d="M7.5 4.5h2.6l1.3 3.6-1.8 1.1a9.5 9.5 0 0 0 5.2 5.2l1.1-1.8 3.6 1.3v2.6a1.8 1.8 0 0 1-1.8 1.8A14 14 0 0 1 5.7 6.3a1.8 1.8 0 0 1 1.8-1.8z"/>'],
  };
  const alias = { text: 'sms', voice: 'phone', 'text message': 'sms', mail: 'email' };
  const mark = marks[alias[key] || key];
  if (!mark) {
    const other = { schedule: 'schedule', timer: 'timers', web: 'pages', console: 'settings', a2a: 'runs', webhook: 'inbox' }[key] || 'groups';
    return `<span class="chan chan-other" title="${escapeHTML(surfaceWord(surface))}" aria-label="${escapeHTML(surfaceWord(surface))}">${icon(other)}</span>`;
  }
  return `<span class="chan chan-${mark[0]}" title="${mark[1]}" aria-label="${mark[1]}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${mark[2]}</svg></span>`;
}
function outcomePill(outcome) {
  if (!outcome || !outcome.text || outcome.kind === 'none') return '';
  const icons = { sent: 'outbox', quiet: 'runs', asked: 'approvals', deferred: 'approvals', failed: 'stuck' };
  const text = clean(outcome.text);
  // Whole words: a long outcome shows its first clause whole, never a word cut to fit.
  const label = text.length > 90 ? (text.split(/[:.]/)[0].trim() || text) : text;
  return `<span class="outcome-pill outcome-${escapeHTML(outcome.kind)}" title="${escapeHTML(text)}">${icon(icons[outcome.kind] || 'runs')}<span>${escapeHTML(label)}</span></span>`;
}
function subBar(title, iconName, count) {
  return `<div class="sub-bar"><span class="tb-icon">${icon(iconName)}</span><h3>${escapeHTML(title)}</h3></div>`;
}
function countBy(rows, key) {
  return rows.reduce((acc, row) => { const k = row[key]; acc[k] = (acc[k] || 0) + 1; return acc; }, {});
}
function toSeconds(value) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return n > 1e12 ? n / 1000 : n;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms / 1000 : 0;
}
function hourBuckets(times, hours) {
  const now = Date.now() / 1000;
  const out = new Array(hours).fill(0);
  times.forEach(t => { const age = now - toSeconds(t); const i = hours - 1 - Math.floor(age / 3600); if (age >= 0 && i >= 0 && i < hours) out[i] += 1; });
  return out;
}
function dayBuckets(times, days) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const today = start.getTime() / 1000;
  const out = new Array(days).fill(0);
  times.forEach(t => {
    const s = toSeconds(t);
    if (!s) return;
    const idx = s >= today ? days - 1 : days - 2 - Math.floor((today - s) / 86400);
    if (idx >= 0 && idx < days) out[idx] += 1;
  });
  return out;
}
function sparkBars(values, variant = '') {
  const max = Math.max(1, ...values);
  const w = 100 / values.length;
  const bars = values.map((v, i) => { const h = v ? Math.max(3, (v / max) * 32) : 1.5; return `<rect x="${(i * w + w * 0.15).toFixed(2)}" y="${(34 - h).toFixed(2)}" width="${(w * 0.7).toFixed(2)}" height="${h.toFixed(2)}" rx="1"${i === values.length - 1 ? ' class="is-now"' : ''}><title>${v}</title></rect>`; }).join('');
  return `<svg class="spark${variant ? ` ${variant}` : ''}" viewBox="0 0 100 34" preserveAspectRatio="none" role="img" aria-label="${escapeHTML(values.join(', '))}">${bars}</svg>`;
}
function statCard({ label, icon: iconName = 'chart', value = null, unit = '', tone = '', pill = '', pillTone = '', chart = '', axis = null, href = '', route = '', foot = '', open = '' }) {
  // A tile that counts nothing is not drawn (2026-12-12): a zero is the absence of a thing, like a zero chip.
  if ((value === 0 || value === '0') && !chart && !pill && !foot) return '';
  const tag = href ? 'a' : 'div';
  // A card that counts a section of its page opens that section: a button laid over the whole card, so the card keeps its size.
  const hit = open ? `<button type="button" class="stat-hit" data-open-section="${escapeHTML(open)}" aria-label="${escapeHTML(label)}"></button>` : '';
  return `<${tag} class="stat-card${open ? ' is-go' : ''}"${href ? ` href="${escapeHTML(href)}" data-route="${escapeHTML(route)}"` : ''}>
    <div class="stat-card-head"><span class="tb-icon${tone ? ` tone-${tone}` : ''}">${icon(iconName)}</span><span class="stat-card-label">${escapeHTML(label)}</span></div>
    ${value === null ? '' : `<div class="stat-card-value"${tone && (Number(value) || value === 'On') ? ` style="color:var(--${tone === 'accent' ? 'accent-hi' : tone})"` : ''}>${escapeHTML(typeof value === 'number' ? value.toLocaleString() : value)}${unit ? `<small>${escapeHTML(unit)}</small>` : ''}</div>`}
    ${chart}${axis ? `<div class="spark-axis at-hover"><span>${escapeHTML(axis[0])}</span><span>${escapeHTML(axis[1])}</span></div>` : ''}
    ${foot || pill ? `<div class="stat-card-foot">${pill ? `<span class="pill${pillTone ? ` tone-${pillTone}` : ''}">${escapeHTML(pill)}</span>` : ''}${foot}</div>` : ''}${hit}
  </${tag}>`;
}

// ---- The rail's groups fold (2026-12-12: fewer things on screen at once) -------------------
// On a wide screen only the group holding the current page is open by default; a group the viewer
// opens or folds stays that way for them (this browser only; the rail works the same without it).
// A folded group shows one dot on its heading when an item in it has one. On a phone the rail is a
// sideways strip and nothing folds.
// (Function declarations, not constants: the router runs them before this part of the module has run.)
function navFoldKey() { return 'blatbot-console.nav-folds'; }
function navWide() { return matchMedia('(min-width: 761px)'); }
function navFoldsSaved() {
  try { const v = JSON.parse(localStorage.getItem(navFoldKey()) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function setNavGroupOpen(group, open) {
  group.classList.toggle('is-folded', !open);
  updateNavGroupDots();
  group.querySelector('.nav-group-label')?.setAttribute('aria-expanded', String(open));
  const items = group.querySelector('.nav-group-items');
  if (items) items.inert = !open && navWide().matches;
}
function applyNavFolds() {
  const saved = navFoldsSaved();
  for (const group of $$('.main-nav [data-nav-group]')) {
    const key = group.dataset.navGroup;
    const holdsCurrent = Boolean(group.querySelector('a[aria-current="page"]'));
    setNavGroupOpen(group, key in saved ? Boolean(saved[key]) : holdsCurrent);
  }
  updateNavGroupDots();
}
function updateNavGroupDots() {
  for (const group of $$('.main-nav [data-nav-group]')) {
    const dot = group.querySelector('.nav-group-dot');
    if (!dot) continue;
    const on = [...group.querySelectorAll('.nav-count')].filter(c => !c.hidden);
    const tone = on.some(c => c.classList.contains('nav-count-alert')) ? 'alert'
      : on.some(c => !c.classList.contains('nav-count-live')) ? 'waiting' : on.length ? 'live' : '';
    // Only a real change is written: the observer below watches these attributes.
    const hide = !tone || !group.classList.contains('is-folded');
    const cls = `nav-group-dot${tone ? ` is-${tone}` : ''}`;
    if (dot.hidden !== hide) dot.hidden = hide;
    if (dot.className !== cls) dot.className = cls;
  }
}
function initNavFolds() {
  const nav = $('.main-nav');
  if (!nav) return;
  nav.addEventListener('click', event => {
    const label = event.target.closest('.nav-group-label');
    if (!label || !navWide().matches) return;
    const group = label.closest('[data-nav-group]');
    const open = group.classList.contains('is-folded');
    setNavGroupOpen(group, open);
    const saved = navFoldsSaved();
    saved[group.dataset.navGroup] = open;
    try { localStorage.setItem(navFoldKey(), JSON.stringify(saved)); } catch { /* the fold still works for this page */ }
    updateNavGroupDots();
  });
  // A dot that appears or goes on a folded group's item shows on its heading.
  new MutationObserver(updateNavGroupDots).observe(nav, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  navWide().addEventListener?.('change', applyNavFolds);
}
initNavFolds();

function updateNavCounts() {
  const running = state.overview?.counts?.running || 0;
  for (const nr of $$('#nav-running-count, #duet-running-count')) { nr.hidden = !running; nr.textContent = running; }
  const inbox = state.inbox?.counts || state.health?.inbox || {};
  const open = (inbox.pending || 0) + (inbox.running || 0);
  const ni = $('#nav-inbox-count'); if (ni) { ni.hidden = !open; ni.textContent = open; }
}

function settingValue(name) { return (state.settings || []).find(s => s.name === name); }

// ---- Overview: the architecture, drawn from the gateway's own lists (architecture.js) ----------
// Red is only for something failing now: failures in the last day.
function recentFailures(kind) {
  const dayAgo = Date.now() / 1000 - 86400;
  const rows = kind === 'inbox' ? (state.inbox?.lanes ? state.inbox.lanes.flatMap(l => l.events || []) : null) : (state.outbox?.rows || null);
  if (!rows) return 0;
  const timeOf = kind === 'inbox' ? r => r.finished_at || r.created_at || 0 : r => r.sent_at || r.created_at || 0;
  return rows.filter(r => r.status === 'failed' && timeOf(r) > dayAgo).length;
}

// A redraw that would change nothing is skipped, so the moving dots never restart for nothing.
function drawLoop() {
  const slot = $('#loop-slot');
  if (!slot) return;
  const next = loopHTML();
  if (slot._drawn === next) return;
  // A live redraw keeps keyboard focus on the same node or mark, so a read that lands while a
  // mark is focused never drops the focus to the page.
  const had = slot.contains(document.activeElement) ? document.activeElement : null;
  const where = had?.closest('.arch-svg, .arch-stack');
  const pick = had && where && (had.dataset.archMark != null
    ? `[data-arch-mark="${CSS.escape(had.dataset.archMark)}"][data-arch-mark-node="${CSS.escape(had.dataset.archMarkNode || '')}"]`
    : had.dataset.archNode != null ? `[data-arch-node="${CSS.escape(had.dataset.archNode)}"]` : '');
  const scope = where ? (where.classList.contains('arch-svg') ? '.arch-svg' : '.arch-stack') : '';
  slot.innerHTML = next;
  slot._drawn = next;
  if (pick) slot.querySelector(`${scope} ${pick}`)?.focus({ preventScroll: true });
}

// Every place the map's model is drawn: the map, a card screen, and the card of parts on a page.
function redrawArch() {
  drawLoop();
  drawCardScreen();
  drawPageParts();
}

// ---- A card screen: a node of the map with no page of its own (architecture.js screen()) ----------
async function refreshCardScreen({ throwOnError = false } = {}) {
  const id = state.cardId;
  if (!architecture.hasScreen(id)) { navigate(VIEW_PATHS.overview, { replace: true }); return; }
  architecture.openPart(id, new URLSearchParams(location.search).get('part'));
  drawCardScreen();
  try {
    // The same reads the map draws from: the overview counts, then the loop's own lists.
    if (!state.overview) state.overview = await api('/overview');
    await refreshLoopData();
  } catch (error) {
    if (throwOnError) throw error;
  }
  prepared.ensureLoop(redrawArch);
  goalsView.ensureLoop(redrawArch);
  architecture.ensure(redrawArch);
  drawCardScreen();
}
function drawCardScreen() {
  const host = $('#card-content');
  if (!host || state.activeView !== 'card') return;
  const next = architecture.screen(state.cardId);
  host.setAttribute('aria-busy', 'false');
  if (host._drawn !== next) {
    // A live redraw keeps keyboard focus on the same row.
    const had = host.contains(document.activeElement) ? document.activeElement.dataset.archFold : null;
    host.innerHTML = next;
    host._drawn = next;
    if (had != null) host.querySelector(`[data-arch-fold="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
  }
  architecture.bindScreen(host);
  const title = host.querySelector('h1')?.textContent;
  if (title) document.title = `${title} · ${BOT_TITLE}`;
}
// The parts a node's own page shows nowhere else (the panel under the map used to): one card each.
const PAGE_PARTS = {
  runs: ['runs', 'Engines'],
  memory: ['memory', 'Layers'],
  outbox: ['outbox', 'Totals', ['sent', 'quiet']],
};
// What a click on each Layers tile opens: a section of this page, or the page that lists the thing.
function memoryLayerGo() {
  const go = { task_ledger: { open: 'Task progress' }, brain_graph: { open: 'Graph memory' }, notes_vault: { open: 'User notes' },
    owner_context: { open: 'User instructions' }, learned_notes: { to: 'proactive?open=Learned' } };
  if (state.memoryWorkstreams?.length) go.workstreams = { open: 'Workstreams' };
  return go;
}
function drawPageParts() {
  const spec = PAGE_PARTS[state.activeView];
  if (!spec) return;
  const host = $(`#${state.activeView}-parts`);
  if (!host) return;
  const next = architecture.partsCard(...spec, null, state.activeView === 'memory' ? memoryLayerGo() : null);
  if (host._drawn !== next) { host.innerHTML = next; host._drawn = next; }
  // A value that leads to another page goes there through the console's own navigation.
  architecture.bindScreen(host);
}
async function refreshPageParts(view) {
  if (!PAGE_PARTS[view]) return;
  drawPageParts();
  if (view === 'runs' && !state.overview) state.overview = await api('/overview').catch(() => null);
  await refreshLoopData();
  architecture.ensure(redrawArch);
  drawPageParts();
}

function loopHTML() {
  // Feed health, goals and the architecture's own lists arrive after the first draw; each redraws it.
  const redraw = redrawArch;
  prepared.ensureLoop(redraw);
  goalsView.ensureLoop(redraw);
  architecture.ensure(redraw);
  return architecture.html();
}

// ---- Approvals: deferred tool calls and access asks -----------------------------------------------
// Waiting on you shows the proofs of the last three days (the owner, 2026-12-20): an older one nobody answered stays
// open on Telegram, where it was sent, and is not a thing waiting here.
const PROOF_WAITS_DAYS = 3;
function recentProofs(list) {
  const since = Date.now() / 1000 - PROOF_WAITS_DAYS * 86400;
  return (list || []).filter(proof => Number(proof.at) >= since);
}

async function refreshApprovals({ throwOnError = false } = {}) {
  try {
    const [pending, schedules, ledger, proofs] = await Promise.all([api('/requests?state=pending'), api('/schedules').catch(() => null), api('/approvals/ledger?limit=200').catch(() => null), api('/proofs/open').catch(() => null)]);
    if (ledger) state.approvalsLedger = ledger.rows || [];
    await foldGone(pending);
    if (proofs) { const fresh = recentProofs(proofs.proofs); await foldGoneProofs(fresh); state.proofs = fresh; }
    state.requests = [...pending, ...state.requests.filter(request => request.state !== 'pending')]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (schedules) state.schedules = schedules.schedules || state.schedules;
    loadScopeLabels();
    renderApprovals();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Approvals not refreshed: ${error.message}`, 'error');
  }
}

// History (the owner, 2026-12-20): the ledger of every ask answered or run out and every proof review, newest
// first. A row is its verdict as a stamp, what it was about, what kind it was and when; a row with words
// (his comment, how it was answered) opens in place to show them. Columns are shared by every row.
const LEDGER_TONE = { Approved: 'done', Declined: 'failed', Disapproved: 'failed', Expired: 'neutral', Commented: 'waiting' };
function approvalsHistory() {
  const rows = state.approvalsLedger || [];
  if (!rows.length) return '';
  const open = state.approvalsLedgerOpen || '';
  return `<section class="card ledger-card">
      <header class="title-bar"><span class="tb-icon">${icon('list')}</span><h2>History</h2></header>
      <div class="ledger-list">${rows.map(r => {
        const can = !!r.said && r.said !== r.title;
        const isOpen = can && open === r.key;
        return `<div class="ledger-row${isOpen ? ' is-open' : ''}"${can ? ` role="button" tabindex="0" aria-expanded="${isOpen}" data-ledger-open="${escapeHTML(r.key)}"` : ''}>
          <span class="ledger-verdict tone-${LEDGER_TONE[r.verdict] || 'neutral'}">${escapeHTML(r.verdict)}</span>
          <span class="ledger-title">${escapeHTML(r.title)}</span>
          <span class="ledger-what">${escapeHTML(r.what)}</span>
          <time class="ledger-when">${escapeHTML(formatTime(new Date(r.at * 1000).toISOString()))}</time>
          ${can ? `<div class="ledger-said"><div><p>${escapeHTML(r.said)}</p></div></div>` : ''}
        </div>`; }).join('')}</div>
    </section>`;
}
document.addEventListener('click', event => {
  const row = event.target.closest?.('[data-ledger-open]');
  if (!row) return;
  state.approvalsLedgerOpen = state.approvalsLedgerOpen === row.dataset.ledgerOpen ? '' : row.dataset.ledgerOpen;
  $$('.ledger-row[data-ledger-open]').forEach(el => { const on = el.dataset.ledgerOpen === state.approvalsLedgerOpen; el.classList.toggle('is-open', on); el.setAttribute('aria-expanded', String(on)); });
});
document.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches?.('[data-ledger-open]')) { event.preventDefault(); event.target.click(); }
});

function renderApprovals() {
  const host = $('#approvals-content');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  // A live update must not throw away an edit the owner is typing into a waiting request.
  const proofDrafts = keepProofDrafts(host);
  const drafts = $$('[data-waiting-index]', host).filter(card => $('.decision-note', card)).map(card => ({ id: card.dataset.requestId, open: !$('.decision-note', card).hidden, text: $('textarea', card)?.value || '', more: $('[data-card-more]', card)?.getAttribute('aria-expanded') === 'true' })).filter(d => d.open || d.text || d.more);
  const focusedId = document.activeElement?.closest?.('[data-waiting-index] textarea') ? document.activeElement.closest('[data-waiting-index]').dataset.requestId : null;
  const waiting = pendingRequests();
  const proofs = state.proofs || [];
  state.selectedWaiting = Math.max(0, Math.min(state.selectedWaiting, waiting.length - 1));
  const held = (state.schedules || []).filter(s => s.needs_approval);
  const access = waiting.filter(r => (r.outcome?.text || '').startsWith('Asked you for access')).length;
  // With the cards served, the page is the cards: the counts over them are the list itself again.
  const cards = waiting.some(request => request.card) || proofs.length > 0;
  // A tile counts what waits; a kind with nothing waiting is not drawn (the lists below show it all).
  const tiles = cards ? '' : [waiting.length - access ? statCard({ label: 'Deferred tool calls', icon: 'runs', value: waiting.length - access, tone: 'waiting' }) : '',
    access ? statCard({ label: 'Access asks', icon: 'permissions', value: access, tone: 'waiting' }) : '',
    held.length ? statCard({ label: 'Schedules waiting', icon: 'schedule', value: held.length, tone: 'waiting' }) : ''].join('');
  host.innerHTML = `${tiles ? `<div class="stat-cards">${tiles}</div>` : ''}
    <section class="card">
      <header class="title-bar"><span class="tb-icon tone-waiting">${icon('approvals')}</span><h2>Waiting on you</h2></header>
      <div id="waiting-list" class="waiting-list${cards ? ' acard-list' : ''}">${proofs.map(proof => approvalCards.proofHtml(proof)).join('')}${waiting.length || proofs.length || held.length ? waiting.map((request, index) => requestCard(request, index)).join('') : `<div class="approval-empty"><span class="tb-icon">${icon('done')}</span><span>Nothing is waiting on you.</span></div>`}${held.length ? `<div class="row-list waiting-schedules">${held.map(sch => `<div class="row" data-schedule-id="${escapeHTML(sch.id)}"><div class="row-main"><span class="row-title">${escapeHTML(sch.title)}</span><span class="row-meta"><span class="pill">${escapeHTML(sentenceCase(sch.cadence_text))}</span></span></div><div class="row-actions">${scheduleActionButtons(sch)}</div></div>`).join('')}</div>` : ''}</div>
    </section>
    ${approvalsHistory()}`;
  drafts.forEach(draft => {
    const card = $(`[data-waiting-index][data-request-id="${CSS.escape(draft.id)}"]`, host);
    if (!card) return;
    if (draft.more) { const more = $('[data-card-more]', card); const fold = more && $('.acard-fold', card); if (fold) { fold.style.transition = 'none'; approvalCards.toggleFold(more); fold.offsetHeight; fold.style.transition = ''; } }
    $('.decision-note', card).hidden = !draft.open;
    $('[data-show-edit]', card)?.setAttribute('aria-expanded', String(draft.open));
    $('textarea', card).value = draft.text;
    if (draft.id === focusedId) $('textarea', card).focus({ preventScroll: true });
  });
  restoreProofDrafts(host, proofDrafts);
  updateWaitingCount();
}

// ---- Proofs waiting on him (the owner, 2026-12-20: "i should be able to approve from blatbot console") ----------
// Each open proof is a card (approvalcard.js proofHtml). A press here is the same press as a tap on Telegram: the
// gateway records it once and edits the Telegram buttons; a tap on Telegram reaches this page as "proof.changed".
function keepProofDrafts(host) {
  return $$('.acard[data-proof-key]', host).map(card => {
    const note = $('.proof-words', card);
    const area = note && $('textarea', note);
    return { key: card.dataset.proofKey, open: !!note && !note.hidden, kind: note?.dataset.kind || '', text: area?.value || '',
      focused: !!area && document.activeElement === area };
  }).filter(d => d.open || d.text);
}
function restoreProofDrafts(host, drafts) {
  for (const draft of drafts) {
    const card = $(`.acard[data-proof-key="${CSS.escape(draft.key)}"]`, host);
    const button = card && draft.kind && $(`[data-proof-words="${CSS.escape(draft.kind)}"]`, card);
    if (!button) continue;
    approvalCards.toggleWords(button);
    const area = $('.proof-words textarea', card);
    area.value = draft.text;
    if (!draft.focused) area.blur();
  }
}
async function foldGoneProofs(next) {
  const still = new Set(next.map(proof => proof.key));
  const gone = (state.proofs || []).filter(proof => !still.has(proof.key));
  await Promise.all(gone.map(proof => approvalCards.foldAway($(`#approvals .acard[data-proof-key="${CSS.escape(proof.key)}"]`))));
}
async function reviewProof(card, verdict, words = '') {
  if (!card || card.dataset.busy || !verdict) return;
  if (verdict !== 'approve' && !words.trim()) { $('.proof-words textarea', card)?.focus(); return; }
  card.dataset.busy = '1';
  $$('button', card).forEach(button => { button.disabled = true; });
  let line = '';
  let settled = false;
  try {
    const result = await post('/proofs/review', { key: card.dataset.proofKey, verdict, ...(verdict === 'approve' ? {} : { words: words.trim() }) });
    line = result?.line || '';
    settled = true;
  } catch (error) {
    line = error.payload?.line || error.message;
    settled = error.status === 409;
    if (!settled) showNotice(`Not sent: ${line}`, 'error', 8000);
  }
  if (settled) {
    if (line) showNotice(line);
    await approvalCards.foldAway(card);
    state.proofs = (state.proofs || []).filter(proof => proof.key !== card.dataset.proofKey);
  } else {
    delete card.dataset.busy;
    $$('button', card).forEach(button => { button.disabled = false; });
  }
  await refreshApprovals();
}
let proofRefreshTimer = 0;
function proofChanged() {
  // A press makes several writes in a row: one refresh after they settle, never under his typing.
  clearTimeout(proofRefreshTimer);
  proofRefreshTimer = setTimeout(() => {
    if (state.activeView === 'approvals') refreshApprovals();
    else { state.invalidated.approvals = true; api('/proofs/open').then(out => { state.proofs = recentProofs(out.proofs); updateWaitingCount(); }).catch(() => {}); }
  }, 300);
}
document.addEventListener('click', event => {
  const card = event.target.closest?.('.acard[data-proof-key]');
  if (!card) return;
  const proof = (state.proofs || []).find(p => p.key === card.dataset.proofKey);
  const shot = event.target.closest('[data-proof-shot]');
  if (shot) { approvalCards.toggleShot(shot, proof); return; }
  if (event.target.closest('.proof-big')) {
    const open = $('[data-proof-shot][aria-expanded="true"]', card);
    if (open && !event.target.closest('video')) approvalCards.toggleShot(open, proof);
    return;
  }
  const words = event.target.closest('[data-proof-words]');
  if (words) { approvalCards.toggleWords(words); return; }
  if (event.target.closest('[data-proof-verdict]')) { reviewProof(card, 'approve'); return; }
  if (event.target.closest('[data-proof-send]')) {
    const note = $('.proof-words', card);
    reviewProof(card, note.dataset.kind, $('textarea', note).value);
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !event.target.matches?.('.proof-words textarea')) return;
  event.preventDefault();
  const card = event.target.closest('.acard[data-proof-key]');
  reviewProof(card, $('.proof-words', card).dataset.kind, event.target.value);
});


// ---- Memory ------------------------------------------------------------------------------------
async function refreshMemory({ throwOnError = false } = {}) {
  try {
    const [memory, workstreams] = await Promise.all([api('/memory'), api('/workstreams').catch(() => null)]);
    state.memory = memory;
    state.memoryWorkstreams = Array.isArray(workstreams?.workstreams) ? workstreams.workstreams : null;
    renderMemory();
    drawPageParts();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Memory not refreshed: ${error.message}`, 'error');
  }
}

function barList(entries, variant = '') {
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return `<div class="bar-list">${entries.map(([label, n]) => `<div class="bar-item"><span>${escapeHTML(label)}</span><span class="bar-track"><span class="bar-fill${variant ? ` ${variant}` : ''}" style="width:${Math.max(2, (n / max) * 100).toFixed(1)}%"></span></span><span class="num">${Number(n).toLocaleString()}</span></div>`).join('')}</div>`;
}

const WS_STATES = { waiting: ['Waiting', 'pending'], running: ['Running', 'running'], quiet: ['Quiet', 'neutral'] };
function renderMemory() {
  const host = $('#memory-content');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const m = state.memory;
  if (!m) { host.innerHTML = '<div class="card"><p class="empty-line">Memory is not available yet.</p></div>'; return; }
  const kindWords = { inbound: 'Received', outbound: 'Sent', system: 'Notes to itself' };
  const msgs = Object.entries(m.messages?.by_kind || {}).map(([k, v]) => [kindWords[k] || sentenceCase(k), v]).sort((a, b) => b[1] - a[1]);
  const msgTotal = msgs.reduce((a, [, v]) => a + v, 0);
  const taskWords = { open: 'Open', running: 'Running', done: 'Done', failed: 'Failed', closed: 'Closed' };
  const tasks = Object.entries(m.tasks?.by_state || {}).map(([k, v]) => [WAITING_STATE.test(k) ? 'Waiting on you' : (taskWords[k] || sentenceCase(k)), v]).sort((a, b) => b[1] - a[1]);
  const taskTotal = tasks.reduce((a, [, v]) => a + v, 0);
  const reported = Object.entries(m.reported?.by_kind || {}).sort((a, b) => b[1] - a[1]);
  const paragraphs = m.instructions?.paragraphs || [];
  const workstreams = (state.memoryWorkstreams || []).slice().sort((a, b) => (b.last_at || 0) - (a.last_at || 0));
  host.innerHTML = `<div class="stat-cards">
      ${statCard({ open: 'User instructions', label: 'User instructions', icon: 'instructions', value: paragraphs.length, unit: paragraphs.length === 1 ? 'paragraph' : 'paragraphs', pill: m.instructions?.updated_at ? relTime(m.instructions.updated_at) : '' })}
      ${statCard({ open: 'User notes', label: 'User notes', icon: 'notes', value: m.notes?.total || 0, unit: m.notes?.total === 1 ? 'note' : 'notes' })}
      ${statCard({ open: 'Past messages', label: 'Past messages', icon: 'archive', value: msgTotal, unit: pl(m.messages?.chats || 0, 'chat'), chart: sparkBars(m.messages?.per_day || [], 'flow'), axis: ['14 days ago', 'Today'] })}
      ${statCard({ open: 'Task progress', label: 'Task progress', icon: 'tasks', value: taskTotal, unit: taskTotal === 1 ? 'task' : 'tasks', pill: pl(m.tasks?.ledger_entries || 0, 'ledger line') })}
      ${statCard({ open: 'Graph memory', label: 'Graph memory', icon: 'graph', value: m.graph?.enabled ? 'On' : 'Off', tone: m.graph?.enabled ? 'done' : 'failed', pill: m.graph?.pending_writes ? `${m.graph.pending_writes} queued` : '' })}
    </div>
    <div class="memory-grid">
      <div class="memory-col">
      <section class="card">
        <header class="title-bar"><span class="tb-icon">${icon('instructions')}</span><h2>User instructions</h2></header>
        ${paragraphs.length ? `<details class="lane-more instructions-fold"><summary><span class="pill tone-accent">${escapeHTML(pl(paragraphs.length, 'paragraph'))}</span></summary><div class="instruction-list">${paragraphs.map(t => `<p class="instruction"><span>${escapeHTML(t)}</span></p>`).join('')}</div></details>`
          : '<p class="empty-line">No standing instructions.</p>'}
      </section>
      <section class="card">
        <header class="title-bar"><span class="tb-icon">${icon('archive')}</span><h2>Past messages</h2></header>
        ${barList(msgs, 'flow')}
        ${subBar('Reported back', 'reported', m.reported?.total || 0)}
        ${reported.length ? barList(reported) : '<p class="empty-line">Nothing reported yet.</p>'}
      </section>
      ${(m.access || []).length ? `<section class="card memory-access">
        <header class="title-bar"><span class="tb-icon">${icon('permissions')}</span><h2>Who can read it</h2><a class="pill tone-accent" href="${VIEW_PATHS.permissions}" data-route="permissions">${icon('roles')}Edit on Permissions</a></header>
        <ul class="row-list">${m.access.map(a => `<li class="row access-part">
          <div class="row-main"><details class="access-fold"><summary class="row-title">${escapeHTML(a.part)}</summary><span class="row-sub">${escapeHTML(a.readers)}</span></details>
          ${(a.who || []).length ? `<span class="tag-line">${a.who.map(w => `<span class="pill tone-waiting" title="${escapeHTML(w.people)}">${escapeHTML(folderName(w.reach))} · ${escapeHTML(pl(w.count, 'person', 'people'))}</span>`).join('')}</span>` : ''}</div>
        </li>`).join('')}</ul>
      </section>` : ''}
      </div>
      <div class="memory-col">
      <div class="stack">
        <section class="card">
          <header class="title-bar"><span class="tb-icon">${icon('notes')}</span><h2>User notes</h2></header>
          ${m.notes?.available ? barList((m.notes.sections || []).map(s => [s.name, s.count])) : '<p class="empty-line">No vault on this server.</p>'}
          ${(m.notes?.recent || []).length ? `${subBar('Recently changed', 'notes', m.notes.recent.length)}<ul class="row-list">${m.notes.recent.map(n => `<li class="row"><div class="row-main"><span class="row-title">${escapeHTML(n.title)}</span></div><span class="row-meta"><span class="pill">${escapeHTML(n.section)}</span><span class="pill">${escapeHTML(relTime(n.updated_at))}</span></span></li>`).join('')}</ul>` : ''}
        </section>
        <section class="card">
          <header class="title-bar"><span class="tb-icon tone-flow">${icon('graph')}</span><h2>Graph memory</h2>${m.graph?.enabled ? '' : '<span class="pill tone-failed">Off</span>'}</header>
          <div class="card-body tag-line"><span class="pill">Recall waits ${escapeHTML(m.graph?.recall_seconds)} s</span><span class="pill">Up to ${escapeHTML(m.graph?.max_facts)} facts a turn</span>${m.graph?.pending_writes ? `<span class="pill">${escapeHTML(pl(m.graph.pending_writes, 'write'))} queued</span>` : ''}</div>
        </section>
      </div>
      <section class="card">
        <header class="title-bar"><span class="tb-icon">${icon('tasks')}</span><h2>Task progress</h2></header>
        ${barList(tasks)}
        ${subBar('Latest', 'tasks', (m.tasks?.latest || []).length)}
        <div class="row-list">${(m.tasks?.latest || []).map(t => `<button type="button" class="row" data-task-id="${escapeHTML(t.id)}">${statusHTML('task', t.state)}<span class="row-main"><span class="row-title">${escapeHTML(clean(t.title) || 'Untitled task')}</span></span><span class="row-time">${escapeHTML(relTime(t.updated_at))}</span></button>`).join('')}</div>
      </section>
      ${workstreams.length ? `<section class="card memory-ws">
        <header class="title-bar"><span class="tb-icon">${icon('layers')}</span><h2>Workstreams</h2></header>
        <div class="row-list">${workstreams.map(w => { const [word, tone] = WS_STATES[w.state] || WS_STATES.quiet; return `<a class="row" href="${VIEW_PATHS.workstream}/${encodeURIComponent(w.name)}" data-route="workstream"><span class="state state-${tone}">${word}</span><span class="row-main"><span class="row-title">${escapeHTML(clean(w.name))}</span></span><span class="row-time">${escapeHTML(relTime(w.last_at))}</span></a>`; }).join('')}</div>
      </section>` : ''}
      </div>
    </div>`;
}

// ---- Pages: the formatted web pages Blatbot sends for long answers -----------------------------
async function refreshPages({ throwOnError = false } = {}) {
  try {
    state.pages = await api('/pages');
    renderPages();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Pages not refreshed: ${error.message}`, 'error');
  }
}

function renderPages() {
  const host = $('#pages-content');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const data = state.pages || { pages: [] };
  const pages = data.pages || [];
  const audience = (CHOICE_WORDS.GATE_HTML_PAGES_AUDIENCE || {})[data.audience] || sentenceCase(data.audience || '');
  host.innerHTML = `<div class="stat-cards">
      ${statCard({ label: 'Live pages', icon: 'pages', value: pages.length })}
      ${statCard({ label: 'Who gets them', icon: 'people', value: audience || 'Unknown' })}
      ${statCard({ label: 'Kept for', icon: 'timers', value: Math.round(data.days || 0), unit: Math.round(data.days || 0) === 1 ? 'day' : 'days' })}
    </div>
    ${pages.length ? `<div class="page-cards">${pages.map(page => `<a class="card page-card" href="${escapeHTML(page.url)}" target="_blank" rel="noopener noreferrer">
        <div class="page-thumb" aria-hidden="true">${page.token ? `<iframe src="${escapeHTML(API)}/pages/preview/${escapeHTML(page.token)}" sandbox loading="lazy" tabindex="-1" title=""></iframe>` : '<i></i><i></i><i></i><i></i>'}</div>
        <div class="page-card-body">${escapeHTML(page.title)}</div>
        <div class="page-card-foot"><span class="pill">${escapeHTML(relTime(page.created_at))}</span><span class="at-hover"><span class="pill tone-accent">${icon('external')}Open</span><span class="pill">Expires ${escapeHTML(relTime(page.expires_at))}</span><span class="pill">${Math.max(1, Math.round((page.bytes || 0) / 1024))} KB</span></span></div>
      </a>`).join('')}</div>` : '<div class="card"><p class="empty-line">No pages sent yet.</p></div>'}`;
  fitPageThumbs();
}
// A page preview is the page itself drawn at a desktop width and shrunk to the card's width.
function fitPageThumbs() {
  $$('#pages-content .page-thumb').forEach(thumb => { thumb.style.setProperty('--k', String((thumb.clientWidth || 300) / 1000)); });
}
window.addEventListener('resize', () => { if (state.activeView === 'pages') fitPageThumbs(); });

// ---- Permissions: auto mode and deferral switches ----------------------------------------------
function renderAutoMode() {
  const host = $('#automode-content');
  if (!host || !state.settings.length) return;
  const card = (name, iconName) => {
    const st = settingValue(name);
    if (!st) return '';
    const on = st.kind === 'bool' ? !!st.value : st.value != null;
    return statCard({ label: st.label, icon: iconName, value: st.kind === 'bool' ? (on ? 'On' : 'Off') : String(st.value), tone: on ? 'done' : '', href: VIEW_PATHS.settings, route: 'settings' });
  };
  const waiting = pendingRequests().length;
  host.innerHTML = [card('GATE_AUTO_MODE', 'auto'), card('GATE_NATIVE_DEFER', 'runs'), card('GATE_ACCESS_ASKS', 'permissions'),
    statCard({ label: 'Approvals waiting', icon: 'approvals', value: waiting, tone: waiting ? 'waiting' : '', href: VIEW_PATHS.approvals, route: 'approvals' })].join('');
}


// ---- Connections ------------------------------------------------------------------------
// What Blatbot is connected to, and adding one. Marks and names only; every word beyond a
// name, a value or a control appears only after a click.

function connLogo(c) {
  return `<span class="conn-logo conn-stamp" aria-hidden="true">${icon(kindIcon(c.name, c.key, c.title, c.logo))}</span>`;
}

const CONN_STATE = { connected: ['Connected', 'done'], pending: ['Waiting', 'pending'], failed: ['Not working', 'failed'], unavailable: ['Off', 'neutral'] };
function connState(c) {
  const [word, tone] = CONN_STATE[c.status] || [stateWord(c.status, 'connection'), 'neutral'];
  return `<span class="state state-${tone}">${escapeHTML(word)}</span>`;
}

function connRow(c) {
  const open = state.openConnections.has(c.name);
  const busy = state.connectionBusy === c.name;
  const tools = (c.tools || []).map(t => `<span class="scope-chip${t.read ? '' : ' conn-write'}">${escapeHTML(t.name)}</span>`).join('');
  const actions = c.removable
    ? `<div class="conn-actions"><button type="button" class="button button-secondary button-small" data-conn-test="${escapeHTML(c.name)}" ${busy ? 'disabled' : ''}>${icon('refresh')}Test</button><button type="button" class="button button-quiet button-small" data-conn-remove="${escapeHTML(c.name)}" ${busy ? 'disabled' : ''}>${icon('trash')}${state.connectionBusy === `confirm:${c.name}` ? 'Remove?' : 'Remove'}</button></div>`
    : '';
  const detail = open ? `<div class="conn-detail">
      ${c.error ? `<p class="conn-error">${escapeHTML(c.error)}</p>` : ''}
      ${c.where ? `<code class="conn-where">${escapeHTML(c.where)}</code>` : ''}
      <div class="tag-line">${tools}</div>${actions}</div>` : '';
  return `<article class="card conn-row${open ? ' is-open' : ''}" data-conn="${escapeHTML(c.name)}">
    <header class="title-bar conn-head" data-conn-toggle aria-expanded="${open}">${connLogo(c)}<h2 class="conn-name">${escapeHTML(c.title)}</h2>${connState(c)}</header>${detail}</article>`;
}

function renderConnections() {
  const host = $('#connections-list');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  const data = state.connections || { added: [], builtin: [], catalog: [] };
  const block = (title, rows) => rows.length ? `<div class="conn-group"><h2 class="conn-group-title">${escapeHTML(title)}</h2>${rows.map(connRow).join('')}</div>` : '';
  host.innerHTML = block('Added', data.added) + block('Built in', data.builtin);
  renderConnectionDrawer();
}

function renderConnectionDrawer() {
  const body = $('#connections-add-body');
  if (!body) return;
  const data = state.connections || { catalog: [] };
  const pick = state.connectionPick;
  const tiles = data.catalog.filter(c => !c.connected).map(c => `<button type="button" class="conn-tile${pick === c.key ? ' is-picked' : ''}" data-conn-pick="${escapeHTML(c.key)}">${connLogo(c)}<span>${escapeHTML(c.title)}</span></button>`).join('')
    + `<button type="button" class="conn-tile${pick === 'custom' ? ' is-picked' : ''}" data-conn-pick="custom">${connLogo({})}<span>Custom</span></button>`;
  let form = '';
  const picked = data.catalog.find(c => c.key === pick);
  if (picked) {
    form = `<form class="conn-form" data-conn-form="${escapeHTML(pick)}" autocomplete="off">
      ${picked.auth === 'secret' ? `<input type="password" name="secret" placeholder="${escapeHTML(picked.secret_label || 'Key')}" aria-label="${escapeHTML(picked.secret_label || 'Key')}" required minlength="8" spellcheck="false">` : ''}
      <button type="submit" class="button button-primary" ${state.connectionBusy === 'add' ? 'disabled' : ''}>${icon(picked.auth === 'oauth' ? 'external' : 'plug')}${picked.auth === 'oauth' ? 'Sign in' : 'Connect'}</button></form>`;
  } else if (pick === 'custom') {
    form = `<form class="conn-form conn-form-custom" data-conn-form="custom" autocomplete="off">
      <input name="name" placeholder="Name" aria-label="Name" required pattern="[A-Za-z][A-Za-z0-9 -]{1,29}">
      <input name="where" placeholder="URL or command" aria-label="URL or command" required spellcheck="false">
      <input name="secret_env" placeholder="Key variable" aria-label="Key variable" spellcheck="false">
      <input type="password" name="secret" placeholder="Key" aria-label="Key" spellcheck="false">
      <button type="submit" class="button button-primary" ${state.connectionBusy === 'add' ? 'disabled' : ''}>${icon('plug')}Connect</button></form>`;
  }
  body.innerHTML = `<div class="conn-tiles">${tiles}</div>${form}`;
}

function toggleConnectionDrawer(force) {
  const drawer = $('#connections-add');
  const btn = $('#add-connection');
  const open = force ?? !drawer.classList.contains('is-open');
  drawer.classList.toggle('is-open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  btn.setAttribute('aria-expanded', String(open));
  if (!open) { state.connectionPick = ''; renderConnectionDrawer(); }
}

async function refreshConnections({ throwOnError = false } = {}) {
  try {
    state.connections = await api('/connections');
    renderConnections();
  } catch (error) {
    if (throwOnError) throw error;
    showNotice(`Connections not refreshed: ${error.message}`, 'error');
  }
}

function connResult(result) {
  if (result.listing) state.connections = result.listing;
  renderConnections();
}

async function submitConnection(form) {
  const key = form.dataset.connForm;
  const data = Object.fromEntries(new FormData(form).entries());
  let body;
  if (key === 'custom') {
    const where = String(data.where || '').trim();
    body = { name: data.name, title: data.name, ...(/^https?:\/\//.test(where) ? { url: where, needs_secret: Boolean(data.secret) } : { command: where }) };
    if (data.secret_env) body.secret_env = String(data.secret_env).trim().toUpperCase();
  } else {
    body = { service: key };
  }
  if (data.secret) body.secret = data.secret;
  // A sign-in opens in a tab of its own: opened now, while the click still counts.
  const signIn = (state.connections?.catalog || []).find(c => c.key === key)?.auth === 'oauth' ? window.open('', '_blank') : null;
  state.connectionBusy = 'add'; renderConnectionDrawer();
  try {
    const result = await post('/connections/add', body);
    form.reset();
    if (result.status === 'needs_signin' && result.link) {
      if (signIn) signIn.location = result.link; else window.open(result.link, '_blank', 'noopener');
      watchConnection(result.name);
    } else if (result.status === 'needs_secret') {
      watchConnection(result.name);
    } else {
      signIn?.close();
    }
    state.openConnections.add(result.name);
    toggleConnectionDrawer(false);
    connResult(result);
  } catch (error) {
    signIn?.close();
    if (error.payload?.listing) connResult(error.payload);
    showNotice(error.message, 'error', 8000);
  } finally {
    state.connectionBusy = ''; renderConnectionDrawer();
  }
}

function watchConnection(name, tries = 0) {
  if (tries > 100) return;
  window.setTimeout(async () => {
    await refreshConnections();
    const c = (state.connections?.added || []).find(x => x.name === name);
    if (c && c.status === 'pending') watchConnection(name, tries + 1);
  }, 3000);
}

async function connectionAction(kind, name) {
  state.connectionBusy = name; renderConnections();
  try {
    connResult(await post(`/connections/${kind}`, { name }));
  } catch (error) {
    if (error.payload?.listing) connResult(error.payload);
    showNotice(error.message, 'error', 8000);
  } finally {
    state.connectionBusy = ''; renderConnections();
  }
}

document.addEventListener('click', event => {
  const pick = event.target.closest('[data-conn-pick]');
  if (pick) { state.connectionPick = state.connectionPick === pick.dataset.connPick ? '' : pick.dataset.connPick; renderConnectionDrawer(); $('.conn-form input')?.focus(); return; }
  const test = event.target.closest('[data-conn-test]');
  if (test) { connectionAction('test', test.dataset.connTest); return; }
  const remove = event.target.closest('[data-conn-remove]');
  if (remove) {
    const name = remove.dataset.connRemove;
    if (state.connectionBusy === `confirm:${name}`) { connectionAction('remove', name); state.openConnections.delete(name); }
    else { state.connectionBusy = `confirm:${name}`; renderConnections(); }
    return;
  }
  const toggle = event.target.closest('[data-conn-toggle]');
  if (toggle) {
    const name = toggle.closest('[data-conn]').dataset.conn;
    if (state.openConnections.has(name)) state.openConnections.delete(name); else state.openConnections.add(name);
    if (state.connectionBusy.startsWith('confirm:')) state.connectionBusy = '';
    renderConnections();
  }
});
// A service with no logo of its own gets the plug stamp instead of a broken image.
document.addEventListener('error', event => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.classList.contains('conn-logo')) {
    const stamp = document.createElement('span');
    stamp.className = 'conn-logo conn-stamp';
    stamp.innerHTML = icon('plug');
    img.replaceWith(stamp);
  }
}, true);
document.addEventListener('submit', event => {
  const form = event.target.closest('[data-conn-form]');
  if (!form) return;
  event.preventDefault();
  submitConnection(form);
});


// ---- Bots -------------------------------------------------------------------------------
// Every assistant this server runs, and making a new one from a name. Marks, names and values
// only; the sign-in command is a value with a copy control.

async function homeApi(path, options = {}) {
  const response = await fetch(`${HOME_API}${path}`, {
    ...options,
    headers: { 'Accept': 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(payload.error || `Request failed (${response.status})`, response.status, payload);
  return payload;
}
const homePost = (path, body) => homeApi(path, { method: 'POST', body: JSON.stringify(body) });

const BOT_STATE = { ready: ['Ready', 'done'], needs_login: ['Sign in', 'pending'], starting: ['Starting', 'running'], down: ['Down', 'failed'] };
function botMark(b) {
  if (b.slug === 'blatbot') return `<img class="conn-logo bot-photo" src="${HOME_API}/avatar" alt="">`;
  return `<span class="conn-logo conn-stamp" aria-hidden="true">${icon('system')}</span>`;
}

// Choosing a bot rescopes everything to it: nothing of the bot before stays on screen while the next
// one loads, so its lists turn to skeleton marks at once and the page loads again for the new bot.
function chooseBot(b, path = '') {
  try {
    if (!b || b.slug === 'blatbot') localStorage.removeItem(BOT_KEY);
    else localStorage.setItem(BOT_KEY, JSON.stringify({ slug: b.slug, title: b.title, api_base: b.api_base, events_url: b.events_url }));
  } catch { /* storage off: the address still carries the choice */ }
  const skel = '<span class="side-skel"><i></i><i></i><i></i><i></i></span>';
  $$('#side-workstreams, #side-sessions').forEach(el => { el.innerHTML = skel; });
  $$('.chat-view .thread').forEach(el => { el.innerHTML = ''; });
  const u = new URL(path || (document.body.dataset.side === 'main' ? VIEW_PATHS.everything : location.pathname), location.origin);
  if (path === '' && document.body.dataset.side !== 'main') u.search = location.search;
  if (!b || b.slug === 'blatbot') u.searchParams.delete('bot'); else u.searchParams.set('bot', b.slug);
  location.href = u.pathname + u.search;
}

// ---- the bot switcher at the very top of the chat sidebar ---------------------------------------
// The only place a bot is chosen. Each row is the bot's own picture and name; the current one is
// marked; a bot whose console does not answer has an offline mark. One bot: no chevron, no menu.
function botAvatarSrc(b) { return `${b.api_base || HOME_API}/avatar`; }
function noAvatar(src) { try { return JSON.parse(localStorage.getItem('console.noavatar') || '[]').includes(src); } catch { return false; } }
function botRowMark() { return Object.assign(document.createElement('span'), { className: 'bot-row-mark', innerHTML: icon('system') }); }
function renderShellBots() {
  const btn = $('#bot-switch'); const menu = $('#bot-menu');
  if (!btn || !menu) return;
  const bots = state.bots || [];
  const many = bots.length > 1;
  btn.classList.toggle('is-single', !many);
  if (many) btn.setAttribute('aria-haspopup', 'menu'); else { btn.removeAttribute('aria-haspopup'); menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  btn.setAttribute('aria-label', BOT_TITLE);
  if (menu.hidden) return;
  menu.innerHTML = bots.map(b => {
    const off = state.botReach?.[b.slug] === false || (b.state && b.state !== 'ready');
    return `<button type="button" class="bot-row${off ? ' is-offline' : ''}" role="menuitemradio" aria-checked="${b.slug === CURRENT_BOT}" data-bot-switch="${escapeHTML(b.slug)}">
      <span class="bot-row-av">${noAvatar(botAvatarSrc(b)) ? botRowMark().outerHTML : `<img alt="" src="${escapeHTML(botAvatarSrc(b))}" data-bot-av>`}</span><span class="bot-row-name">${escapeHTML(b.title)}</span>
      ${off ? '<span class="bot-off" role="img" aria-label="Offline"></span>' : ''}${b.slug === CURRENT_BOT ? `<span class="bot-row-check">${icon('check')}</span>` : ''}</button>`;
  }).join('') + `<div class="bot-menu-foot"><a class="bot-add" href="${VIEW_PATHS.newbot}" data-route="newbot" aria-label="New bot" title="New bot">${icon('plus')}</a></div>`;
  // A bot with no picture shows the neutral bot mark; a picture that failed once is not asked for again.
  menu.querySelectorAll('img[data-bot-av]').forEach(img => img.addEventListener('error', () => {
    try { const k = 'console.noavatar'; const a = JSON.parse(localStorage.getItem(k) || '[]'); if (!a.includes(img.src)) localStorage.setItem(k, JSON.stringify([...a, img.src].slice(-20))); } catch { /* asked again next time */ }
    img.replaceWith(botRowMark());
  }, { once: true }));
}
async function probeBots() {
  state.botReach = state.botReach || {};
  await Promise.all((state.bots || []).map(async b => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    try { const r = await fetch(`${b.api_base || HOME_API}/health`, { signal: ctl.signal, headers: { Accept: 'application/json' } }); state.botReach[b.slug] = r.ok; }
    catch { state.botReach[b.slug] = false; }
    finally { clearTimeout(t); }
  }));
  if (!$('#bot-menu')?.hidden) { const f = document.activeElement?.dataset?.botSwitch; renderShellBots(); if (f) $(`#bot-menu [data-bot-switch="${CSS.escape(f)}"]`)?.focus(); }
}
function closeBotMenu() { const m = $('#bot-menu'); if (m && !m.hidden) { m.hidden = true; $('#bot-switch')?.setAttribute('aria-expanded', 'false'); } }
document.addEventListener('click', event => {
  const btn = event.target.closest('#bot-switch');
  if (btn) {
    if (btn.classList.contains('is-single')) return;
    const m = $('#bot-menu'); m.hidden = !m.hidden; btn.setAttribute('aria-expanded', String(!m.hidden));
    if (!m.hidden) { renderShellBots(); probeBots(); m.querySelector('[aria-checked="true"]')?.focus(); }
    return;
  }
  if (!event.target.closest('#bot-menu')) closeBotMenu();
  else if (event.target.closest('.bot-add')) closeBotMenu();
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#bot-menu')?.hidden) { closeBotMenu(); $('#bot-switch')?.focus(); } });

const BOT_DOT = { ready: 'done', needs_login: 'pending', starting: 'running', down: 'failed' };
function renderBotSwitcher() {
  const host = $('#nav-bots-list');
  if (!host) return;
  const current = SELECTED_BOT?.slug || 'blatbot';
  host.innerHTML = (state.bots || []).map(b => `<a href="${VIEW_PATHS[state.activeView] || VIEW_PATHS.overview}" data-bot-switch="${escapeHTML(b.slug)}"${b.slug === current ? ' aria-current="true"' : ''}>${icon('system')}<span class="nav-text">${escapeHTML(b.title)}</span><span class="bot-dot dot-${BOT_DOT[b.state] || 'failed'}" aria-label="${escapeHTML((BOT_STATE[b.state] || [b.state])[0])}"></span></a>`).join('');
}

async function loadBotSwitcher() {
  try {
    const data = await homeApi('/instances');
    state.bots = data.instances || [];
    state.botOptions = data.options || {};
    state.machineKey = data.machine_key || '';
    duet.setUser((state.bots.find(b => b.slug === (SELECTED_BOT?.slug || 'blatbot')) || state.bots[0] || {}).owner);
    $$('[data-bot-title]').forEach(node => { node.textContent = BOT_TITLE; });
    renderNewBotChoices();
    renderShellBots();
  } catch { return; }
  // A bot named in the address (?bot=sample) is opened; a remembered bot that is gone is dropped.
  const wanted = new URLSearchParams(location.search).get('bot');
  const pick = wanted && state.bots.find(b => b.slug === wanted);
  if (pick && pick.slug !== CURRENT_BOT) { chooseBot(pick, location.pathname); return; }
  if (SELECTED_BOT && !state.bots.some(b => b.slug === SELECTED_BOT.slug)) { chooseBot(null, location.pathname); return; }
  renderBotSwitcher();
}

// The parts of a bot that are its own and chosen per bot. Each choice is a tile: the real
// organization's logo (or a stamp) and its name. The options and what works come from the API.
const BOT_CHOICES = [['machine', 'Machine'], ['agent', 'Agent'], ['memory', 'Memory']];
const NEW_BOT = {};
const CHOICE_FALLBACK = { machine: 'system', agent: 'dispatcher', memory: 'memory', key: 'permissions' };
function choiceMark(o, kind = '') {
  const found = kindIcon(o?.title, o?.name, o?.key, o?.logo);
  const name = o?.stamp || (found !== 'plug' ? found : (CHOICE_FALLBACK[kind] || 'plug'));
  return `<span class="conn-logo conn-stamp" aria-hidden="true">${icon(name)}</span>`;
}
function choiceGroup(kind, title, picked, slug = '') {
  // An option made for one bot (the team brain) is offered to that bot alone.
  const opts = (((state.botOptions || {})[kind]) || []).filter(o => (o.only ? o.only === slug : true));
  if (!opts.length) return '';
  const busy = state.botBusy === `cfg:${slug}`;
  // A built-in bot runs where it runs: its machine is shown, and only it is lit.
  const locked = kind === 'machine' && Boolean((state.bots || []).find(x => x.slug === slug)?.builtin);
  const tiles = opts.map(o => {
    const on = o.key === picked;
    // A target that is not set up yet opens where it is set up; it is never a dead tile.
    const unset = !o.available && kind === 'machine' && !locked;
    const off = (!o.available && !unset) || busy || (locked && !on);
    const attr = unset ? `data-bot-unset="${escapeHTML(o.key)}"` : `data-bot-choice="${escapeHTML(kind)}" data-value="${escapeHTML(o.key)}"${slug ? ` data-slug="${escapeHTML(slug)}"` : ''}`;
    return `<button type="button" class="conn-tile bot-tile${on ? ' is-picked' : ''}${unset ? ' is-unset' : ''}" role="radio" aria-checked="${on}" ${attr}${off ? ' disabled' : ''}>${choiceMark(o, kind)}<span>${escapeHTML(o.title)}</span></button>`;
  }).join('');
  const setup = kind === 'machine' ? machineSetup(opts) : '';
  return `<div class="bot-choice" role="radiogroup" aria-label="${escapeHTML(title)}"><h3 class="bot-choice-title">${escapeHTML(title)}</h3><div class="bot-choice-tiles">${tiles}</div>${setup}</div>`;
}
// The machine a person opened from an unset tile: an ssh host is set up here (host, user, and
// the server's public key to add on that host); a target that cannot hold a bot says why.
function machineSetup(opts) {
  const o = opts.find(x => x.key === state.machineSetup);
  if (!o) return '';
  if (!o.settable) return `<div class="bot-setup"><p class="bot-setup-why">${escapeHTML(o.title)}: ${escapeHTML(o.fit || 'cannot hold a bot')}</p></div>`;
  return `<div class="bot-setup" data-machine-form="${escapeHTML(o.key)}">
    <input name="host" placeholder="Host" aria-label="Host" value="${escapeHTML(o.host || '')}" required spellcheck="false">
    <input name="user" placeholder="User" aria-label="User" value="${escapeHTML(o.user || '')}" spellcheck="false">
    <div class="bot-login"><code class="conn-where" data-bot-cmd>${escapeHTML(state.machineKey || '')}</code><button type="button" class="button button-secondary button-small" data-bot-copy="key">${icon('notes')}Copy</button></div>
    <button type="button" class="button button-primary button-small" data-machine-save>${icon('check')}Save</button></div>`;
}
// A built-in bot's machine, agent and memory side by side, each its current value: a click on
// a value opens its choices beneath, and a choice is applied at once.
function builtinChoices(b) {
  const find = (kind, key) => (((state.botOptions || {})[kind]) || []).find(o => o.key === key);
  const groups = [
    ['machine', 'Machine', find('machine', b.machine) || { title: b.machine_title || b.machine, logo: '' }],
    ['agent', 'Agent', find('agent', b.agent) || { title: b.agent_title, logo: '' }],
    ['memory', 'Memory', find('memory', b.memory) || { title: b.memory_title, stamp: 'memory' }],
  ];
  const open = openPick(b);
  const lit = kind => open === kind || (kind === 'agent' && terminal.isOpen(b.slug));
  const tile = (kind, o) => `<button type="button" class="conn-tile bot-tile is-picked${lit(kind) ? ' is-open' : ''}" data-bot-pick="${kind}" data-slug="${escapeHTML(b.slug)}" aria-expanded="${lit(kind)}">${choiceMark(o, kind)}<span>${escapeHTML(o.title)}</span></button>`;
  const model = b.model ? `<div class="bot-chips"><button type="button" class="bot-chip is-picked${open === 'model' ? ' is-open' : ''}" data-bot-pick="model" data-slug="${escapeHTML(b.slug)}" aria-expanded="${open === 'model'}">${escapeHTML(b.model)}</button></div>` : '';
  const row = `<div class="bot-choices bot-choices-row">${groups.map(([kind, t, o]) => `<div class="bot-choice"><h3 class="bot-choice-title">${t}</h3><div class="bot-choice-tiles">${tile(kind, o)}</div>${kind === 'agent' ? model : ''}</div>`).join('')}</div>`;
  const titles = { machine: 'Machine', agent: 'Agent', memory: 'Memory' };
  const picker = open === 'model' ? modelGroup(b.agent, b.model, b.slug) : open ? choiceGroup(open, titles[open], b[open], b.slug) : '';
  return row + terminal.slot(b) + (picker ? `<div class="bot-picker">${picker}</div>` : '');
}
function openPick(b) {
  const [slug, kind] = String(state.openPick || '').split(':');
  return slug === b.slug ? kind : '';
}
// The owner as its name: a click opens the field where it is changed.
function ownerBlock(b) {
  if (!b.owner) return '';
  const open = openPick(b) === 'owner';
  const chip = `<button type="button" class="bot-chip is-picked${open ? ' is-open' : ''}" data-bot-pick="owner" data-slug="${escapeHTML(b.slug)}" aria-expanded="${open}">${escapeHTML(b.owner)}</button>`;
  const form = open ? `<form class="bot-key bot-owner" data-bot-owner="${escapeHTML(b.slug)}" autocomplete="off"><span></span><input name="owner" value="${escapeHTML(b.owner)}" aria-label="Owner" required pattern="[A-Za-z][A-Za-z0-9 .'-]{1,39}" spellcheck="false"><button type="submit" class="button button-primary button-small">${icon('check')}Save</button></form>` : '';
  return `<div class="bot-choice"><h3 class="bot-choice-title">Owner</h3><div class="bot-chips">${chip}</div>${form}</div>`;
}
// The bot's own contact identity: one row per channel, its logo, name and value. A missing one
// opens, on a click, the fields where it is entered and a link to where it is made.
function contactRows(b) {
  const rows = b.contacts || [];
  if (!rows.length) return '';
  const open = state.openContact || '';
  const body = rows.map(r => {
    const id = `${b.slug}:${r.kind}`;
    const isOpen = open === id && r.missing;
    const fields = isOpen ? `<div class="bot-contact-fields">${(r.fields || []).map(f => f.secret
        ? `<form class="bot-key" data-bot-secret="${escapeHTML(b.slug)}" data-name="${escapeHTML(f.name)}" autocomplete="off"><span></span><input type="password" name="value" placeholder="${escapeHTML(f.title)}" aria-label="${escapeHTML(f.title)}" required minlength="8" spellcheck="false" autocomplete="new-password"><button type="submit" class="button button-primary button-small">${icon('check')}Save</button></form>`
        : `<form class="bot-key" data-bot-value="${escapeHTML(b.slug)}" data-name="${escapeHTML(f.name)}" autocomplete="off"><span></span><input name="value" placeholder="${escapeHTML(f.title)}" aria-label="${escapeHTML(f.title)}" value="${escapeHTML(f.value || '')}" required spellcheck="false"><button type="submit" class="button button-primary button-small">${icon('check')}Save</button></form>`).join('')}
        ${r.where ? `<a class="button button-secondary button-small bot-where" href="${escapeHTML(r.where)}" target="_blank" rel="noopener">${icon('external')}${escapeHTML(new URL(r.where).hostname.replace(/^www\./, ''))}</a>` : ''}</div>` : '';
    return `<div class="bot-contact${r.missing ? ' is-missing' : ''}${isOpen ? ' is-open' : ''}"${r.missing ? ` data-bot-contact="${escapeHTML(id)}" role="button" tabindex="0" aria-expanded="${isOpen}"` : ''}>${choiceMark({ logo: r.logo, title: r.title, name: r.kind })}<span class="bot-contact-name">${escapeHTML(r.title)}</span><span class="bot-contact-value">${r.missing ? `<span class="state state-pending">Missing</span>` : escapeHTML(r.value)}</span></div>${fields}`;
  }).join('');
  return `<div class="bot-choice"><h3 class="bot-choice-title">Contact</h3><div class="bot-contacts">${body}</div></div>`;
}
// What the bot is connected to, from its own console API: the same list its Connections page
// shows, one row each with the service's own logo, and the way to add one.
function connectionMarks(b) {
  const list = (state.botConnections || {})[b.slug];
  const rows = (list || []).map(c => {
    const tools = (c.tools || []).length;
    const value = c.status && c.status !== 'connected' ? statusHTML('connection', c.status) : (tools || '');
    return `<div class="bot-contact bot-conn-row">${connLogo(c)}<span class="bot-contact-name">${escapeHTML(c.title || c.name)}</span><span class="bot-contact-value">${value}</span></div>`;
  }).join('');
  const add = `<button type="button" class="bot-contact bot-conn-add" data-bot-connections="${escapeHTML(b.slug)}"><span class="conn-logo conn-stamp" aria-hidden="true">${icon('plus')}</span><span class="bot-contact-name">Add</span><span class="bot-contact-value"></span></button>`;
  return `<div class="bot-choice"><h3 class="bot-choice-title">Connections</h3><div class="bot-contacts bot-conn-rows">${rows}${add}</div></div>`;
}
async function loadBotConnections(b) {
  state.botConnections = state.botConnections || {};
  state.botConnectionsTried = state.botConnectionsTried || {};
  if (state.botConnections[b.slug] || !b.api_base) return;
  // A bot that did not answer is asked again later, never in a loop.
  if (Date.now() - (state.botConnectionsTried[b.slug] || 0) < 15000) return;
  state.botConnectionsTried[b.slug] = Date.now();
  try {
    const r = await fetch(`${b.api_base}/connections`, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    state.botConnections[b.slug] = [...(d.added || []), ...(d.builtin || [])];
  } catch {
    window.setTimeout(() => { if (state.activeView === 'bots' && state.openBots.has(b.slug)) loadBotConnections(b); }, 15500);
    return;
  }
  renderBots();
}
function agentOf(key) { return (((state.botOptions || {}).agent) || []).find(o => o.key === key) || null; }
// The agent's models as small value chips under its tile; the picked one lit.
function modelGroup(agentKey, picked, slug = '') {
  const a = agentOf(agentKey);
  if (!a || !(a.models || []).length) return '';
  const busy = state.botBusy === `cfg:${slug}`;
  const chips = a.models.map(m => `<button type="button" class="bot-chip${m === picked ? ' is-picked' : ''}" role="radio" aria-checked="${m === picked}" data-bot-choice="model" data-value="${escapeHTML(m)}"${slug ? ` data-slug="${escapeHTML(slug)}"` : ''}${busy ? ' disabled' : ''}>${escapeHTML(m)}</button>`).join('');
  return `<div class="bot-choice" role="radiogroup" aria-label="Model"><h3 class="bot-choice-title">Model</h3><div class="bot-chips">${chips}</div></div>`;
}
// A key the bot's agent still needs: its logo, a one-time field and Save. A stored key shows only as done.
function keyFields(b) {
  const a = agentOf(b.agent);
  const keys = (a && a.keys) || [];
  if (!keys.length) return '';
  const rows = keys.map(k => {
    const missing = (b.missing || []).includes(k.name);
    const mark = choiceMark({ logo: k.logo, title: k.title }, 'key');
    return missing
      ? `<form class="bot-key" data-bot-secret="${escapeHTML(b.slug)}" data-name="${escapeHTML(k.name)}" autocomplete="off">${mark}<input type="password" name="value" placeholder="${escapeHTML(k.title)}" aria-label="${escapeHTML(k.title)}" required minlength="8" spellcheck="false" autocomplete="new-password"><button type="submit" class="button button-primary button-small">${icon('check')}Save</button></form>`
      : `<div class="bot-key is-set">${mark}<span class="bot-key-name">${escapeHTML(k.title)}</span>${icon('check')}</div>`;
  }).join('');
  return `<div class="bot-choice"><h3 class="bot-choice-title">Keys</h3><div class="bot-keys">${rows}</div></div>`;
}
function renderNewBotChoices() {
  const host = $('#bot-form-choices');
  if (!host) return;
  const def = kind => (((state.botOptions || {})[kind]) || []).find(o => o.default)?.key || '';
  const agentKey = NEW_BOT.agent || def('agent');
  host.innerHTML = BOT_CHOICES.map(([kind, title]) => choiceGroup(kind, title, NEW_BOT[kind] || def(kind))
    + (kind === 'agent' ? modelGroup(agentKey, NEW_BOT.model || agentOf(agentKey)?.default_model || '') : '')).join('');
}
function botChoices(b) {
  loadBotConnections(b);
  const extra = `<div class="bot-choices">${contactRows(b)}${connectionMarks(b)}</div>`;
  if (b.builtin) return builtinChoices(b) + extra;
  return `<div class="bot-choices">${BOT_CHOICES.map(([kind, title]) => choiceGroup(kind, title, b[kind], b.slug)
    + (kind === 'agent' ? modelGroup(b.agent, b.model, b.slug) + keyFields(b) : '')).join('')}</div>` + extra;
}

function botRow(b) {
  const open = state.openBots.has(b.slug);
  const [word, tone] = BOT_STATE[b.state] || [stateWord(b.state, 'bot'), 'neutral'];
  const confirm = state.botBusy === `confirm:${b.slug}`;
  const login = b.login_command
    ? `<div class="bot-login${b.signed_in ? ' is-done' : ''}"><code class="conn-where" data-bot-cmd>${escapeHTML(b.login_command)}</code><button type="button" class="button button-secondary button-small" data-bot-copy="${escapeHTML(b.slug)}">${icon(b.signed_in ? 'check' : 'notes')}${b.signed_in ? 'Signed in' : 'Copy'}</button></div>`
    : '';
  const values = ownerBlock(b);
  const remove = b.builtin ? '' : `<div class="conn-actions"><button type="button" class="button button-quiet button-small" data-bot-remove="${escapeHTML(b.slug)}" ${state.botBusy === b.slug ? 'disabled' : ''}>${icon('trash')}${confirm ? 'Remove?' : 'Remove'}</button></div>`;
  const detail = open ? `<div class="conn-detail">${login}${botChoices(b)}<div class="bot-choices">${values}</div>${remove}</div>` : '';
  return `<article class="card conn-row${open ? ' is-open' : ''}" data-bot="${escapeHTML(b.slug)}">
    <header class="title-bar conn-head" data-bot-toggle aria-expanded="${open}">${botMark(b)}<h2 class="conn-name">${escapeHTML(b.title)}</h2><span class="state state-${tone}">${escapeHTML(word)}</span></header>${detail}</article>`;
}

// The Bot page is about the bot chosen on the main screen only: its own card, open, and nothing of the others.
function renderBots() {
  const host = $('#bots-list');
  if (!host) return;
  host.setAttribute('aria-busy', 'false');
  state.openBots.add(CURRENT_BOT);
  host.innerHTML = (state.bots || []).filter(b => b.slug === CURRENT_BOT).map(botRow).join('');
  terminal.mount();
}

async function refreshBots({ throwOnError = false, quiet = false } = {}) {
  try {
    const data = await homeApi('/instances');
    state.bots = data.instances || [];
    state.botOptions = data.options || state.botOptions || {};
    state.machineKey = data.machine_key || state.machineKey || '';
    renderNewBotChoices();
    renderBots();
    renderBotSwitcher();
  } catch (error) {
    if (throwOnError) throw error;
    if (!quiet) showNotice(`Bots not refreshed: ${error.message}`, 'error');
  }
}

function toggleBotDrawer(force) {
  const drawer = $('#bots-add');
  const open = force ?? !drawer.classList.contains('is-open');
  drawer.classList.toggle('is-open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  $('#add-bot').setAttribute('aria-expanded', String(open));
  if (open) window.setTimeout(() => $('#bot-form input[name="name"]')?.focus(), 120);
}

let botWatch = null;
function watchBots() {
  window.clearTimeout(botWatch);
  const restarting = Date.now() < (state.botRestartUntil || 0);
  const waiting = restarting || (state.bots || []).some(b => !b.builtin && b.state !== 'ready');
  if (!waiting || state.activeView !== 'bots') return;
  botWatch = window.setTimeout(async () => { await refreshBots({ quiet: restarting }); watchBots(); }, restarting ? 3000 : 4000);
}

$('#refresh-bots')?.addEventListener('click', () => refreshBots());
$('#bot-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form).entries());
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true; form.classList.add('is-busy');
  try {
    const result = await homePost('/instances/create', { name: data.name, owner: data.owner || '', ...NEW_BOT });
    form.reset();
    for (const k of Object.keys(NEW_BOT)) delete NEW_BOT[k];
    renderNewBotChoices();
    state.bots = result.instances || state.bots;
    // A new bot is chosen at once and opens on its own Bot page, where it is set up.
    if (result.created) { chooseBot(result.created, VIEW_PATHS.bots); return; }
    renderBots();
    watchBots();
  } catch (error) {
    showNotice(error.message, 'error', 8000);
  } finally {
    button.disabled = false; form.classList.remove('is-busy');
  }
});

document.addEventListener('click', async event => {
  const save = event.target.closest('[data-machine-save]');
  if (!save) return;
  event.preventDefault();
  const mform = save.closest('[data-machine-form]');
  const data = { host: mform.querySelector('[name="host"]').value, user: mform.querySelector('[name="user"]').value };
  mform.classList.add('is-busy');
  try {
    const result = await homePost('/instances/machine', { key: mform.dataset.machineForm, host: data.host, user: data.user });
    state.bots = result.instances || state.bots;
    state.botOptions = result.options || state.botOptions;
    state.machineSetup = '';
  } catch (error) {
    showNotice(error.message, 'error', 8000);
  } finally {
    renderNewBotChoices(); renderBots();
  }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-bot-secret], [data-bot-value]');
  if (!form) return;
  event.preventDefault();
  const isValue = form.hasAttribute('data-bot-value');
  const slug = form.dataset.botSecret || form.dataset.botValue, name = form.dataset.name;
  const input = form.querySelector('input[name="value"]');
  const value = input.value;
  input.value = '';
  state.botBusy = `cfg:${slug}`; form.classList.add('is-busy');
  try {
    const result = await homePost(isValue ? '/instances/value' : '/instances/secret', { slug, name, value });
    state.bots = result.instances || state.bots;
  } catch (error) {
    showNotice(error.message, 'error', 8000);
  } finally {
    state.botBusy = ''; renderBots(); watchBots();
  }
});

// One change to one bot, from its card. A built-in bot restarts a few seconds after the answer;
// the card shows it starting and follows it until it answers again.
async function configureBot(slug, change) {
  state.botBusy = `cfg:${slug}`; state.openPick = ''; renderBots();
  try {
    const result = await homePost('/instances/configure', { slug, ...change });
    state.bots = result.instances || state.bots;
    if (result.configured?.restarting) {
      state.botRestartUntil = Date.now() + 60000;
      const row = state.bots.find(x => x.slug === slug);
      if (row) row.state = 'starting';
    }
  } catch (error) {
    showNotice(error.message, 'error', 8000);
  } finally {
    state.botBusy = ''; renderBots(); renderBotSwitcher(); watchBots();
  }
}

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-bot-owner]');
  if (!form) return;
  event.preventDefault();
  const owner = String(new FormData(form).get('owner') || '').trim();
  if (owner) await configureBot(form.dataset.botOwner, { owner });
});

afterFirstView(loadBotSwitcher);

document.addEventListener('click', async event => {
  const sw = event.target.closest('[data-bot-switch]');
  if (sw) {
    event.preventDefault(); event.stopPropagation();
    const b = (state.bots || []).find(x => x.slug === sw.dataset.botSwitch);
    if (b && b.slug !== (SELECTED_BOT?.slug || 'blatbot')) chooseBot(b);
    return;
  }
  const contact = event.target.closest('[data-bot-contact]');
  if (contact && !event.target.closest('form, a, input, button')) {
    state.openContact = state.openContact === contact.dataset.botContact ? '' : contact.dataset.botContact;
    renderBots();
    return;
  }
  const conn = event.target.closest('[data-bot-connections]');
  if (conn) {
    const b = (state.bots || []).find(x => x.slug === conn.dataset.botConnections);
    if (!b) return;
    try {
      if (b.slug === 'blatbot') localStorage.removeItem(BOT_KEY);
      else localStorage.setItem(BOT_KEY, JSON.stringify({ slug: b.slug, title: b.title, api_base: b.api_base, events_url: b.events_url }));
    } catch { /* storage off */ }
    location.href = VIEW_PATHS.connections;
    return;
  }
  const unset = event.target.closest('[data-bot-unset]');
  if (unset) {
    event.preventDefault();
    state.machineSetup = state.machineSetup === unset.dataset.botUnset ? '' : unset.dataset.botUnset;
    renderNewBotChoices(); renderBots();
    return;
  }
  const choice = event.target.closest('[data-bot-choice]');
  if (choice) {
    event.preventDefault();
    const kind = choice.dataset.botChoice, value = choice.dataset.value, slug = choice.dataset.slug;
    if (!slug) { NEW_BOT[kind] = value; if (kind === 'agent') delete NEW_BOT.model; renderNewBotChoices(); return; }
    const b = (state.bots || []).find(x => x.slug === slug);
    if (!b || b[kind] === value) return;
    await configureBot(slug, { [kind]: value });
    return;
  }
  const pick = event.target.closest('[data-bot-pick]');
  if (pick) {
    // The Agent tile opens the bot's runner terminal, where its agent is set up.
    const tb = pick.dataset.botPick === 'agent' && (state.bots || []).find(x => x.slug === pick.dataset.slug);
    if (tb && tb.terminal) {
      state.openPick = '';
      if (terminal.isOpen(tb.slug)) terminal.close(); else { renderBots(); terminal.open(tb); }
      renderBots();
      return;
    }
    const key = `${pick.dataset.slug}:${pick.dataset.botPick}`;
    state.openPick = state.openPick === key ? '' : key;
    renderBots();
    return;
  }
  const copy = event.target.closest('[data-bot-copy]');
  if (copy) {
    const text = copy.closest('.bot-login')?.querySelector('[data-bot-cmd]')?.textContent || '';
    try { await navigator.clipboard.writeText(text); copy.classList.add('is-copied'); window.setTimeout(() => copy.classList.remove('is-copied'), 1200); }
    catch { const range = document.createRange(); range.selectNodeContents(copy.previousElementSibling); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range); }
    return;
  }
  const remove = event.target.closest('[data-bot-remove]');
  if (remove) {
    const slug = remove.dataset.botRemove;
    if (state.botBusy !== `confirm:${slug}`) { state.botBusy = `confirm:${slug}`; renderBots(); return; }
    state.botBusy = slug; renderBots();
    try {
      const result = await homePost('/instances/remove', { slug });
      state.openBots.delete(slug);
      state.bots = result.instances || [];
    } catch (error) {
      showNotice(error.message, 'error', 8000);
    } finally {
      state.botBusy = ''; renderBots();
    }
    return;
  }
  const toggle = event.target.closest('[data-bot-toggle]');
  if (toggle) {
    const slug = toggle.closest('[data-bot]').dataset.bot;
    if (state.openBots.has(slug)) state.openBots.delete(slug); else state.openBots.add(slug);
    if (state.botBusy.startsWith('confirm:')) state.botBusy = '';
    renderBots();
    watchBots();
  }
});
