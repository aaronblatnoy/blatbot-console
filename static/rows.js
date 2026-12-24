// The one row every list of the console draws: the inbox, upcoming, suggested, proactive's actions, runs, the outbox
// and the approvals. One grid (list.css): the mark of where it came from, who, the subject with a muted preview on the
// same line, where it stands as one plain word, when. What needs him is brighter and heavier; what is dealt with
// recedes. A row that opens does so in place: its fold eases from nothing to its own height.
// Pure functions: every page hands in the words it has, already escaped where it says HTML.
import { wholeName } from './clean.js?v=pass8';
const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);

// The mark: the real logo of the product, the bot's own picture for what the bot raised itself, or nothing.
export function markHTML({ logo = '', bot = '', html = '' } = {}) {
  if (logo) return `<span class="ln-mark"><img src="${esc(logo)}" alt="" width="18" height="18" loading="lazy"></span>`;
  if (bot) return `<span class="ln-mark is-face"><img src="${esc(bot)}" alt="" width="20" height="20" loading="lazy"></span>`;
  return `<span class="ln-mark">${html}</span>`;
}

// A row says little: a name of at most `max` letters, ending on a whole word and never on a small joining one or inside a
// bracket, with a visible "…" when there was more. The whole of it is its title and is in what the row opens to.
export function short(text, max = 60) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim().replace(/^[•·*–-]\s+/, '');
  if (line.length <= max) return line;
  let cut = line.slice(0, max + 1).replace(/\s+\S*$/, '');
  for (let prev = ''; prev !== cut;) {
    prev = cut;
    if (cut.split('(').length > cut.split(')').length && cut.lastIndexOf('(') > 0) cut = cut.slice(0, cut.lastIndexOf('('));
    cut = cut.replace(/[\s,;:.–—-]+$/, '').replace(/\s+(?:and|or|but|the|a|an|to|with|of|for|in|on|is|it|as|at|by|from|that|i|you)$/i, '');
  }
  return `${cut}…`;
}
const wordHTML = (tag, text, max) => { const said = short(text, max); return said ? `<${tag}${said === String(text).replace(/\s+/g, ' ').trim() ? '' : ` title="${esc(String(text).replace(/\s+/g, ' ').trim().slice(0, 300))}"`}>${esc(said)}</${tag}>` : ''; };

// "15 min ago" is "15m" in a row's narrow last column.
const ago = when => String(when ?? '').replace(/^(\d+) (min|h|d) ago$/, (_, n, unit) => n + unit[0]).replace(/^just now$/i, 'Now');

// One row: its name, or, with no name, one short line of its words; never both. `attrs` go on the handle he clicks, `item` on the whole row; `status` and `open` are HTML the page made.
export function rowHTML({ item = '', attrs = '', cls = '', mark = {}, who = '', where = '', title = '', preview = '', status = '', when = '',
  at = 0, whenTitle = '', needs = false, done = false, open = false, opens = true, body = '', id = '', tag = 'button', label = '' } = {}) {
  const state = `${needs ? ' is-needs' : done ? ' is-done' : ''}${open ? ' is-open' : ''}${who ? '' : ' is-plain'}`;
  const handle = tag === 'button' ? 'button type="button"' : `${tag}${tag === 'div' && opens ? ' role="button" tabindex="0"' : ''}`;
  const stamp = Number(at) > 0 ? ` datetime="${new Date(Number(at) * 1000).toISOString()}"` : '';
  return `<div class="ln${state}${cls ? ` ${cls}` : ''}"${item ? ` ${item}` : ''}>
    <${handle} class="ln-row"${opens ? ` aria-expanded="${open}"` : ''}${id ? ` aria-controls="${esc(id)}"` : ''}${label ? ` aria-label="${esc(label)}"` : ''}${attrs ? ` ${attrs}` : ''}>${markHTML(mark)}${who ? `<span class="ln-who"><b>${esc(who)}</b>${where ? `<i>${esc(where)}</i>` : ''}</span>` : ''}<span class="ln-what">${title ? wordHTML('b', wholeName(title), 200) : wordHTML('i', preview)}</span><span class="ln-st">${status}</span><time class="ln-when"${stamp}${whenTitle ? ` title="${esc(whenTitle)}"` : ''}>${esc(ago(when))}</time></${tag}>${body !== null && opens ? `
    <div class="ln-open"${id ? ` id="${esc(id)}"` : ''}${open ? '' : ' inert'}><div class="ln-open-in">${body}</div></div>` : ''}
  </div>`;
}

export const dayHTML = label => `<h3 class="ln-day">${esc(label)}</h3>`;
// A list with nothing in it: one short word on the rows' own line.
export const noneHTML = (word = 'None') => `<div class="ln-none">${esc(word)}</div>`;
// The end of a list that has more: when it comes near the view the page draws the next rows (console.js growLists).
export const endHTML = (key, more) => (more ? `<div class="ln-end" data-grow="${esc(key)}" aria-hidden="true"></div>` : '');
// Plain words that choose what a list shows; the one shown is underlined. No counts.
export function tabsHTML(tabs, current, attr, { label = '', cls = '' } = {}) {
  return `<nav class="tabs${cls ? ` ${cls}` : ''}"${label ? ` aria-label="${esc(label)}"` : ''}>${tabs.map(([key, word]) => `<button type="button" class="tab" ${attr}="${esc(key)}" aria-pressed="${key === current}">${esc(word)}</button>`).join('')}</nav>`;
}
// A part of a list that opens in place under a plain heading of its own (Advanced, What it met): its name with the chevron
// beside it, its rows a press away. console.js toggles any [data-fold] and remembers it (foldIsOpen).
export const foldHTML = ({ key, title, body, open = false, chev = '' }) => `<section class="ln-more${open ? '' : ' is-folded'}" data-fold="${esc(key)}">
    <h3 class="ln-day"><button type="button" data-fold-toggle aria-expanded="${open}">${esc(title)}${chev}</button></h3>
    <div class="fold-body"${open ? '' : ' inert'}><div class="fold-inner">${body}</div></div></section>`;
// A name and its value on one row, on two columns shared down the page; `html` when the value is a control or a mark.
export const kvHTML = (name, value, { html = '', cls = '', attrs = '' } = {}) => (html || (value ?? '') !== '' ? `<div class="kv${cls ? ` ${cls}` : ''}"${attrs ? ` ${attrs}` : ''}><b>${esc(name)}</b><div class="kv-v">${html || esc(value)}</div></div>` : '');
// The facts of an opened row: a few values on one line, no boxes.
export const factsHTML = facts => (facts.filter(Boolean).length ? `<div class="facts">${facts.filter(Boolean).map(f => `<span>${esc(f)}</span>`).join('')}</div>` : '');

// Open or shut one row in place. The fold is drawn at its start first, so the change always runs.
export function setRowOpen(row, open) {
  if (!row) return;
  row.querySelector('.ln-row')?.setAttribute('aria-expanded', String(open));
  row.querySelector('.ln-open')?.toggleAttribute('inert', !open);
  requestAnimationFrame(() => row.classList.toggle('is-open', open));
}
