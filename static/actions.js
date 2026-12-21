// The Proactive page's Actions list in the decision-inbox anatomy he likes (owner, 2026-12-21: the outcome stamps
// "are completely out of place with the rest of the design language"). Above the list, plain word tabs by outcome on
// one line with no counts; a row is one thin line on fixed columns: a dot when it waits on him, the real logo of the
// source (or Blatbot's own picture for a source of its own), who with what it is about after it, muted, the outcome as
// the console's one status word, and when. The words and tones come from the console's table for a prepared action
// (statusOf('prepared', outcome) in console.js). Pure functions: prepared.js hands in its helpers.
import { logoFor } from './logos.js?v=tools2';

// The tabs, in this order, each shown when the list holds one; any other outcome is behind More.
export const PRIMARY = ['preparing', 'pending', 'done', 'taken', 'declined', 'lapsed', 'failed'];
export function tabKeys(totals = {}) {
  const present = Object.keys(totals).filter(k => Number(totals[k]) > 0);
  return { tabs: PRIMARY.filter(k => present.includes(k)), more: present.filter(k => !PRIMARY.includes(k)).sort() };
}

// The source's real logo (by the domain the gateway gives, else its name), or Blatbot's own picture.
export function actionSource(item) {
  const logo = logoFor(item?.source_logo || '') || logoFor(item?.source || '') || logoFor(item?.source_title || '');
  return logo ? { logo } : { bot: true };
}

// Waits on him: an action asked and not answered.
export const needsHim = item => ['pending', 'asked', 'deferred'].includes(String(item?.outcome || ''));

export function markHTML(src, h) {
  if (src.logo) return `<span class="pa-mark is-logo"><img src="${h.esc(src.logo)}" alt="" width="18" height="18" loading="lazy"></span>`;
  return `<span class="pa-mark is-bot">${h.botAvatar ? `<img src="${h.esc(h.botAvatar)}" alt="" width="24" height="24" loading="lazy">` : ''}</span>`;
}

// The bar: All, then the tabs; More holds every other outcome (and any tab the page moves there to keep one line).
export function tabsHTML(totals, current, h) {
  const { tabs, more } = tabKeys(totals);
  const tab = (key, word) => `<button type="button" class="pa-tab" data-prep-filter="${key}" aria-pressed="${key === current}">${h.esc(word)}</button>`;
  const words = k => h.statusOf('prepared', k).word;
  const menu = `<select class="pa-more" data-prep-more aria-label="More"${more.length ? '' : ' hidden'}><option value="">More</option>${more.map(k => `<option value="${k}"${k === current ? ' selected' : ''}>${h.esc(words(k))}</option>`).join('')}</select>`;
  return `<nav class="pa-tabs" aria-label="Outcome">${tab('all', 'All')}${tabs.map(k => tab(k, words(k))).join('')}${menu}</nav>`;
}

export function rowHTML(item, h) {
  const id = Number(item.request_id);
  const needs = needsHim(item);
  const done = !needs && h.statusOf('prepared', item.outcome).tone !== 'bad' && item.outcome !== 'preparing';
  const about = String(item.about || '').replace(/\s+/g, ' ').trim();
  return `<div class="pa-row${needs ? ' is-needs' : done ? ' is-done' : ''}${h.open === id ? ' is-open' : ''}" role="button" tabindex="0" data-prep-open="${id}" aria-label="${h.esc(item.who || about)}">
    <span class="pa-dot${needs ? ' is-on' : ''}"></span>${markHTML(actionSource(item), h)}<span class="pa-who"><b class="row-who">${h.esc(item.who || '')}</b>${about && about !== item.who ? `<i class="row-who">${h.esc(about)}</i>` : ''}</span><span class="pa-st">${item.outcome ? h.statusHTML('prepared', item.outcome) : ''}</span><span class="pa-when">${h.esc(h.ago(item.created_at))}</span>
  </div>`;
}

export function listHTML(items, h) {
  const head = '<div class="pa-row pa-head" aria-hidden="true"><span></span><span></span><span>About</span><span>Outcome</span><span class="end">When</span></div>';
  return head + items.map(i => rowHTML(i, h)).join('');
}

// How many rows show before More; More shows this many again.
export const ACTIONS_PAGE = 20;
