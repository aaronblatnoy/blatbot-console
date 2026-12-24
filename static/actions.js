// The Proactive page's Actions: what the bot did by itself, as the console's one row (rows.js): the real logo of the
// source (or Blatbot's own picture for a source of its own), who with what it is about, muted, the outcome as the console's
// one status word, and when. The outcome shown is one named menu beside the page's tabs, no counts (owner, 2026-12-21: the
// outcome stamps and their counted chips "are completely out of place with the rest of the design language"). The words and
// tones come from the console's table for a prepared action (statusOf('prepared', outcome) in console.js). Pure functions.
import { logoFor, sourceLogo } from './logos.js?v=pass7';
import { rowHTML as row, noneHTML } from './rows.js?v=pass7';

// The outcomes offered, in this order, each when the list holds one; any other after them.
export const PRIMARY = ['pending', 'preparing', 'done', 'taken', 'declined', 'lapsed', 'failed'];
export function outcomeKeys(totals = {}) {
  const present = Object.keys(totals).filter(k => Number(totals[k]) > 0);
  return [...PRIMARY.filter(k => present.includes(k)), ...present.filter(k => !PRIMARY.includes(k)).sort()];
}

// The source's real logo (by the domain the gateway gives, else its name), or Blatbot's own picture.
export function actionSource(item, apiBase = '') {
  const logo = logoFor(item?.source_logo || '') || logoFor(item?.source || '') || logoFor(item?.source_title || '') || sourceLogo({ logo: item?.source_logo }, apiBase);
  return logo ? { logo } : { bot: true };
}

// Waits on him: an action asked and not answered.
export const needsHim = item => ['pending', 'asked', 'deferred'].includes(String(item?.outcome || ''));

// The menu: every outcome, then each one the list holds.
export function outcomeMenuHTML(totals, current, h) {
  const words = k => h.statusOf('prepared', k).word;
  return `<select data-prep-outcome aria-label="Outcome"><option value="all"${current === 'all' ? ' selected' : ''}>Every outcome</option>${outcomeKeys(totals).map(k => `<option value="${k}"${k === current ? ' selected' : ''}>${h.esc(words(k))}</option>`).join('')}</select>`;
}

// What a row shows after the name: words a person wrote, or nothing. Never a data dump (a JSON object, even one cut
// short; a run of short values joined by ";"), never the name again (it is dropped where it opens the text and as a
// sentence of its own), and nothing said twice. A bracketed aside that opened the text keeps its words.
const JSON_BIT = /[{[]\s*"[^]*?(?:[}\]](?=\s|[.;,]|$)|$)/g;
function isDump(sentence) {
  if (!sentence.includes(';')) return false;
  const parts = sentence.split(';').map(x => x.trim()).filter(Boolean);
  // a field's label then its values ("Review; ...", "Choose; ..."), or only short values
  return parts[0].split(/\s+/).length <= 2 || parts.every(part => part.split(/\s+/).length <= 8 && !/[.!?]$/.test(part));
}
const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function previewOf(about, who = '') {
  let text = String(about || '').replace(JSON_BIT, ' ');
  const name = String(who || '').trim();
  if (name && text.trim().toLowerCase().startsWith(name.toLowerCase())) text = text.trim().slice(name.length);
  const kept = [];
  for (let part of text.split(/(?<=[.!?])\s+|\n+/)) {
    part = part.trim().replace(/^[.;,:\s]+/, '').replace(/^\(([^()]*)\)(?=[.\s]|$)/, '$1').trim();
    const bare = part.replace(/[.!?]+$/, '').trim();
    if (!bare || isDump(bare) || (name && same(bare, name)) || kept.some(k => same(k.replace(/[.!?]+$/, ''), bare))) continue;
    kept.push(part);
  }
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

export function rowHTML(item, h) {
  const id = Number(item.request_id);
  const needs = needsHim(item);
  const done = !needs && h.statusOf('prepared', item.outcome).tone !== 'bad' && item.outcome !== 'preparing';
  const about = previewOf(item.about, item.who);
  const src = actionSource(item, h.apiBase);
  const own = src.bot && /^an update$/i.test(item.who || '');
  return row({ attrs: `data-prep-open="${id}"`, cls: h.open === id ? 'is-picked' : '', opens: false, mark: src.logo ? src : { bot: h.botAvatar }, who: own ? h.botTitle || 'Blatbot' : item.who || '',
    where: own ? item.source_title || '' : '', title: '', preview: about && about !== item.who ? about : '', status: item.outcome ? h.statusHTML('prepared', item.outcome) : '',
    when: h.ago(item.created_at), at: item.created_at, needs, done, body: null });
}
export const listHTML = (items, h) => (items.length ? items.map(i => rowHTML(i, h)).join('') : noneHTML());

// How many rows are drawn at first; as many again each time the end of the list comes near the view.
export const ACTIONS_PAGE = 40;
