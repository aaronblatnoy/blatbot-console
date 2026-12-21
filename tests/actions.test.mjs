// The Proactive page's Actions list (owner, 2026-12-21: the outcome stamps "are completely out of place with the rest
// of the design language"): word tabs by outcome on one line with no counts, the rest behind More; thin rows whose
// outcome is the console's one status word. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tabKeys, tabsHTML, rowHTML, listHTML, actionSource, needsHim, PRIMARY } from '../static/actions.js';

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

test('tabs: All then the outcomes present, in a fixed order, as plain words with no counts; the rest behind More', () => {
  const totals = { done: 80, declined: 16, pending: 3, dropped: 8, taken: 5, delivered: 3 };
  assert.deepEqual(tabKeys(totals), { tabs: ['pending', 'done', 'taken', 'declined'], more: ['delivered', 'dropped'] });
  const html = tabsHTML(totals, 'all', h);
  assert.deepEqual([...html.matchAll(/class="pa-tab"[^>]*>([^<]*)</g)].map(m => m[1]), ['All', 'Asked', 'Done', 'Taken', 'Declined']);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\d/);
  assert.doesNotMatch(html, /prep-stamp|<svg|prep-chip/);
  assert.match(html, /<select class="pa-more" data-prep-more aria-label="More"><option value="">More<\/option><option value="delivered">Delivered/);
  assert.deepEqual(PRIMARY, ['preparing', 'pending', 'done', 'taken', 'declined', 'lapsed', 'failed']);
});

test('a row: a dot only when it waits on him, the real logo or Blatbot, who and about, the status word, when', () => {
  const asked = rowHTML({ request_id: 7, who: 'Robin', about: 'Garden party', outcome: 'pending', source_logo: 'google.com', created_at: 1 }, h);
  assert.match(asked, /class="pa-row is-needs"/);
  assert.match(asked, /<span class="pa-dot is-on"><\/span><span class="pa-mark is-logo"><img src="[^"]*google\.svg/);
  assert.match(asked, /<b class="row-who">Robin<\/b><i class="row-who">Garden party<\/i>/);
  assert.match(asked, /<span class="pa-st"><span class="st" data-tone="wait">Asked<\/span><\/span><span class="pa-when">2d ago<\/span>/);
  const done = rowHTML({ request_id: 8, who: 'An update', about: 'x', outcome: 'done', source: 'garden_feed', created_at: 1 }, h);
  assert.match(done, /class="pa-row is-done"/);
  assert.match(done, /<span class="pa-dot"><\/span><span class="pa-mark is-bot"><img src="\/api\/avatar"/);
  assert.match(done, /data-tone="ok">Done</, 'a finished row shows its true word');
  assert.equal(needsHim({ outcome: 'declined' }), false);
  assert.deepEqual(actionSource({ source: 'garden_feed' }), { bot: true });
  assert.match(listHTML([], h), /<span>About<\/span><span>Outcome<\/span><span class="end">When<\/span>/);
});

test('the page keeps its tabs on one line and draws no stamp', () => {
  const pjs = readFileSync(new URL('../static/prepared.js', import.meta.url), 'utf8');
  const list = pjs.slice(pjs.indexOf('function renderList()'), pjs.indexOf('function renderDowngrades()'));
  assert.doesNotMatch(list, /outcomeStamp|prep-chip|totals\[o\]/);
  assert.match(list, /while \(bar\.scrollWidth > bar\.clientWidth \+ 1 && movable\.length\)/);
  assert.doesNotMatch(pjs, /· #\$\{i\.request_id\}/, 'no raw request number in the panel head');
  const css = readFileSync(new URL('../static/prepared.css', import.meta.url), 'utf8');
  assert.match(css, /\.pa-tab \{[^}]*white-space: nowrap/);
  assert.match(css, /\.pa-row > \* \{[^}]*white-space: nowrap/);
});
