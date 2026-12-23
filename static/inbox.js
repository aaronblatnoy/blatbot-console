// The event inbox read as an inbox (owner, 2026-12-21: "event inbox should read like... an actual inbox. like casual
// rows", "keep it nice and sleek"), laid out as the decision inbox he likes: plain word tabs by what he must do, small
// named logo chips by where it came from, then one calm surface of thin rows on fixed columns under plain day
// headings. A row: a dot only when it needs him; the real logo of where it came from (a chat service, a coding agent,
// the console, or Blatbot's own picture for what it raised itself); who, with a muted bit of where; the words, muted;
// its status word (the console's one status style) only when it is not simply finished; the time. A row that needs
// him is brighter and heavier, one dealt with dimmer. A click opens it in place: its name, a few fact chips, what was
// said as a message, and one named action when there is something to do.
// Pure functions: console.js hands in its helpers (esc, clean, status, ...) and draws what these return.
import { logoFor, sourceLogo } from './logos.js?v=pass3';
import { rowHTML, markHTML as rowMark, dayHTML, tabsHTML, factsHTML } from './rows.js?v=pass3';

// Which state an event shows, or none when it is simply finished. The word and tone are the console's own table
// for an inbox event (statusHTML('event', state) in console.js).
export function eventState(event) {
  const status = String(event?.status || '');
  if (status === 'failed') return 'failed';
  if (event?.held) return 'held';
  return ['running', 'pending', 'open'].includes(status) ? status : null;
}
// The request an event became (the gateway's `outcome`, console/inboxfacts.py), by its stored state, worded by the
// console's table for a request, so it reads here as it reads on Runs and Approvals.
const WAITS_ON_HIM = /^(pending|waiting_[a-z]+)$/;
const REQUEST_LIVE = new Set(['queued', 'approved', 'running']);
const REQUEST_BAD = new Set(['failed', 'interrupted']);
export function outcomeState(event) {
  const state = String(event?.outcome?.state || '');
  return state || null;
}
// The status word of the row: the event's own while it is not finished; once it is, where the request it became
// stands, when that is not simply done (waiting on him, still working, failed).
export function rowState(event) {
  const own = eventState(event);
  if (own) return { kind: 'event', state: own };
  const state = outcomeState(event);
  if (state && (WAITS_ON_HIM.test(state) || REQUEST_LIVE.has(state) || REQUEST_BAD.has(state))) return { kind: 'request', state };
  return null;
}
// What he must do about it: needs (it waits on him: a request held for his go or waiting on his yes), live (still
// moving), failed, closed.
export function standing(event) {
  const row = rowState(event);
  if (!row) return 'closed';
  if (row.state === 'held' || (row.kind === 'request' && WAITS_ON_HIM.test(row.state))) return 'needs';
  if (row.state === 'failed' || (row.kind === 'request' && REQUEST_BAD.has(row.state))) return 'failed';
  return 'live';
}
// The short name of what it belongs to (the gateway's `subject`, from the records); empty when none names it.
export function subjectOf(event) {
  return String(event?.subject || '').replace(/\s+/g, ' ').trim();
}

// The tabs: plain words by what he must do, no counts.
export const INBOX_TABS = [['all', 'All'], ['needs', 'Needs you'], ['live', 'In progress'], ['failed', 'Failed'], ['closed', 'Closed']];

// Where it came from, by its real mark: a chat service or a coding agent, the console, the watched source an outside
// item arrived on (its own name and logo, from the gateway's list of sources), or Blatbot's own picture for what
// Blatbot raised itself (a follow-up, a proof review, a goal, an answer), and only for that.
const CHANNEL = { telegram: ['telegram', 'Telegram'], imessage: ['imessage', 'iMessage'], whatsapp: ['whatsapp', 'WhatsApp'],
  'claude code session': ['claude', 'Claude Code'], session: ['claude', 'Claude Code'] };
// An outside item names its source by the gateway's own key ("New work_mail items").
const ARRIVED = /^New (\S+) items?$/;
const plainName = key => { const words = String(key || '').replace(/[_-]+/g, ' ').trim(); return words ? words[0].toUpperCase() + words.slice(1) : 'Source'; };
export function feedOf(event, feeds = []) {
  if (event?.kind !== 'external') return null;
  const key = (String(event.preview || '').trim().match(ARRIVED) || [])[1] || '';
  if (!key) return null;
  const feed = (feeds || []).find(f => f.source === key);
  const mac = /(^|_)(mac_)?messages$/.test(key);
  return { key, name: feed?.title || (mac ? 'Messages' : plainName(key)), group: feed?.group || (/mail/.test(key) ? 'Mail' : mac || /chat|telegram/.test(key) ? 'Chats' : ''),
    connection: feed?.connection || key, logo: feed?.logo || '' };
}
export function sourceOf(event, { feeds = [], apiBase = '' } = {}) {
  const surface = String(event?.surface || '').trim().toLowerCase();
  const hit = CHANNEL[surface];
  const logo = hit ? logoFor(hit[0]) : '';
  if (logo) return { key: hit[0], name: hit[1], logo };
  if (surface === 'console') return { key: 'console', name: 'Console', logo: '/static/brand.svg' };
  const feed = feedOf(event, feeds);
  if (feed) {
    const mark = /messages$/.test(feed.key) ? logoFor('imessage') : sourceLogo(feed, apiBase);
    const chat = Object.values(CHANNEL).find(([k]) => mark && mark === logoFor(k));
    return { key: chat ? chat[0] : feed.group === 'Mail' ? 'mail' : 'other', name: chat ? chat[1] : feed.group === 'Mail' ? 'Mail' : 'Other', logo: mark, feed };
  }
  return { key: 'bot', name: '', bot: true };
}

// Every event of every lane in one list, newest first, each with the lane it came in on; the tab and the source chip
// filter it.
export function inboxEvents(data, { tab = 'all', source = 'all', ...from } = {}) {
  const out = [];
  for (const lane of data?.lanes || []) {
    for (const event of lane.events || []) {
      if (tab !== 'all' && standing(event) !== tab) continue;
      if (source !== 'all' && sourceOf(event, from).key !== source) continue;
      out.push({ event, lane });
    }
  }
  return out.sort((a, b) => (Number(b.event.created_at) || 0) - (Number(a.event.created_at) || 0) || (Number(b.event.id) || 0) - (Number(a.event.id) || 0));
}
// The sources in the list, in a fixed order, for the chips.
const SOURCE_ORDER = ['telegram', 'imessage', 'whatsapp', 'mail', 'claude', 'console', 'other', 'bot'];
export function presentSources(data, from = {}) {
  const seen = new Map();
  for (const lane of data?.lanes || []) for (const event of lane.events || []) { const s = sourceOf(event, from); if (!seen.has(s.key) || (!seen.get(s.key).logo && s.logo && s.key !== 'other')) seen.set(s.key, s); }
  return SOURCE_ORDER.filter(k => seen.has(k)).map(k => seen.get(k));
}

const OWNER_LANES = new Set(['owner', 'console:owner']);
// Who it came from and a muted bit of where: the sender a message names (else its chat), with the chat after it when
// that is somewhere else; Blatbot itself, with what kind of thing it raised; a coding session by its agent's name.
// A chat a source watches says who wrote ("Sam: see you there"): the person, with the chat's name after.
const SPOKE = /^([^:]{2,40}):\s+(\S[\s\S]*)$/;
export function whoOf(event, lane, botTitle = 'Blatbot', from = {}) {
  const label = String(lane?.label || '').trim();
  const nameless = !label || label === 'Someone';
  const where = String(event?.where || '').trim();
  const src = sourceOf(event, from);
  if (src.feed) {
    const spoke = src.feed.group === 'Chats' && subjectOf(event).match(SPOKE);
    return spoke ? { who: spoke[1].trim(), where: src.feed.name } : { who: src.feed.name, where: '' };
  }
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

// What a row says after who: the short name of what it is about in medium weight, then the words, muted, each once. An
// outside item with nothing named says what kind of thing arrived.
const ARRIVED_WORD = { Mail: 'New mail', Chats: 'New messages' };
export function whatOf(event, clean = v => v, from = {}) {
  const subject = subjectOf(event);
  const src = sourceOf(event, from);
  if (src.feed) {
    const spoke = src.feed.group === 'Chats' && subject.match(SPOKE);
    if (spoke) return { title: '', preview: firstWords(spoke[2]) };
    return subject ? { title: subject, preview: '' } : { title: '', preview: ARRIVED_WORD[src.feed.group] || 'New items' };
  }
  let words = firstWords(clean(event?.preview));
  if (subject && words.toLowerCase().startsWith(subject.toLowerCase())) words = words.slice(subject.length).replace(/^[\s:,.;–—-]+/, '');
  return { title: subject, preview: words };
}

// A failure leads to the page that holds what failed: the one action of an opened failed event.
const FIX_PAGE = { goal: ['goals', 'Open in Goals'], timer: ['timers', 'Open in Upcoming'], schedule: ['timers', 'Open in Upcoming'], proof: ['approvals', 'Open in Approvals'] };
export function fixPage(event) {
  if (String(event?.status || '') !== 'failed') return null;
  const [route, label] = FIX_PAGE[event.kind] || ['runs', 'Open in Runs'];
  return { route, label };
}
// The one action of an opened row: a failure leads to what failed; a request waiting on his yes to Approvals; any
// other request it became to its run on the Runs page.
export function actionOf(event) {
  const fix = fixPage(event);
  if (fix) return fix;
  const state = outcomeState(event);
  if (!state) return null;
  if (WAITS_ON_HIM.test(state)) return { route: 'approvals', label: 'Open in Approvals' };
  const task = Number(event.outcome.task_id);
  return Number.isInteger(task) && task > 0 ? { route: 'runs', label: 'Open in Runs', sub: String(task) } : null;
}

// The real things the request made, each a link with its real mark: the logo of the product the link is on (a pull
// request on GitHub, a doc on Google Drive), else the console's mark for that kind of result, as on Goals.
const MADE_ICON = { merged: 'merge', code: 'code', draft: 'mail', email: 'mail', message: 'chat', calendar: 'calendar',
  file: 'files', record: 'list', agent: 'code', coursework: 'school', other: 'external' };
const HOST_PRODUCT = [[/(^|\.)github\.com$/, 'github'], [/^docs\.google\.com$|^drive\.google\.com$/, 'google drive'],
  [/^mail\.google\.com$/, 'gmail'], [/^calendar\.google\.com$/, 'google calendar'], [/(^|\.)notion\.(so|site)$/, 'notion'],
  [/(^|\.)linear\.app$/, 'linear'], [/(^|\.)figma\.com$/, 'figma'], [/(^|\.)vercel\.app$/, 'vercel']];
export function madeMark(made) {
  let host = '';
  try { host = new URL(String(made?.link || '')).hostname.toLowerCase(); } catch { host = ''; }
  const product = HOST_PRODUCT.find(([re]) => re.test(host));
  const logo = product ? logoFor(product[1]) : '';
  return logo ? { logo } : { icon: MADE_ICON[made?.kind] || 'external' };
}
export function madeHTML(list, h) {
  const items = (list || []).filter(m => m && (m.title || m.name));
  if (!items.length) return '';
  return `<div class="made">${items.map(m => {
    const mark = madeMark(m);
    const inner = `${mark.logo ? `<img src="${h.esc(mark.logo)}" alt="" width="14" height="14">` : h.icon(mark.icon)}<span>${h.esc(m.title || m.name)}</span>`;
    return /^https?:\/\//.test(m.link || '')
      ? `<a class="made-item" href="${h.esc(m.link)}" target="_blank" rel="noopener" title="${h.esc(m.name || '')}">${inner}</a>`
      : `<span class="made-item" title="${h.esc(m.name || '')}">${inner}</span>`;
  }).join('')}</div>`;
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

const markOf = (src, h) => (src.logo ? { logo: src.logo } : src.bot ? { bot: h.botAvatar } : {});

// The bar above the list: the tabs at the left, where things came from at the right (each its logo and its name).
export function barHTML(data, view, esc) {
  const from = { feeds: view.feeds, apiBase: view.apiBase };
  const sources = presentSources(data, from);
  const nameOf = s => s.name || view.botTitle || 'Blatbot';
  const choice = (key, inner, name) => `<button type="button" class="tab from" data-ib-source="${key}" aria-pressed="${key === view.source}">${inner}<span>${esc(name)}</span></button>`;
  const markOfSource = s => (s.key === 'other' ? '' : s.logo ? `<img src="${esc(s.logo)}" alt="" width="14" height="14">` : view.botAvatar ? `<img class="is-bot" src="${esc(view.botAvatar)}" alt="" width="14" height="14">` : '');
  const choices = sources.length > 1 ? [choice('all', '', 'All'), ...sources.map(s => choice(s.key, markOfSource(s), nameOf(s)))].join('') : '';
  // In a narrow window the same choice is one named menu, so the bar never runs past the page.
  const menu = sources.length > 1 ? `<select class="from-menu" data-ib-source-menu aria-label="From"><option value="all"${view.source === 'all' ? ' selected' : ''}>Every source</option>${sources.map(s => `<option value="${s.key}"${view.source === s.key ? ' selected' : ''}>${esc(nameOf(s))}</option>`).join('')}</select>` : '';
  return `${tabsHTML(INBOX_TABS, view.tab, 'data-ib-tab', { label: 'Inbox' })}${choices ? `<div class="tabs from-tabs" role="group" aria-label="From">${choices}</div>${menu}` : ''}`;
}

// The list: day headings and rows. `h` carries the page's helpers: esc, clean, status (the status word of a state),
// open (the ids opened), body (the opened part of one row), feeds and apiBase (the watched sources), now, botAvatar, botTitle.
export function inboxListHTML(items, h) {
  const out = [];
  let day = null;
  for (const { event, lane } of items) {
    const label = dayLabel(event.created_at, h.now);
    if (label !== day) { day = label; out.push(dayHTML(label)); }
    out.push(inboxRowHTML(event, lane, h));
  }
  return out.join('');
}

export function inboxRowHTML(event, lane, h) {
  const id = Number(event.id);
  const open = Boolean(h.open?.has(id));
  const st = rowState(event);
  const stand = standing(event);
  const from = { feeds: h.feeds, apiBase: h.apiBase };
  return rowHTML({ item: `data-ev="${id}"`, attrs: `data-ib-toggle="${id}"`, id: `ib-open-${id}`, mark: markOf(sourceOf(event, from), h),
    ...whoOf(event, lane, h.botTitle, from), ...whatOf(event, h.clean, from), status: st ? h.status(st.state, st.kind) : '',
    when: whenText(event.created_at, h.now), at: event.created_at, needs: stand === 'needs', done: stand === 'closed', open, body: open ? h.body(event, lane) : '' });
}

// What a row opens to: its name, its facts on one line, what was said as a message (the mark, the name, the time; the
// whole words; a proof's pictures), Blatbot's own line when it failed, what became of it as Blatbot's own message (where
// the request stands, its one-line result, the real things it made as links), and one named action.
export function openedHTML(event, lane, h) {
  const from = { feeds: h.feeds, apiBase: h.apiBase };
  const src = sourceOf(event, from);
  const { who, where } = whoOf(event, lane, h.botTitle, from);
  const said = src.feed ? '' : h.whole ?? h.clean(event.preview);
  const facts = factsHTML([
    src.feed ? src.feed.name : src.bot ? '' : src.name || h.surfaceWord(event.surface),
    src.feed || src.bot ? '' : where,
    src.feed ? h.formatTime(event.created_at) : '',
    String(event.kind_label || '').startsWith('Added to ') ? event.kind_label : '',
    Number(event.attempts) > 1 ? `Tried ${event.attempts} times` : '',
  ]);
  const quote = event.quote ? `<blockquote class="said-quote">${h.esc(h.clean(event.quote))}</blockquote>` : '';
  const pics = (event.pictures || []).filter(p => p && p.caption);
  const pictures = pics.length ? `<ul class="said-pictures">${pics.map(p => `<li>${h.icon('image')}<span>${h.esc(p.caption)}</span></li>`).join('')}</ul>` : '';
  const head = (mark, name, at, st = '') => `<div class="said-head">${rowMark(mark)}<b>${h.esc(name)}</b><time>${h.esc(at ? h.formatTime(at) : '')}</time>${st}</div>`;
  const message = said || quote || pictures ? `<div class="said">${head(markOf(src, h), who, event.created_at)}${quote}${said ? `<div class="said-words">${h.esc(said)}</div>` : ''}${pictures}</div>` : '';
  const bot = { bot: h.botAvatar };
  const failure = event.error ? `<div class="said is-bot">${head(bot, h.botTitle || 'Blatbot', event.finished_at || event.created_at)}<p class="said-words is-bad">${h.esc(h.clean(event.error) || event.error)}</p></div>` : '';
  const o = event.outcome;
  const result = o ? h.clean(o.result || '') : '';
  const made = o ? madeHTML(o.made, h) : '';
  const outcome = o && o.state ? `<div class="said is-bot is-outcome">${head(bot, h.botTitle || 'Blatbot', o.at || event.finished_at, h.status(o.state, 'request'))}${result ? `<div class="said-words">${h.esc(result)}</div>` : ''}${made}</div>` : '';
  const act = actionOf(event);
  const href = act && h.paths?.[act.route] ? h.paths[act.route] + (act.sub ? `/${encodeURIComponent(act.sub)}` : '') : '';
  const action = href ? `<div class="op-acts"><a class="button button-primary" href="${h.esc(href)}" data-route="${h.esc(act.route)}">${h.esc(act.label)}</a></div>` : '';
  // Its name: the short subject the records give it; else what Blatbot raised, or who said it.
  const name = subjectOf(event) || (src.bot && where ? where : who);
  return `<h4 class="op-name">${h.esc(name)}</h4>${facts}${message}${failure}${outcome}${action}`;
}

// How many rows are drawn at first; as many again each time the end of the list comes near the view.
export const INBOX_PAGE = 60;
