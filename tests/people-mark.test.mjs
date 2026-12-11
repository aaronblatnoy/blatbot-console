import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const src = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
const line = src.split('\n').find(l => l.startsWith('const contactMark'));
const contactMark = new Function(`${line}; return contactMark;`)();

test('a person named from Apple Contacts gets the contact-card mark, with no visible text', () => {
  const html = contactMark({ display_source: 'apple' });
  assert.match(html, /class="contact-mark"/);
  assert.equal(html.replace(/<[^>]*>/g, '').trim(), '');
});

test('everyone else gets nothing', () => {
  for (const p of [{ display_source: 'hand' }, { display_source: 'platform' }, {}, null]) assert.equal(contactMark(p), '');
});
