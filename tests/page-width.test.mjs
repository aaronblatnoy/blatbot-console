// Pages use the width the window has (the owner, 2026-12-21: "why the margins"). No list, no Approvals, no Suggested and
// no Goals is held to a column narrower than the page; a conversation and Settings keep a reading column.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../static/', import.meta.url);
const read = name => readFileSync(new URL(name, DIR), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = readdirSync(DIR).filter(n => n.endsWith('.css')).flatMap(n => [...read(n).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] })));

for (const id of ['approvals', 'todo', 'goals', 'runs', 'inbox', 'timers', 'outbox', 'proactive']) {
  test(`${id}: the page fills the window's width`, () => {
    const held = rules.filter(r => new RegExp(`#${id}(?:\\.section)?$`).test(r.sel) && /(?:max-width|--col)\s*:\s*(?!none|100%)/.test(r.body));
    assert.deepEqual(held, [], `#${id} is held to a column`);
  });
}

test('a conversation keeps its reading column (768)', () => {
  assert.match(read('tokens.css'), /--f-column\s*:\s*768px/);
});
