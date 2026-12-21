// The event inbox read as an inbox (owner, 2026-12-21: "event inbox should read like... an actual inbox. like casual
// rows", "keep it nice and sleek"), laid out as the decision inbox he likes: plain word tabs by what he must do, small
// named logo chips by where it came from, then one calm surface of thin rows on fixed columns under plain day
// headings. A row: a dot only when it needs him; the real logo of where it came from (a chat service, a coding agent,
// the console, or Blatbot's own picture for what it raised itself); who, with a muted bit of where; the words, muted;
// its status word (the console's one status style) only when it is not simply finished; the time. A row that needs
// him is brighter and heavier, one dealt with dimmer. A click opens it in place: its name, a few fact chips, what was
// said as a message, and one named action when there is something to do.
// Pure functions: console.js hands in its helpers (esc, clean, status, ...) and draws what these return.
import { logoFor } from './logos.js?v=tools2';

// Which state an event shows, or none when it is simply finished. The word and tone are the console's own table
// for an inbox event (statusHTML('event', state) in console.js).
export function eventState(event) {
  const status = String(event?.status || '');
  if (status === 'failed') return 'failed';
  if (event?.held) return 'held';
  return ['running', 'pending', 'open'].includes(status) ? status : null;
}
// What he must do about it: needs (it waits on him: a request held for his go), live (still moving), failed, closed.
export function standing(event) {
  const s = eventState(event);
  if (s === 'held') return 'needs';
  if (s === 'failed') return 'failed';
  if (s) return 'live';
  return 'closed';
}

// The tabs: plain words by what he must do, no counts.
export const INBOX_TABS = [['all', 'All'], ['needs', 'Needs you'], ['live', 'In progress'], ['failed', 'Failed'], ['closed', 'Closed']];

// Where it came from: a chat service or coding agent by its real logo, the console by its own mark, and everything
// Blatbot raised itself (a follow-up, a proof review, a goal, an answer, a watched source) by Blatbot's picture.
const CHANNEL = { telegram: ['telegram', 'Telegram'], imessage: ['imessage', 'iMessage'], whatsapp: ['whatsapp', 'WhatsApp'],
  'claude code session': ['claude', 'Claude Code'], session: ['claude', 'Claude Code'] };
export function sourceOf(event) {
  const surface = String(event?.surface || '').trim().toLowerCase();
  const hit = CHANNEL[surface];
  const logo = hit ? logoFor(hit[0]) : '';
  if (logo) return { key: hit[0], name: hit[1], logo };
  if (surface === 'console') return { key: 'console', name: 'Console', logo: '/static/brand.svg' };
  return { key: 'bot', name: '', bot: true };
}

// Every event of every lane in one list, newest first, each with the lane it came in on; the tab and the source chip
// filter it.
export function inboxEvents(data, { tab = 'all', source = 'all' } = {}) {
  const out = [];
  for (const lane of data?.lanes || []) {
    for (const event of lane.events || []) {
      if (tab !== 'all' && standing(event) !== tab) continue;
      if (source !== 'all' && sourceOf(event).key !== source) continue;
      out.push({ event, lane });
    }
  }
  return out.sort((a, b) => (Number(b.event.created_at) || 0) - (Number(a.event.created_at) || 0) || (Number(b.event.id) || 0) - (Number(a.event.id) || 0));
}
// The sources in the list, in a fixed order, for the chips.
const SOURCE_ORDER = ['telegram', 'imessage', 'whatsapp', 'claude', 'console', 'bot'];
export function presentSources(data) {
  const seen = new Map();
  for (const lane of data?.lanes || []) for (const event of lane.events || []) { const s = sourceOf(event); if (!seen.has(s.key)) seen.set(s.key, s); }
  return SOURCE_ORDER.filter(k => seen.has(k)).map(k => seen.get(k));
}

const OWNER_LANES = new Set(['owner', 'console:owner']);
// Who it came from and a muted bit of where: the sender a message names (else its chat), with the chat after it when
// that is somewhere else; Blatbot itself, with what kind of thing it raised; a coding session by its agent's name.
export function whoOf(event, lane, botTitle = 'Blatbot') {
  const label = String(lane?.label || '').trim();
  const nameless = !label || label === 'Someone';
  const where = String(event?.where || '').trim();
  const src = sourceOf(event);
  if (event?.kind === 'message') {
    const who = String(event.from || '').trim() || (nameless ? 'Someone' : label);
    // The chat after the name only when it is somewhere else (not the sender's own chat under a longer name).
    const same = !where || where === 'Someone' || where.toLowerCase().startsWith(who.toLowerCase()) || who.toLowerCase().startsWith(where.toLowerCase());
    return { who, where: same ? '' : where };
  }
  if (src.bot) return { who: botTitle, where: String(event?.kind_label || '').trim() };
  if (src.key === 'claude') return { who: src.name, where: '' };
  return { who: nameless || OWNER_LANES.has(String(lane?.lane || '')) ? String(event?.kind_label || label || 'Someone') : label, where: '' };
}

// The rows' words: one line with every break made a space; the bot's own mention and a link's path are not words
// for a row, and a bracketed aside is left for the opened row, so the page's fit (fitWords) never ends inside one.
const BOT_MENTION = /(^|\s)@\w*bot\b[,:]?/gi;
export function firstWords(text) {
  const said = String(text || '').replace(BOT_MENTION, '$1').replace(/\bhttps?:\/\/(?:www\.)?([^/\s?#]+)\S*/gi, '$1');
  const bare = said.replace(/\s*\([^()]*\)?/g, ' ').replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  return bare || said.replace(/\s+/g, ' ').trim();
}

// A failure leads to the page that holds what failed: the one action of an opened failed event.
const FIX_PAGE = { goal: ['goals', 'Open in Goals'], timer: ['timers', 'Open in Upcoming'], schedule: ['timers', 'Open in Upcoming'], proof: ['approvals', 'Open in Approvals'] };
export function fixPage(event) {
  if (String(event?.status || '') !== 'failed') return null;
  const [route, label] = FIX_PAGE[event.kind] || ['runs', 'Open in Runs'];
  return { route, label };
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
// The time at the right, under its day heading: "8 min ago" within the hour, then the clock time.
export function whenText(at, now = Date.now()) {
  const ms = Number(at) * 1000;
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const ago = Math.max(0, now - ms) / 1000;
  if (ago < 60) return 'Just now';
  if (ago < 3600) return `${Math.floor(ago / 60)} min ago`;
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function markHTML(src, h) {
  if (src.logo) return `<span class="ib-mark is-logo"><img src="${h.esc(src.logo)}" alt="" width="20" height="20" loading="lazy"></span>`;
  return `<span class="ib-mark is-bot">${h.botAvatar ? `<img src="${h.esc(h.botAvatar)}" alt="" width="24" height="24" loading="lazy">` : ''}</span>`;
}

// The bar above the list: the tabs at the left, the source chips (logo and name) at the right.
export function barHTML(data, view, esc) {
  const tabs = INBOX_TABS.map(([key, word]) => `<button type="button" class="ib-tab" data-ib-tab="${key}" aria-pressed="${key === view.tab}">${esc(word)}</button>`).join('');
  const sources = presentSources(data);
  const chip = (key, inner, name) => `<button type="button" class="ib-chip" data-ib-source="${key}" aria-pressed="${key === view.source}">${inner}<span>${esc(name)}</span></button>`;
  const chips = sources.length > 1 ? [chip('all', '', 'All'), ...sources.map(s => chip(s.key, s.logo
    ? `<img src="${esc(s.logo)}" alt="" width="14" height="14">`
    : (view.botAvatar ? `<img class="is-bot" src="${esc(view.botAvatar)}" alt="" width="14" height="14">` : ''), s.name || view.botTitle || 'Blatbot'))].join('') : '';
  // In a narrow window the same choice is one named menu, so the bar never runs past the page.
  const menu = sources.length > 1 ? `<select class="ib-source-menu" data-ib-source-menu aria-label="From"><option value="all"${view.source === 'all' ? ' selected' : ''}>Every source</option>${sources.map(s => `<option value="${s.key}"${view.source === s.key ? ' selected' : ''}>${esc(s.name || view.botTitle || 'Blatbot')}</option>`).join('')}</select>` : '';
  return `<nav class="ib-tabs" aria-label="Inbox">${tabs}</nav>${chips ? `<div class="ib-chips" role="group" aria-label="From">${chips}${menu}</div>` : ''}`;
}

// The list: day headings and rows. `h` carries the page's helpers: esc, clean, status (the status word of a state),
// open (the ids opened), body (the opened part of one row), now, botAvatar, botTitle.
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
  const st = eventState(event);
  const stand = standing(event);
  const { who, where } = whoOf(event, lane, h.botTitle);
  const text = firstWords(h.clean(event.preview));
  return `<div class="ib-row is-${stand}${open ? ' is-open' : ''}" data-ev="${id}">
    <button type="button" class="ib-line" data-ib-toggle="${id}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="ib-open-${id}"><span class="ib-dot${stand === 'needs' ? ' is-on' : ''}"></span>${markHTML(sourceOf(event), h)}<span class="ib-who"><b class="row-who">${h.esc(who)}</b>${where ? `<i class="row-who">${h.esc(where)}</i>` : ''}</span><span class="row-title">${h.esc(text)}</span><span class="ib-state">${st ? h.status(st) : ''}</span><time datetime="${h.esc(new Date(Number(event.created_at) * 1000 || 0).toISOString())}">${h.esc(whenText(event.created_at, h.now))}</time></button>
    <div class="ib-open" id="ib-open-${id}"${open ? '' : ' inert'}><div class="ib-open-inner">${open ? h.body(event, lane) : ''}</div></div>
  </div>`;
}

// What a row opens to: its name, a few fact chips, what was said as a message (the mark, the name, the time and the
// chat at the right; the whole words; a proof's pictures), Blatbot's own line when it failed, and one named action.
export function openedHTML(event, lane, h) {
  const src = sourceOf(event);
  const { who, where } = whoOf(event, lane, h.botTitle);
  const said = h.whole ?? h.clean(event.preview);
  const chips = [
    src.bot ? '' : src.name || h.surfaceWord(event.surface),
    src.bot ? '' : where,
    String(event.kind_label || '').startsWith('Added to ') ? event.kind_label : '',
    Number(event.attempts) > 1 ? `Tried ${event.attempts} times` : '',
  ].filter(Boolean);
  const quote = event.quote ? `<blockquote class="ib-quote">${h.esc(h.clean(event.quote))}</blockquote>` : '';
  const pics = (event.pictures || []).filter(p => p && p.caption);
  const pictures = pics.length ? `<ul class="ib-pictures">${pics.map(p => `<li>${h.icon('image')}<span>${h.esc(p.caption)}</span></li>`).join('')}</ul>` : '';
  const head = (mark, name, at, right = '') => `<div class="ib-msg-head">${mark}<b>${h.esc(name)}</b><time>${h.esc(at ? h.formatTime(at) : '')}</time>${right ? `<span class="ib-msg-src">${h.esc(right)}</span>` : ''}</div>`;
  const message = `<div class="ib-msg">${head(markHTML(src, h), who, event.created_at, src.bot ? '' : where)}${quote}${said ? `<div class="ib-said">${h.esc(said)}</div>` : ''}${pictures}</div>`;
  const failure = event.error ? `<div class="ib-msg is-bot">${head(markHTML({ bot: true }, h), h.botTitle || 'Blatbot', event.finished_at || event.created_at)}<p class="ib-error">${h.esc(h.clean(event.error) || event.error)}</p></div>` : '';
  const fix = fixPage(event);
  const action = fix && h.paths?.[fix.route] ? `<div class="ib-actions"><a class="button button-primary" href="${h.esc(h.paths[fix.route])}" data-route="${h.esc(fix.route)}">${h.esc(fix.label)}</a></div>` : '';
  // Its name: what Blatbot raised, or who said it (the inbox record carries no shorter name of its own).
  return `<h4 class="ib-name">${h.esc(src.bot && where ? where : who)}</h4>
    ${chips.length ? `<div class="ib-facts">${chips.map(c => `<span class="ib-fact">${h.esc(c)}</span>`).join('')}</div>` : ''}
    ${message}${failure}${action}`;
}

// How many rows show before More; More shows this many again.
export const INBOX_PAGE = 60;
