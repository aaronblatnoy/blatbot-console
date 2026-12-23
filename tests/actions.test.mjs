// The Proactive page's Actions list (owner, 2026-12-21: the outcome stamps "are completely out of place with the rest
// of the design language"): the outcome shown is one named menu with no counts; the console's one row, whose outcome is
// its one status word. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { outcomeKeys, outcomeMenuHTML, rowHTML, listHTML, actionSource, needsHim, PRIMARY } from '../static/actions.js';

const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
const src = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
// The console's own table for a prepared action, read from console.js so the test holds the real words and tones.
const table = new Function(`${src.slice(src.indexOf('const STATUS = {'), src.indexOf('// A request or task state of the form'))}; return STATUS.prepared;`)();
const statusOf = (kind, v) => { const hit = table[v]; return hit ? { word: hit[0], tone: hit[1] } : { word: v, tone: 'ok' }; };
const h = { esc, statusOf, statusHTML: (k, v) => `<span class="st" data-tone="${statusOf(k, v).tone}">${statusOf(k, v).word}</span>`, ago: () => '2d ago', open: null, botAvatar: '/api/avatar' };

test('every outcome has its word and tone in one table: preparing run, asked wait, done ok, declined bad, lapsed off', () => {
  const want = { preparing: 'run', pending: 'wait', done: 'ok', taken: 'ok', delivered: 'ok', declined: 'bad', failed: 'bad', lapsed: 'off', dropped: 'off' };
  for (const [k, tone] of Object.entries(want)) assert.equal(table[k][1], tone, k);
  assert.equal(table.pending[0], 'Asked');
  for (const [word] of Object.values(table)) { assert.match(word, /^[A-Z][a-z ]+$/); assert.doesNotMatch(word, /^[A-Z ]+$/); }
});

test('the outcomes offered: every one the list holds, in a fixed order, as plain words with no counts', () => {
  const totals = { done: 80, declined: 16, pending: 3, dropped: 8, taken: 5, delivered: 3, lapsed: 0 };
  assert.deepEqual(outcomeKeys(totals), ['pending', 'done', 'taken', 'declined', 'delivered', 'dropped']);
  const html = outcomeMenuHTML(totals, 'taken', h);
  assert.deepEqual([...html.matchAll(/<option[^>]*>([^<]*)</g)].map(m => m[1]), ['Every outcome', 'Asked', 'Done', 'Taken', 'Declined', 'Delivered', 'Dropped']);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\d/);
  assert.doesNotMatch(html, /prep-stamp|<svg|prep-chip/);
  assert.match(html, /<select data-prep-outcome aria-label="Outcome">/);
  assert.match(html, /<option value="taken" selected>/);
  assert.deepEqual(PRIMARY, ['pending', 'preparing', 'done', 'taken', 'declined', 'lapsed', 'failed']);
});

test('a row: marked only when it waits on him, the real logo or Blatbot, who and about, the status word, when', () => {
  const asked = rowHTML({ request_id: 7, who: 'Robin', about: 'Garden party', outcome: 'pending', source_logo: 'google.com', created_at: 1 }, h);
  assert.match(asked, /class="ln is-needs"/);
  assert.match(asked, /<span class="ln-mark"><img src="[^"]*google\.svg/);
  assert.match(asked, /<span class="ln-who"><b>Robin<\/b><\/span><span class="ln-what"><i>Garden party<\/i><\/span>/);
  assert.match(asked, /<span class="ln-st"><span class="st" data-tone="wait">Asked<\/span><\/span><time class="ln-when"[^>]*>2d ago<\/time>/);
  const done = rowHTML({ request_id: 8, who: 'An update', about: 'x', outcome: 'done', source: 'garden_feed', source_title: 'Garden feed', created_at: 1 }, h);
  assert.match(done, /class="ln is-done"/);
  assert.match(done, /<span class="ln-mark is-face"><img src="\/api\/avatar"/);
  assert.match(done, /<b>Blatbot<\/b><i>Garden feed<\/i>/, 'what Blatbot raised itself is named by Blatbot and its feed, never "An update"');
  assert.match(done, /data-tone="ok">Done</, 'a finished row shows its true word');
  assert.equal(needsHim({ outcome: 'declined' }), false);
  assert.deepEqual(actionSource({ source: 'garden_feed' }), { bot: true });
  assert.equal(listHTML([], h).replace(/<[^>]+>/g, ''), 'None', 'an empty list is one short word');
});

test('the page draws no stamp, no counted chip and no raw request number', () => {
  const pjs = readFileSync(new URL('../static/prepared.js', import.meta.url), 'utf8');
  const list = pjs.slice(pjs.indexOf('function renderList()'), pjs.indexOf('function renderDowngrades()'));
  assert.doesNotMatch(list, /outcomeStamp|prep-chip|totals\[o\]/);
  assert.doesNotMatch(pjs, /· #\$\{i\.request_id\}/, 'no raw request number in the panel head');
  const css = readFileSync(new URL('../static/list.css', import.meta.url), 'utf8');
  assert.match(css, /\.ln-who > \*, \.ln-what > \* \{[^}]*white-space: nowrap/);
});

test('a preview is words a person wrote or nothing: no JSON, no field dump, never the name again', async () => {
  const { previewOf } = await import('../static/actions.js');
  assert.equal(previewOf('New note. {"draft": null, "prepared_at": "2030-05-01T10:00:00Z"}. Choose; Choose the club to file the New note under', 'New note'), '');
  assert.equal(previewOf('Seed swap (Spring fair). Seed swap. Review before sending. Review; Review before sending; Spring fair', 'Seed swap'), 'Spring fair. Review before sending.');
  assert.equal(previewOf('Plant list. Draft the list for your review. Review; Draft the list for your review', 'Plant list'), 'Draft the list for your review.');
  assert.equal(previewOf('I would like to join the club. Thank you, Kim. Kim; Lee; kl123', 'An update'), 'I would like to join the club. Thank you, Kim.');
  assert.equal(previewOf('greenhouse-api. application; exited:unhealthy', 'An update'), 'greenhouse-api.');
  assert.equal(previewOf('{"a": 1, "b": [1, 2', 'X'), '', 'a JSON object cut short is still dropped');
  assert.equal(previewOf('photo\nphoto\nphoto', 'Robin'), 'photo');
  assert.equal(previewOf('Can you water the tomatoes tomorrow', 'Robin'), 'Can you water the tomatoes tomorrow');
  const html = rowHTML({ request_id: 9, who: 'New note', about: 'New note. {"draft": null}. Choose; Choose one', outcome: 'done', created_at: 1 }, h);
  assert.doesNotMatch(html, /<i>/, 'nothing readable left: no preview at all');
});
