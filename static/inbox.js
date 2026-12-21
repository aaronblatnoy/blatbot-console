// The event inbox read as an inbox (owner, 2026-12-21: "event inbox should read like... an actual inbox. like casual
// rows", "keep it nice and sleek"). One flat list of thin rows on one surface, newest first, under plain day
// headings. A row at rest is one line in the same columns every time: who it came from as a mark, their name, the
// first words of the message, its status word only when the event is not simply finished, and the time. A click opens the
// row in place: the whole message and what the record holds about it. Everything shown comes from GET /inbox.
// Pure functions: console.js hands in its helpers and draws what these return.
import { logoFor } from './logos.js?v=tools2';

// The event's status, as the one status style of the console (a plain word coloured by tone, in its own column),
// derived here from the inbox event's own record. Drawn only when the event is not simply finished.
export const INBOX_STATUS_WORDS = {
  failed: { word: 'Failed', tone: 'bad' },
  held: { word: 'Held', tone: 'wait' },
  running: { word: 'Working', tone: 'run' },
  pending: { word: 'Queued', tone: 'run' },
  open: { word: 'Open', tone: 'run' },
};

export function eventStatus(event) {
  const status = String(event?.status || '');
  if (status === 'failed') return INBOX_STATUS_WORDS.failed;
  if (event?.held) return INBOX_STATUS_WORDS.held;
  return INBOX_STATUS_WORDS[status] || null;
}

// The tabs the page had before (Source and Status); the Source tabs show only kinds that are in the list.
export const INBOX_KINDS = [['all', 'All'], ['message', 'Messages'], ['timer', 'Follow-ups'], ['schedule', 'Schedules'], ['webhook', 'Webhooks'], ['approval', 'Your answers']];
export const INBOX_STATUSES = [['all', 'All'], ['open', 'Open'], ['done', 'Done'], ['failed', 'Failed']];

export function statusGroup(event) {
  const s = String(event?.status || '');
  return s === 'pending' || s === 'running' || s === 'open' ? 'open' : s;
}

// Every event of every lane in one list, newest first, each with the lane it came in on.
export function inboxEvents(data, { kind = 'all', status = 'all' } = {}) {
  const out = [];
  for (const lane of data?.lanes || []) {
    for (const event of lane.events || []) {
      if (kind !== 'all' && event.kind !== kind) continue;
      if (status !== 'all' && statusGroup(event) !== status) continue;
      out.push({ event, lane });
    }
  }
  return out.sort((a, b) => (Number(b.event.created_at) || 0) - (Number(a.event.created_at) || 0) || (Number(b.event.id) || 0) - (Number(a.event.id) || 0));
}

export function presentKinds(data) {
  const kinds = new Set((data?.lanes || []).flatMap(lane => (lane.events || []).map(e => e.kind)));
  return INBOX_KINDS.filter(([value]) => value === 'all' || kinds.has(value));
}

const OWNER_LANES = new Set(['owner', 'console:owner']);
// Who it came from: the sender a message names, else the chat it came in on; an event that is not a message and
// came in on no named chat is named for what it is (Timer, Proof, Goal).
export function whoOf(event, lane) {
  const label = String(lane?.label || '').trim();
  const nameless = !label || label === 'Someone';
  if (event?.kind === 'message') return String(event.from || '').trim() || label || 'Someone';
  if (nameless || OWNER_LANES.has(String(lane?.lane || ''))) return String(event?.kind_label || '').trim() || label || 'Someone';
  return label;
}

// The mark: the real logo of the channel it came through (Telegram, iMessage, WhatsApp, a Claude Code session),
// the console's own mark for a message written in the console, and otherwise one engraved stamp that pictures
// what the event is. Never a letter.
const CHANNEL_LOGO = { telegram: 'telegram', imessage: 'imessage', whatsapp: 'whatsapp', 'claude code session': 'claude', session: 'claude' };
const KIND_MARKS = {
  timer: 'M12 8.2V12l2.6 1.6',
  schedule: 'M8.6 10.6a3.6 3.6 0 0 1 6.3-1.6M15.4 13.4a3.6 3.6 0 0 1-6.3 1.6M15 7.4v1.8h-1.8M9 16.6v-1.8h1.8',
  proof: 'M8 8.8h8v6.4H8zM8 13.8l2.4-2.2 1.9 1.7 1.5-1.3L16 13.8',
  goal: 'M9.4 16.4V7.6M9.4 8h5.4l-1.3 1.9 1.3 1.9H9.4',
  external: 'M12 7.6v5.2M9.8 10.6 12 12.8l2.2-2.2M8.2 15.6h7.6',
  webhook: 'M12 7.6v5.2M9.8 10.6 12 12.8l2.2-2.2M8.2 15.6h7.6',
  answer: 'M8.6 12.4l2.4 2.4 4.4-4.8',
  approval: 'M8.6 12.4l2.4 2.4 4.4-4.8',
  session: 'M8.4 9.6l2.4 2.4-2.4 2.4M12.4 14.6h3.2',
  message: 'M8 9h8v5h-4.4L9.2 16v-2H8z',
};
export function markOf(event) {
  const surface = String(event?.surface || '').trim().toLowerCase();
  const product = CHANNEL_LOGO[surface];
  const src = product ? logoFor(product) : '';
  if (src) return { logo: src, name: event.surface };
  if (surface === 'console') return { logo: '/static/brand.svg', name: 'Console' };
  const kind = String(event?.kind || '');
  return { stamp: KIND_MARKS[kind] || 'M12 11.9v.2', name: String(event?.kind_label || kind || '') };
}

const DAY = 86400000;
function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
// Plain day headings: Today, Yesterday, then the date (with its year only when it is not this year).
export function dayLabel(at, now = Date.now()) {
  const ms = Number(at) * 1000;
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const diff = Math.round((startOfDay(now) - startOfDay(ms)) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
export function clockTime(at) {
  const ms = Number(at) * 1000;
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// One line of text at rest: the words with every line break and run of spaces made one space. The page fits it
// to its column on a whole word (fitWords in duet.js reads .row-title).
// A mention of the bot itself ("@sample_bot") is how a group message reached it, not part of what was said.
const BOT_MENTION = /(^|\s)@\w*bot\b[,:]?/gi;
// An aside in brackets ("(4 pictures: ...)") is left for the opened row, so a cut never ends on an open bracket.
export function firstWords(text) {
  // A link is one long word: at rest it is its site's name, so it never shows cut mid-word.
  const said = String(text || '').replace(BOT_MENTION, '$1').replace(/\bhttps?:\/\/(?:www\.)?([^\/\s?#]+)\S*/gi, '$1');
  const bare = said.replace(/\s*\([^()]*\)?/g, ' ').replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  return bare || said.replace(/\s+/g, ' ').trim();
}

// A failure leads to the page that holds what failed.
const FIX_PAGE = { goal: ['goals', 'Goals'], timer: ['timers', 'Upcoming'], schedule: ['timers', 'Upcoming'], proof: ['approvals', 'Approvals'] };
export function fixPage(event) {
  if (String(event?.status || '') !== 'failed') return null;
  const [route, label] = FIX_PAGE[event.kind] || ['runs', 'Runs'];
  return { route, label };
}

function stampSVG(path) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle class="in" cx="12" cy="12" r="8"/><path d="${path}"/></svg>`;
}
export function statusHTML(spec, esc) {
  return spec ? `<span class="st" data-tone="${spec.tone}">${esc(spec.word)}</span>` : '';
}
export function markHTML(mark, esc) {
  if (mark.logo) return `<span class="ib-mark" title="${esc(mark.name)}"><img src="${esc(mark.logo)}" alt="" loading="lazy"></span>`;
  return `<span class="ib-mark is-stamp" title="${esc(mark.name)}">${stampSVG(mark.stamp)}</span>`;
}

// The list: day headings and rows. `h` carries the page's helpers: esc, clean (what a row may show of a text),
// open (the ids opened), body (the opened part of one row), now.
export function inboxListHTML(items, h) {
  const out = [];
  let day = null;
  for (const { event, lane } of items) {
    const label = dayLabel(event.created_at, h.now);
    if (label !== day) { day = label; out.push(`<h3 class="ib-day">${h.esc(label)}</h3>`); }
    out.push(inboxRowHTML(event, lane, h));
  }
  return out.join('');
}

export function inboxRowHTML(event, lane, h) {
  const id = Number(event.id);
  const open = h.open?.has(id);
  const text = firstWords(h.clean(event.preview));
  const spec = eventStatus(event);
  return `<div class="ib-row${open ? ' is-open' : ''}" data-ev="${id}">
    <button type="button" class="ib-line" data-ib-toggle="${id}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="ib-open-${id}">${markHTML(markOf(event), h.esc)}<span class="row-who">${h.esc(whoOf(event, lane))}</span><span class="row-title">${h.esc(text)}</span><span class="ib-state">${statusHTML(spec, h.esc)}</span><time datetime="${h.esc(new Date(Number(event.created_at) * 1000 || 0).toISOString())}">${h.esc(clockTime(event.created_at))}</time></button>
    <div class="ib-open" id="ib-open-${id}"${open ? '' : ' inert'}><div class="ib-open-inner">${open ? h.body(event, lane) : ''}</div></div>
  </div>`;
}

// What a row opens to: the whole message (prose runs over lines only here), what it replied to, the pictures a
// proof carried, and the record's facts about it as named values.
export function openedHTML(event, lane, h) {
  const said = h.whole ?? h.clean(event.preview);
  const quote = event.quote ? `<blockquote class="ib-quote">${h.esc(h.clean(event.quote))}</blockquote>` : '';
  const pics = (event.pictures || []).filter(p => p && p.caption);
  const pictures = pics.length ? `<ul class="ib-pictures">${pics.map(p => `<li>${h.icon('image')}<span>${h.esc(p.caption)}</span></li>`).join('')}</ul>` : '';
  const where = String(event.where || '').trim();
  const facts = [
    ['Channel', h.surfaceWord(event.surface)],
    ['Chat', where && where !== whoOf(event, lane) && where !== 'Someone' ? where : ''],
    ['Kind', event.kind_label && event.kind_label !== whoOf(event, lane) ? event.kind_label : ''],
    ['Came in', event.created_at ? h.formatTime(event.created_at) : ''],
    ['Handled', event.finished_at ? h.formatTime(event.finished_at) : ''],
    ['Tries', Number(event.attempts) > 1 ? String(event.attempts) : ''],
  ].filter(([, v]) => v);
  const error = event.error ? `<p class="ib-error">${h.esc(h.clean(event.error) || event.error)}</p>` : '';
  const fix = fixPage(event);
  const go = fix && h.paths?.[fix.route] ? `<p class="ib-go"><a class="button button-secondary button-small" href="${h.esc(h.paths[fix.route])}" data-route="${h.esc(fix.route)}">${h.esc(fix.label)}</a></p>` : '';
  return `${quote}${said ? `<div class="ib-said">${h.esc(said)}</div>` : ''}${pictures}${error}${go}
    <dl class="ib-facts">${facts.map(([k, v]) => `<div><dt>${h.esc(k)}</dt><dd>${h.esc(v)}</dd></div>`).join('')}</dl>`;
}

// How many rows show before More; More shows this many again.
export const INBOX_PAGE = 60;
