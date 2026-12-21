// Pages use the width the window has (the owner, 2026-12-21: "why the margins"). Approvals, To do (or
// Suggested) and Goals grow their column with the window up to 1280; a conversation keeps its reading column.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const frame = readFileSync(new URL('../static/frame.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function rulesFor(id) {
  const out = [];
  for (const m of frame.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    if (new RegExp(`#${id}\\b`).test(sel)) out.push({ sel, body: m[2] });
  }
  return out;
}

for (const id of ['approvals', 'todo', 'suggested', 'goals']) {
  test(`${id}: its column grows to 1280 and its section is not capped`, () => {
    const rules = rulesFor(id);
    assert.ok(rules.some(r => /\.f-skin/.test(r.sel) && /--f-col\s*:\s*1280px/.test(r.body) && /--f-column\s*:\s*1280px/.test(r.body)),
      `frame.css has no rule giving #${id} a 1280 column`);
    assert.ok(rules.some(r => /\.section/.test(r.sel) && /max-width\s*:\s*none/.test(r.body)), `frame.css leaves #${id}'s section capped`);
  });
}

test('a conversation keeps its reading column (768)', () => {
  assert.match(frame, /--f-column\s*:\s*768px/);
});
