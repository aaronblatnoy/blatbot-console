// Nothing in the console draws a blue outline, ring, border or glow because it has focus (the owner, 2026-12-21:
// "you need to have some kind of lint that forbids these stupid blue outlines"; before that "i also hate these blue
// outlines", "remove the blue circle around the text box"). A click shows no focus mark; focus reached from the
// keyboard shows one quiet neutral edge, drawn only while the root carries data-keyboard (static/keys.js).
//
// This reads every stylesheet under static/ (not static/vendor/), nested @media / @container / @supports blocks
// included, and fails, naming the file and line, when:
//   (a) a rule whose selector has :focus, :focus-visible or :focus-within (outside a :not()) names an accent token or
//       a colour whose blue channel dominates, or uses outline: auto;
//   (b) any rule anywhere sets outline or outline-color to such a colour;
//   (c) the keyboard-only rule or its listener is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../static/', import.meta.url);
const FILES = readdirSync(DIR).filter(f => f.endsWith('.css')).sort();

// ---- a small CSS reader: rules with their selector and declarations, each with its line --------------------------
export function parse(css) {
  const rules = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const lineAt = (() => { const starts = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
    return i => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= i) lo = mid; else hi = mid - 1; } return lo + 1; }; })();
  function block(start, end, context) {
    let i = start;
    while (i < end) {
      const open = text.indexOf('{', i);
      const semi = text.indexOf(';', i);
      if (open === -1 || open >= end) break;
      if (semi !== -1 && semi < open && /^\s*@/.test(text.slice(i, semi))) { i = semi + 1; continue; }   // @import, @charset
      const head = text.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < end && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const close = j - 1;
      if (/^@(media|container|supports|layer|document|scope)\b/.test(head)) block(open + 1, close, context.concat(head));
      else if (/^@/.test(head)) { /* @keyframes, @font-face, @property: no selectors to judge */ }
      else if (text.slice(open + 1, close).includes('{')) block(open + 1, close, context.concat(head));   // nesting
      else {
        const decls = [];
        let k = open + 1;
        for (const part of text.slice(open + 1, close).split(';')) {
          const c = part.indexOf(':');
          if (c !== -1 && part.trim()) {
            const lead = part.length - part.trimStart().length;
            decls.push({ prop: part.slice(0, c).trim().toLowerCase(), value: part.slice(c + 1).trim(), line: lineAt(k + lead) });
          }
          k += part.length + 1;
        }
        rules.push({ selector: head, line: lineAt(i + (text.slice(i, open).length - text.slice(i, open).trimStart().length)), decls, context });
      }
      i = close + 1;
    }
  }
  block(0, text.length, []);
  return rules;
}

// ---- colours -------------------------------------------------------------------------------------------------------
const BLUE_WORDS = /(?:^|[\s,(])(?:blue|highlight|-webkit-focus-ring-color|dodgerblue|royalblue|cornflowerblue|deepskyblue|steelblue|skyblue|lightskyblue|navy|mediumblue|darkblue)(?=$|[\s,);])/i;
function channels(value) {
  const out = [];
  for (const m of value.matchAll(/#([0-9a-f]{3,8})\b/gi)) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map(c => c + c).join('');
    if (h.length === 6 || h.length === 8) out.push([0, 2, 4].map(o => parseInt(h.slice(o, o + 2), 16)));
  }
  for (const m of value.matchAll(/rgba?\(([^)]*)\)/gi)) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(p => p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p));
    if (parts.length === 3 && parts.every(Number.isFinite)) out.push(parts);
  }
  return out;
}
const blueDominant = ([r, g, b]) => b >= 128 && b - Math.max(r, g) >= 40;
export function hasBlueColour(value) { return BLUE_WORDS.test(value) || channels(value).some(blueDominant); }

// ---- tokens: an accent by name, or any custom property that resolves (anywhere) to a blue ----------------------------
const ACCENTS = ['f-ring', 'f-ring-hi', 'accent', 'accent-hi', 'glow', 'd-accent', 'd-accent-hi', 'f-accent', 'f-pick', 'mark-hi', 'mark-line', 'mark-fill'];
const all = FILES.map(file => ({ file, rules: parse(readFileSync(new URL(file, DIR), 'utf8')) }));
const defs = new Map();
for (const { rules } of all) for (const r of rules) for (const d of r.decls) if (d.prop.startsWith('--')) {
  const name = d.prop.slice(2);
  if (!defs.has(name)) defs.set(name, []);
  defs.get(name).push(d.value);
}
const blueTokens = new Set(ACCENTS);
for (let changed = true; changed;) {
  changed = false;
  for (const [name, values] of defs) {
    if (blueTokens.has(name)) continue;
    if (values.some(v => hasBlueColour(v) || [...v.matchAll(/var\(\s*--([\w-]+)/g)].some(m => blueTokens.has(m[1])))) { blueTokens.add(name); changed = true; }
  }
}
function blueIn(value) {
  if (hasBlueColour(value)) return 'a blue colour';
  const t = [...value.matchAll(/var\(\s*--([\w-]+)/g)].map(m => m[1]).find(n => blueTokens.has(n));
  return t ? `--${t}` : '';
}
// A selector that marks focus: :focus, :focus-visible or :focus-within not inside a :not(...).
const marksFocus = sel => /:focus/.test(sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ''));

test('the colour reader knows a blue from a neutral', () => {
  for (const v of ['#3d96ea', '#4f8cff', 'rgba(61, 150, 234, .25)', 'rgb(61 150 234 / 25%)', '2px solid blue', 'auto Highlight', '1px solid -webkit-focus-ring-color'])
    assert.ok(hasBlueColour(v), v);
  for (const v of ['rgba(236, 239, 247, .72)', '#fff', 'rgba(69,214,196,.12)', '#ffb547', 'color-mix(in srgb, currentColor 40%, transparent)', 'var(--f-line)'])
    assert.ok(!hasBlueColour(v), v);
  assert.equal(parse('@media (x) { @container y (min-width: 1px) { .a:focus { outline: 1px solid #00f; } } }')[0].selector, '.a:focus');
});

test('(a) no focus rule draws a blue, an accent or outline: auto', () => {
  const bad = [];
  for (const { file, rules } of all) for (const r of rules) {
    if (!marksFocus(r.selector)) continue;
    for (const d of r.decls) {
      if (d.prop.startsWith('--')) continue;
      const why = blueIn(d.value) || ((d.prop === 'outline' || d.prop === 'outline-style') && /\bauto\b/.test(d.value) ? 'outline: auto' : '');
      if (why) bad.push(`static/${file}:${d.line} ${r.selector.replace(/\s+/g, ' ').slice(0, 80)} { ${d.prop}: ${d.value} } (${why})`);
    }
  }
  assert.deepEqual(bad, [], '\n' + bad.join('\n'));
});

// A selector list that names an element both with and without focus (".x, .x:focus { ... }") styles it the same
// either way: that is not a focus mark.
const unfocus = sel => sel.replace(/:is\((?::focus(?:-visible|-within)?\s*,?\s*)+\)|:focus(?:-visible|-within)?/g, '').replace(/\s+/g, ' ').trim();
function focusOnly(selector) {
  const list = selector.split(/,(?![^()]*\))/).map(s => s.trim());
  const plain = new Set(list.filter(s => !marksFocus(s)).map(s => s.replace(/\s+/g, ' ')));
  return list.filter(s => marksFocus(s) && !plain.has(unfocus(s)));
}

test('(a2) no focus rule changes a border or adds a shadow to mark focus (a text field keeps its colours)', () => {
  const bad = [];
  for (const { file, rules } of all) for (const r of rules) {
    if (!focusOnly(r.selector).length) continue;
    for (const d of r.decls) {
      if (!/^(border(-(top|right|bottom|left))?(-color)?|box-shadow)$/.test(d.prop)) continue;
      if (/^(none|0|0px|transparent)(\s*!important)?$/.test(d.value)) continue;
      bad.push(`static/${file}:${d.line} ${r.selector.replace(/\s+/g, ' ').slice(0, 80)} { ${d.prop}: ${d.value} }`);
    }
  }
  assert.deepEqual(bad, [], '\n' + bad.join('\n'));
});

test('(b) nothing anywhere sets an outline to a blue', () => {
  const bad = [];
  for (const { file, rules } of all) for (const r of rules) for (const d of r.decls) {
    if (d.prop !== 'outline' && d.prop !== 'outline-color') continue;
    const why = blueIn(d.value);
    if (why) bad.push(`static/${file}:${d.line} ${r.selector.replace(/\s+/g, ' ').slice(0, 80)} { ${d.prop}: ${d.value} } (${why})`);
  }
  assert.deepEqual(bad, [], '\n' + bad.join('\n'));
});

test('(c) focus from the keyboard shows one quiet neutral edge, set by the listener on the root', () => {
  const keyRules = all.flatMap(({ file, rules }) => rules.filter(r => /\[data-keyboard\]/.test(r.selector) && /:focus-visible/.test(r.selector)).map(r => ({ file, r })));
  const edge = keyRules.find(({ r }) => r.decls.some(d => d.prop === 'outline' && /^1px solid /.test(d.value) && !blueIn(d.value)));
  assert.ok(edge, 'no [data-keyboard] :focus-visible rule drawing a 1px neutral outline');
  assert.ok(edge.r.decls.some(d => d.prop === 'outline-offset' && /2px/.test(d.value)), 'the keyboard edge has no 2px offset');
  // A click or a tap shows nothing: the edge is drawn only under [data-keyboard], so no other rule draws an outline on focus.
  const drawn = all.flatMap(({ file, rules }) => rules.filter(r => marksFocus(r.selector) && !/\[data-keyboard\]/.test(r.selector)
    && r.decls.some(d => (d.prop === 'outline' || d.prop === 'outline-width') && !/^(none|0|0px)\b/.test(d.value))).map(r => `static/${file}:${r.line} ${r.selector}`));
  assert.deepEqual(drawn, [], 'focus outlines drawn outside the keyboard rule:\n' + drawn.join('\n'));
  const js = readFileSync(new URL('keys.js', DIR), 'utf8');
  assert.match(js, /keydown/);
  assert.match(js, /Tab/);
  assert.match(js, /Arrow/);
  assert.match(js, /setAttribute\(\s*['"]data-keyboard['"]/);
  assert.match(js, /pointerdown[\s\S]*removeAttribute\(\s*['"]data-keyboard['"]/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<script[^>]+src="\/static\/keys\.js/);
});
