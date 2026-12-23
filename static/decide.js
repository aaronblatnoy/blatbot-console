// The decision view, on Approvals and Suggested (the owner's liked reference: one decision a screen, the ask large, one
// named action): what waits as rows at the left, the one open at the right at its real size, its answers on a bar at the
// foot. The first open item is open on arrival. Up and down step to the next one in place; an answered one leaves and
// the next slides in. In a window too narrow for both, the list and the decision are two steps.
// It holds no data of its own: a page hands in its tabs and its items, each with the row to draw and the article to open.
import { rowHTML, noneHTML, tabsHTML } from './rows.js?v=pass3';

const MOVE = { duration: 280, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'both' };
const LEAVE = { duration: 180, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'both' };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 1099px)').matches;

// The item to open: the one open before while it is still there, else the one that took its place, else the first.
export function nextOpen(items, open, before = []) {
  if (items.some(i => i.key === open)) return open;
  if (!items.length) return '';
  const at = before.indexOf(open);
  // What followed the one that left, in the order it was shown; past the end, the last that is left.
  if (at >= 0) for (const key of before.slice(at + 1)) if (items.some(i => i.key === key)) return key;
  return at >= 0 ? items[items.length - 1].key : items[0].key;
}

export function createDecide({ host: find, name, tabs, icon, onTab = () => {}, onDrawn = () => {} }) {
  const d = { tab: tabs[0][0], items: [], order: [], open: '', drawn: '', reading: false, listHTML: '', limit: 60 };
  const root = () => find()?.querySelector(':scope > .decide');
  const pane = () => root()?.querySelector('.decide-pane');
  const article = () => pane()?.querySelector(':scope > .decide-item:not(.is-out)');
  const current = () => d.items.find(i => i.key === d.open);

  function frame() {
    const host = find();
    if (!host || root()) return root();
    host.innerHTML = `<div class="decide" data-decide="${name}">
      <div class="decide-side"><div class="under"></div><div class="list is-brief"></div></div>
      <div class="decide-pane">
        <div class="decide-steps"><button type="button" class="button button-quiet decide-back" data-decide-back>${icon('back')}Back</button>
          <button type="button" class="side-icon" data-decide-step="-1" aria-label="Previous">${icon('up')}</button><button type="button" class="side-icon" data-decide-step="1" aria-label="Next">${icon('down')}</button></div>
      </div>
    </div>`;
    root().addEventListener('click', event => {
      const tab = event.target.closest('[data-decide-tab]');
      if (tab) { if (d.tab !== tab.dataset.decideTab) { d.tab = tab.dataset.decideTab; d.open = ''; d.order = []; d.reading = false; d.limit = 60; onTab(d.tab); } return; }
      const row = event.target.closest('[data-decide-open]');
      if (row) { d.reading = true; open(row.dataset.decideOpen); return; }
      const step = event.target.closest('[data-decide-step]');
      if (step) { move(Number(step.dataset.decideStep)); return; }
      if (event.target.closest('[data-decide-back]')) { d.reading = false; root().classList.remove('is-reading'); }
    });
    // The list draws more as its end comes near.
    root().querySelector('.list').addEventListener('scroll', event => {
      const list = event.currentTarget;
      if (d.items.length > d.limit && list.scrollTop + list.clientHeight > list.scrollHeight - 400) { d.limit += 60; drawList(); }
    }, { passive: true });
    return root();
  }

  function drawList() {
    const box = root();
    if (!box) return;
    const html = d.items.length
      ? d.items.slice(0, d.limit).map(i => rowHTML({ ...i.row, item: `data-decide-row="${i.key}"`, attrs: `data-decide-open="${i.key}" aria-current="${i.key === d.open}"`, opens: false, body: null, cls: i.key === d.open ? 'is-picked' : '' })).join('')
      : noneHTML();
    const list = box.querySelector('.list');
    if (html === d.listHTML) return;
    const top = list.scrollTop;
    const focused = document.activeElement?.closest?.('[data-decide-open]')?.dataset.decideOpen;
    list.innerHTML = html;
    d.listHTML = html;
    list.scrollTop = top;
    if (focused) list.querySelector(`[data-decide-open="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  // The open item, drawn beside the list. The same item with the same record keeps its place, its words being typed, its
  // open fold and its playing clip; the page restores what it kept when the record itself changed.
  function drawOpen(direction = 0) {
    const box = pane();
    if (!box) return;
    const item = current();
    root().classList.toggle('is-empty', !item);
    root().classList.toggle('is-reading', d.reading && !!item);
    const at = d.items.indexOf(item);
    box.querySelector('[data-decide-step="-1"]').disabled = at <= 0;
    box.querySelector('[data-decide-step="1"]').disabled = at < 0 || at >= d.items.length - 1;
    const old = article();
    const sign = item ? `${item.key}\n${item.sign}` : '';
    if (sign === d.drawn && (old || !item)) return;
    const same = old && item && old.dataset.decideKey === item.key;
    const kept = same && item.keep ? item.keep(old) : null;
    d.drawn = sign;
    if (!item) { if (old) slideOut(old, direction); return; }
    const holder = document.createElement('template');
    holder.innerHTML = item.html().trim();
    const fresh = holder.content.firstElementChild;
    fresh.classList.add('decide-item');
    fresh.dataset.decideKey = item.key;
    if (old) { if (direction && !same) slideOut(old, direction); else old.remove(); }
    box.append(fresh);
    if (direction && !same && !still()) {
      fresh.querySelector('.decide-scroll')?.animate([{ opacity: 0, transform: `translateY(${direction * 28}px)` }, { opacity: 1, transform: 'none' }], { ...MOVE, fill: 'backwards' });
      fresh.querySelector('.decide-bar')?.animate([{ opacity: 0 }, { opacity: 1 }], { ...MOVE, fill: 'backwards' });
    }
    if (kept && item.restore) item.restore(fresh, kept);
    onDrawn(fresh, item);
  }
  function slideOut(el, direction) {
    el.classList.add('is-out');
    el.inert = true;
    if (still()) { el.remove(); return; }
// What moves is the item; the bar its answers sit on stays where it is and only changes its words.
    el.querySelector('.decide-bar')?.animate([{ opacity: 1 }, { opacity: 0 }], LEAVE);
    el.querySelector('.decide-scroll').animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-direction * 20}px)` }], LEAVE).finished.then(() => el.remove(), () => el.remove());
  }

  function render(items, { arrived = false } = {}) {
    if (!frame()) return;
    if (arrived && narrow()) d.reading = false;
    const before = d.order;
    const was = d.open;
    d.items = items;
    d.open = nextOpen(items, d.open, before);
    d.order = items.map(i => i.key);
    const bar = root().querySelector('.under');
    const html = tabsHTML(tabs, d.tab, 'data-decide-tab', { label: name });
    if (bar.innerHTML !== html) bar.innerHTML = html;
    drawList();
    drawOpen(was && was !== d.open ? 1 : 0);
  }

  function open(key, { focus = false } = {}) {
    if (!d.items.some(i => i.key === key)) return;
    const from = d.order.indexOf(d.open), to = d.order.indexOf(key);
    const changed = key !== d.open;
    d.open = key;
    if (to >= d.limit) d.limit = to + 20;
    drawList();
    drawOpen(changed ? Math.sign(to - from) || 1 : 0);
    const row = root().querySelector(`[data-decide-open="${CSS.escape(key)}"]`);
    row?.scrollIntoView({ block: 'nearest' });
    if (focus) row?.focus({ preventScroll: true });
  }
  function move(direction, options) {
    const at = d.order.indexOf(d.open) + direction;
    if (d.order[at]) open(d.order[at], options);
  }

  // One that was answered, here or on Telegram: its row closes up as its article leaves; the page then draws the list
  // without it and the next one slides in.
  async function leave(key) {
    const row = root()?.querySelector(`[data-decide-row="${CSS.escape(key)}"]`);
    const el = article();
    const jobs = [];
    if (row && !still()) {
      row.style.overflow = 'hidden';
      jobs.push(row.animate([{ height: `${row.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], MOVE).finished);
    }
    if (el && el.dataset.decideKey === key) { slideOut(el, 1); d.drawn = ''; }
    await Promise.all(jobs.map(j => j.catch(() => {})));
  }

  function onKey(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    const direction = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[event.key];
    if (direction) { event.preventDefault(); move(direction, { focus: true }); return true; }
    if (event.key === 'Enter' && !event.target.closest?.('button, a, summary, video') && current()) { event.preventDefault(); d.reading = true; drawOpen(); article()?.querySelector('.button-primary')?.focus({ preventScroll: true }); return true; }
    if (event.key === 'Escape' && d.reading && narrow()) { d.reading = false; root().classList.remove('is-reading'); return true; }
    return false;
  }

  return { render, open, move, leave, onKey, current, get tab() { return d.tab; }, article };
}
