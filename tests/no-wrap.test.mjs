// Text in a row never wraps (the owner, 2026-12-20: "text should never ever ever wrap. lint this").
// A row, a heading, a tab, a stamp or a chip is one line. This reads every stylesheet and fails on any rule
// that lets one of them wrap; the rendered pages are held by the calm check's K11 (e2e/check_calm.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../static/', import.meta.url);
// What is one line: rows of every list, their cells, headings, tabs, stamps and chips.
const ONE_LINE = /\.(?:prep-row|sg-row|goal-row|ledger-row|ledger-title|ledger-verdict|prep-name|prep-cell|goal-line|goal-line-text|goal-title|goal-act|goal-step|prep-why|sg-who|sg-what-line|sg-day|sg-tab|st|row-title|row-who|person-name|conn-name|group-member-name|title-bar|page-bar|chan-bar|side-head-title|nav-text|pill|tag|stamp|prep-stamp)\b/;
// What is prose and may run over lines: what opens under a row after a click.
const PROSE = /\.(?:ledger-said|prep-side|prep-not\b(?!-row)|goal-event|msg|card-msg|decision-note)/;
const WRAPS = /(?:white-space\s*:\s*(?:normal|pre-wrap|pre-line|break-spaces)|overflow-wrap\s*:\s*(?:anywhere|break-word)|word-break\s*:\s*break-all|-webkit-line-clamp\s*:\s*[2-9])/;

function rules(css) {
  const out = [];
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push({ selector: m[1].trim(), body: m[2] });
  return out;
}

test('no stylesheet lets the text of a row, a heading, a tab, a stamp or a chip wrap', () => {
  const found = [];
  for (const name of readdirSync(DIR).filter(n => n.endsWith('.css'))) {
    for (const { selector, body } of rules(readFileSync(new URL(name, DIR), 'utf8'))) {
      if (!WRAPS.test(body)) continue;
      for (const one of selector.split(',').map(s => s.trim())) {
        const last = one.split(/\s+|>/).filter(Boolean).pop() || '';
        if (ONE_LINE.test(last) && !PROSE.test(one)) found.push(`${name}: ${one} { ${body.trim().slice(0, 80)} }`);
      }
    }
  }
  assert.deepEqual(found, [], `these rules let one-line text wrap:\n${found.join('\n')}`);
});

test('the rule that keeps rows on one line is in the last stylesheet loaded', () => {
  const frame = readFileSync(new URL('frame.css', DIR), 'utf8');
  assert.match(frame, /\.prep-row > \*[^{]*\{ white-space: nowrap; \}/);
});
