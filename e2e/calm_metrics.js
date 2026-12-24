// What a page shows at rest, measured in the browser: the numbers the calm check holds to a budget
// (e2e/check_calm.py) and the before/after audit reports. It is evaluated in the page as one
// expression and returns plain data; it changes nothing on the page.
//
// At rest means as loaded, nothing opened or hovered. An element counts when it is rendered, not
// clipped away by an ancestor, and inside the page's width (a closed side panel sits off it).
(async () => {
  const W = document.documentElement.clientWidth;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'title', 'desc', 'defs', 'symbol', 'clipPath', 'linearGradient',
    'radialGradient', 'stop', 'filter', 'mask', 'pattern', 'marker', 'animateMotion', 'animate', 'mpath', 'metadata']);
  // A part of the page left out of the reading (window.__calmSkip, a selector), while it waits for its own pass.
  const skip = window.__calmSkip || '';
  const all = [...document.querySelectorAll('body *')].filter(el => !SKIP.has(el.tagName) && !el.closest('defs, symbol, .sprite, [hidden]')
    && !(skip && el.closest(skip)));

  const clipCache = new Map();
  function clippers(el) {
    const out = [];
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (clipCache.has(a)) { if (clipCache.get(a)) out.push(a); continue; }
      const cs = getComputedStyle(a);
      const clips = a instanceof HTMLElement && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible');
      clipCache.set(a, clips);
      if (clips) out.push(a);
    }
    return out;
  }
  function visible(el) {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (r.right <= 0 || r.left >= W) return false;
    for (const c of clippers(el)) {
      const q = c.getBoundingClientRect();
      if (r.right <= q.left + 0.5 || r.left >= q.right - 0.5 || r.bottom <= q.top + 0.5 || r.top >= q.bottom - 0.5) return false;
    }
    for (let a = el.parentElement; a; a = a.parentElement) if (+getComputedStyle(a).opacity === 0) return false;
    return true;
  }
  const shown = all.filter(visible);
  const shownSet = new Set(shown);

  // ---- colour ----------------------------------------------------------------------------------
  function parseColors(str) {
    const out = [];
    for (const m of String(str || '').matchAll(/rgba?\(([^)]+)\)|#([0-9a-f]{3,8})\b/gi)) {
      if (m[1]) {
        const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
        out.push({ r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 });
      } else {
        let h = m[2]; if (h.length <= 4) h = [...h].map(c => c + c).join('');
        out.push({ r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16),
          a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 });
      }
    }
    return out;
  }
  // A colour is a hue when it is saturated enough to read as one (the indigo-tinted greys of the
  // neutral scale stay neutral) and opaque enough to be seen.
  function family(c) {
    if (!c || c.a < 0.1) return null;
    const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
    const chroma = (max - min) / 255;
    if (chroma < 0.25) return null;
    let h;
    const d = max - min;
    if (max === c.r) h = ((c.g - c.b) / d) % 6; else if (max === c.g) h = (c.b - c.r) / d + 2; else h = (c.r - c.g) / d + 4;
    h = (h * 60 + 360) % 360;
    if (h >= 345 || h < 15) return 'red';
    if (h < 45) return 'orange';
    if (h < 70) return 'yellow';
    if (h < 160) return 'green';
    if (h < 200) return 'cyan';
    if (h < 235) return 'blue';
    if (h < 290) return 'violet';
    return 'magenta';
  }
  const hueUse = {};
  const hueWhere = {};
  const LIVE = '#stream-pill, #stream-dot, #duet-stream-dot, .stream-dot';
  const greenOff = [];
  // A chart's key (the memory graph's kinds) keeps its categorical colours; it is read as a chart.
  const CHART = '.mg-legend';
  function addHue(el, c, how) {
    const f = family(c);
    if (!f || el.closest(CHART)) return;
    if (f === 'green' && !el.closest(LIVE)) greenOff.push(describe(el) + ' ' + how);
    hueUse[f] = (hueUse[f] || 0) + 1;
    (hueWhere[f] = hueWhere[f] || new Set()).add(describe(el) + ' ' + how);
  }
  function describe(el) {
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls.trim().split(/\s+/).slice(0, 2).join('.') : '');
  }

  // ---- shadows and gradients -----------------------------------------------------------------
  // A shadow has a blur or an offset; a 0 0 0 Npx ring is a border drawn another way.
  function realShadow(v) {
    if (!v || v === 'none') return false;
    return v.split(/,(?![^(]*\))/).some(part => {
      const nums = part.replace(/rgba?\([^)]*\)|#[0-9a-f]+/gi, '').match(/-?[\d.]+px|\b0\b/g) || [];
      const [x = 0, y = 0, blur = 0] = nums.map(parseFloat);
      return x !== 0 || y !== 0 || blur !== 0;
    });
  }
  function ringOnly(v) { return v && v !== 'none' && !realShadow(v); }
  const decorated = [];
  function checkDecor(el, cs, pseudo) {
    const why = [];
    // A select draws its arrow with a background image: that is the control, not a decoration.
    if (cs.backgroundImage && cs.backgroundImage !== 'none' && el.tagName !== 'SELECT') why.push(/gradient/.test(cs.backgroundImage) ? 'gradient' : 'texture');
    if (realShadow(cs.boxShadow)) why.push('shadow');
    if (cs.textShadow && cs.textShadow !== 'none') why.push('text-shadow');
    if (/drop-shadow|blur/.test(cs.filter || '')) why.push('glow');
    if (el instanceof SVGElement && !pseudo) {
      if (/url\(/.test(cs.fill || '') || /url\(/.test(cs.stroke || '')) why.push('gradient');
    }
    if (why.length) decorated.push({ el: describe(el) + (pseudo || ''), why });
  }

  // ---- boxes and their nesting --------------------------------------------------------------------
  function bordered(cs) {
    let sides = 0;
    for (const s of ['Top', 'Right', 'Bottom', 'Left']) {
      const w = parseFloat(cs['border' + s + 'Width']);
      const c = parseColors(cs['border' + s + 'Color'])[0];
      if (w > 0 && cs['border' + s + 'Style'] !== 'none' && c && c.a > 0.04) sides++;
    }
    return sides >= 3;
  }
  const pageBg = parseColors(getComputedStyle(document.body).backgroundColor)[0];
  function isBox(el) {
    const cs = getComputedStyle(el);
    if (el instanceof SVGElement) {
      if (el.tagName !== 'rect') return false;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 14) return false;
      const fill = parseColors(cs.fill)[0];
      const stroke = parseColors(cs.stroke)[0];
      return !!((fill && fill.a * (+cs.fillOpacity || 1) > 0.03) || /url\(/.test(cs.fill) || (stroke && stroke.a > 0.04 && parseFloat(cs.strokeWidth) > 0));
    }
    if (['IMG', 'IFRAME', 'CANVAS', 'VIDEO', 'svg', 'use'].includes(el.tagName)) return false;
    // A mark is not a container: a dot, a switch's knob, a meter's fill, an avatar's disc.
    const r = el.getBoundingClientRect();
    if ((r.width < 20 && r.height < 20) || r.height < 10) return false;
    if (parseFloat(cs.borderTopLeftRadius) >= Math.min(r.width, r.height) / 2 - 0.5 && Math.max(r.width, r.height) <= 40
        && Math.abs(r.width - r.height) < 2) return false;
    const bg = parseColors(cs.backgroundColor)[0];
    // A fill the colour of the page itself is the page, not a box on it.
    const samePage = bg && pageBg && bg.a > 0.97 && Math.abs(bg.r - pageBg.r) + Math.abs(bg.g - pageBg.g) + Math.abs(bg.b - pageBg.b) < 4;
    if (bg && bg.a > 0.03 && !samePage) return true;
    if (cs.backgroundImage && cs.backgroundImage !== 'none' && el.tagName !== 'SELECT') return true;
    if (bordered(cs)) return true;
    if (cs.boxShadow && cs.boxShadow !== 'none') return true;
    return false;
  }
  const boxes = shown.filter(isBox);
  const boxSet = new Set(boxes);
  // An SVG box sits inside another SVG box when it lies within it on the drawing.
  const svgBoxes = boxes.filter(b => b instanceof SVGElement).map(b => ({ b, r: b.getBoundingClientRect(), svg: b.ownerSVGElement }));
  function svgParents(b) {
    const r = b.getBoundingClientRect();
    return svgBoxes.filter(o => o.b !== b && o.svg === b.ownerSVGElement && o.r.left <= r.left + 0.5 && o.r.top <= r.top + 0.5
      && o.r.right >= r.right - 0.5 && o.r.bottom >= r.bottom - 0.5 && (o.r.width * o.r.height) > (r.width * r.height) + 1).length;
  }
  const depthOf = new Map();
  let deepest = 0, deepestPath = '';
  for (const b of boxes) {
    let d = 1;
    const path = [describe(b)];
    for (let a = b.parentElement; a && a !== document.body; a = a.parentElement) if (boxSet.has(a)) { d++; path.push(describe(a)); }
    if (b instanceof SVGElement) d += svgParents(b);
    depthOf.set(b, d);
    if (d > deepest) { deepest = d; deepestPath = path.reverse().join(' > '); }
  }

  // ---- walk everything shown -------------------------------------------------------------------
  const textEls = [];
  const sizes = new Set(), weights = new Set(), sizeWhere = {};
  const ellipsis = [];
  // K11: text that is one line by rule (a row, a heading, a tab, a stamp, a chip) and is drawn on more than one.
  const ONE_LINE = '.prep-row, .ledger-row, .row, .title-bar, .page-bar, .chan-bar, .sg-tabs, .side-list a, .side-head, .pill, .tag, .stamp, .prep-stamp';
  const PROSE = '.ledger-said, .prep-side, .prep-not, .msg, .card-msg, .decision-note, p, textarea';
  const wrapped = [];
  for (const el of shown) {
    const cs = getComputedStyle(el);
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if (own) {
      // A person's or group's initials in their disc are a mark, not words.
      if (!el.closest('.avatar')) textEls.push(el);
      const fs = Math.round(parseFloat(cs.fontSize) * 2) / 2;
      if (fs > 0) { sizes.add(fs); (sizeWhere[fs] = sizeWhere[fs] || new Set()).add(describe(el)); }
      weights.add(cs.fontWeight);
      addHue(el, parseColors(el instanceof SVGElement ? cs.fill : cs.color)[0], 'text');
      // A line cut to its room by the console ends on a whole word and a visible … with the whole of it in its title (2026-12-23).
      const honest = /…$/.test(own) && (el.dataset.full || el.title || '').startsWith(own.slice(0, -1).trimEnd());
      if (/…$|\.\.\.$/.test(own) && !honest) ellipsis.push(describe(el) + ': ' + own.slice(-40));
      if (el instanceof HTMLElement && !el.children.length && el.closest(ONE_LINE) && !el.closest(PROSE)) {
        // Lines of TEXT, not the box (a padded button or pill is taller than a line and is still one): a Range
        // over the element's text, its line boxes grouped by their top within a few pixels.
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = [];
        for (const q of range.getClientRects()) {
          if (q.width < 1 || q.height < 1) continue;
          if (!tops.some(t => Math.abs(t - q.top) < 4)) tops.push(q.top);
        }
        if (tops.length > 1) wrapped.push(describe(el) + ': ' + own.slice(0, 40) + ` (${tops.length} lines)`);
      }
    }
    if (el instanceof HTMLElement && cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) ellipsis.push(describe(el) + ' (cut by text-overflow)');
    if (el instanceof HTMLElement && parseInt(cs.webkitLineClamp || cs.lineClamp || 0) > 0 && el.scrollHeight > el.clientHeight + 1) ellipsis.push(describe(el) + ' (cut by line-clamp)');
    if (el instanceof SVGElement) {
      if (el.tagName !== 'text' && el.tagName !== 'tspan') {
        addHue(el, parseColors(cs.fill)[0], 'fill');
        if (parseFloat(cs.strokeWidth) > 0) addHue(el, parseColors(cs.stroke)[0], 'stroke');
      }
      if (/url\(#([^)"']+)/.test(cs.stroke + cs.fill)) {
        const id = (cs.stroke + cs.fill).match(/url\(["']?#([^)"']+)/)[1];
        const g = document.getElementById(id);
        if (g) for (const s of g.querySelectorAll('stop')) addHue(el, parseColors(getComputedStyle(s).stopColor)[0], 'gradient');
      }
    } else {
      addHue(el, parseColors(cs.backgroundColor)[0], 'bg');
      for (const c of parseColors(cs.backgroundImage)) addHue(el, c, 'bg-image');
      for (const s of ['Top', 'Right', 'Bottom', 'Left']) {
        if (parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none') addHue(el, parseColors(cs['border' + s + 'Color'])[0], 'border');
      }
      if (ringOnly(cs.boxShadow)) for (const c of parseColors(cs.boxShadow)) addHue(el, c, 'ring');
    }
    checkDecor(el, cs);
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (!ps.content || ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') continue;
      checkDecor(el, ps, pseudo);
      addHue(el, parseColors(ps.backgroundColor)[0], pseudo);
    }
  }
  // The page's own backdrop counts too.
  for (const [el, pseudo] of [[document.body, ''], [document.body, '::before'], [document.body, '::after'], [document.documentElement, '']]) {
    const ps = getComputedStyle(el, pseudo || null);
    if (pseudo && (!ps.content || ps.content === 'none')) continue;
    checkDecor(el, ps, pseudo || '(page)');
    for (const c of parseColors(ps.backgroundImage)) addHue(el, c, 'page');
  }

  // ---- chips ---------------------------------------------------------------------------------------
  const CHIP = '.pill, .badge, .chip, .stamp, .state, .outcome-pill, .nav-count, .side-dot, .seg-count, .prep-stamp, .count-badge, [class*="-chip"], [class*="-pill"], [class*="-stamp"], [class*="-badge"]';
  const NORMAL = /^(on|ok|live|healthy|enabled|active|connected|ready|idle|fine|normal|sent|done|finished|completed|succeeded|auto mode on|graph on|all good)$/i;
  const chips = shown.filter(el => el.matches(CHIP) && !(el.parentElement && el.parentElement.closest(CHIP)));
  const chipInfo = chips.map(el => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const zero = /(^|\s)0(\s|$|\/)|^none$|^no /i.test(text);
    const normal = NORMAL.test(text) || / on$/i.test(text);
    const live = el.id === 'stream-pill' || !!el.closest('#stream-pill');
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
    const failed = /tone-failed|state-failed|state-interrupted|outcome-failed|is-failed/.test(cls);
    return { el: describe(el), text, zero, normal: normal && !live, live, failed, approval: !!el.closest('#home-now, #approvals-content') };
  });

  // ---- motion at rest ---------------------------------------------------------------------------
  const moving = new Set();
  for (const a of document.getAnimations()) {
    if (a.playState !== 'running') continue;
    const t = a.effect && a.effect.target;
    const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
    if (t && (timing.iterations === Infinity || timing.activeDuration === Infinity) && shownSet.has(t)) moving.add(t);
  }
  const smil = [...document.querySelectorAll('animateMotion, animate, animateTransform')].filter(a => a.parentElement && shownSet.has(a.parentElement));
  for (const a of smil) moving.add(a.parentElement);
  // Anything else that moves on its own between two looks 700 ms apart (script-driven motion).
  const before = new Map(shown.map(el => [el, (() => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(el).opacity].join(','); })()]));
  await new Promise(r => setTimeout(r, 700));
  for (const el of shown) {
    if (moving.has(el) || !el.isConnected) continue;
    const r = el.getBoundingClientRect();
    if ([r.x, r.y, r.width, r.height, getComputedStyle(el).opacity].join(',') !== before.get(el)) {
      // Count the outermost changed element only (its children move with it).
      let inner = false;
      for (let a = el.parentElement; a; a = a.parentElement) if (moving.has(a)) { inner = true; break; }
      if (!inner) moving.add(el);
    }
  }

  // ---- craft: the page's title bar, the card bars, the raised cards -------------------------------
  // A bar is a header band with a surface of its own; a page header lives in one (2026-11-17: "no
  // plaintext headers ever").
  const BAR = '.page-bar, .chan-bar, .title-bar, .sub-bar, .dialog-head, .schedule-head, .lane-head, .prep-side-head, .dr-side-head, .mg-side-head, .editor-head, .arch-detail-head, .conn-group-title, .bot-choice-title';
  const ROW = '.ln, .ln-day, .row, .msg-row, .person-row, .role-row, .request-card, .prep-row, .setting-row, .group-member, .instruction, .activity-row, .unassigned-row, .who-can-match, li, tr, .arch-part, .loop-step';
  const view = document.querySelector('#main [data-view]:not([hidden])') || document.body;
  function surfaced(el) {
    const cs = getComputedStyle(el);
    const bg = parseColors(cs.backgroundColor)[0];
    return (cs.backgroundImage && cs.backgroundImage !== 'none') || !!(bg && bg.a > 0.03);
  }
  const bars = shown.filter(el => el.matches(BAR) && surfaced(el));
  const h1 = [...view.querySelectorAll('h1')].find(h => shownSet.has(h));
  const pageBarEl = h1 && h1.closest('.page-bar, .chan-bar');
  const pageBar = {
    title: h1 ? h1.textContent.trim() : null,
    bar: !!(pageBarEl && surfaced(pageBarEl)),
    kind: pageBarEl ? (pageBarEl.matches('.chan-bar') ? 'chan' : 'page') : null,
    tile: !!(pageBarEl && [...pageBarEl.querySelectorAll('.pb-icon, .chan-bar-mark')].some(t => shownSet.has(t) && (surfaced(t) || pageBarEl.matches('.chan-bar')))),
    raised: !!(pageBarEl && realShadow(getComputedStyle(pageBarEl).boxShadow)),
  };
  // The name of the one thing opened (an approval, a row) is that thing's own title, not a section's heading.
  const bareHeadings = shown.filter(el => /^H[1-3]$/.test(el.tagName) && !el.matches('.decide-name, .op-name') && view.contains(el) && !el.closest(BAR) && !el.closest(ROW) && el.textContent.trim())
    .map(el => describe(el) + ': ' + el.textContent.trim().slice(0, 40));
  const bareBars = shown.filter(el => el.matches('.title-bar, .page-bar') && !surfaced(el)).map(describe);
  const cards = shown.filter(el => el.matches('.card:not(.card-flat), .panel') && view.contains(el));
  const raisedCards = cards.filter(el => realShadow(getComputedStyle(el).boxShadow));

  // K12: a name in the strip (the icons with their names at the far left) sits inside it with room on each side:
  // the box of its text is never within 8 pixels of the strip's edge (the owner, 2026-12-21: "make sure the words
  // fit within the sidebar"). The strip is the side's first column, var(--f-strip) wide.
  const stripRoom = [];
  const stripTight = [];
  const side = document.querySelector('#side, .side');
  const stripW = side ? parseFloat(getComputedStyle(side).getPropertyValue('--f-strip')) : NaN;
  if (side && stripW > 0) {
    const sl = side.getBoundingClientRect().left;
    for (const t of side.querySelectorAll('.side-nav .nav-text')) {
      if (!t.getClientRects().length || !t.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const q = range.getBoundingClientRect();
      if (q.width < 1) continue;
      const left = Math.round((q.left - sl) * 10) / 10, right = Math.round((sl + stripW - q.right) * 10) / 10;
      stripRoom.push({ name: t.textContent.trim(), left, right });
      if (left < 8 || right < 8) stripTight.push(`${t.textContent.trim()}: ${left}px left, ${right}px right of ${stripW}`);
    }
  }

  return {
    width: W,
    stripRoom,
    stripTight,
    // A row of the shared list is one line: it counts once, however many cells it has.
    textElements: textEls.length - textEls.filter(el => el.closest('.ln-row')).length + new Set(textEls.map(el => el.closest('.ln-row')).filter(Boolean)).size,
    sideText: textEls.filter(el => el.closest('#side')).length,
    // The page's frame: the rail and the title bars, which a page keeps however little it shows.
    frameText: textEls.filter(el => el.closest('#side, .page-bar, .chan-bar, .title-bar, .sub-bar, .under')).length,
    // Approvals as drawn by the approval card (a separate change owns how an approval is drawn).
    approvalText: textEls.filter(el => el.closest('#home-now .ln-open, #approvals-content')).length,
    // A tile or dispatch cell that counts something not normal (waiting, running, held, failing) is a
    // status at rest, like a pill: it is not counted as content to halve.
    alertText: textEls.filter(el => el.closest('.dispatch-cell, .fig:has(b[data-tone])')).length,
    // A line that says a list is empty is the absence of content, not content.
    emptyText: textEls.filter(el => el.closest('.empty-line, .empty-state, .approval-empty, .ln-none')).length,
    chips: chipInfo.length,
    chipsZero: chipInfo.filter(c => c.zero).length,
    chipsNormal: chipInfo.filter(c => c.normal).length,
    chipList: chipInfo,
    hues: Object.keys(hueUse).sort(),
    hueUse,
    greenOutsideLive: greenOff.length,
    greenOutsideLiveList: greenOff.slice(0, 12),
    hueWhere: Object.fromEntries(Object.entries(hueWhere).map(([k, v]) => [k, [...v].slice(0, 12)])),
    nesting: deepest,
    nestingPath: deepestPath,
    decorated: decorated.length,
    gradients: decorated.filter(d => d.why.some(w => w === 'gradient' || w === 'texture')).length,
    shadows: decorated.filter(d => d.why.some(w => w === 'shadow' || w === 'text-shadow' || w === 'glow')).length,
    decoratedList: decorated.slice(0, 60).map(d => d.el + ' [' + d.why.join(',') + ']'),
    fontSizes: [...sizes].sort((a, b) => a - b),
    fontWeights: [...weights].sort(),
    sizeWhere: Object.fromEntries(Object.entries(sizeWhere).map(([k, v]) => [k, [...v].slice(0, 10)])),
    moving: moving.size,
    movingList: [...moving].slice(0, 40).map(describe),
    ellipsis,
    wrapped,
    ellipsisCss: ellipsis.filter(e => / \(cut by /.test(e)).length,
    ellipsisText: ellipsis.filter(e => !/ \(cut by /.test(e)).length,
    marks: shown.filter(el => el.matches('.arch-mark, .arch-step-mark')).length,
    bars: bars.length,
    pageBar,
    bareHeadings: bareHeadings.slice(0, 20),
    bareBars,
    cards: cards.length,
    raisedCards: raisedCards.length,
    flatCards: cards.filter(el => !raisedCards.includes(el)).slice(0, 10).map(describe),
    deepBoxes: boxes.filter(b => depthOf.get(b) > 2).slice(0, 40).map(b => describe(b) + ' @' + depthOf.get(b)),
  };
})()
