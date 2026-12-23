// The Suggested page (static/todo.js): the tasks Blatbot suggests, as thin rows with their cards' own buttons.
// The owner, 2026-12-21: "to do should literally be suggested tasks, but presented in console" and "you should even
// rename it to suggested". Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verbFor, statusOf, isOpen, shownRows, serviceOf, markOf, noIds, nameOf, wordsOf, itemHTML, listHTML, groupByDay, OPEN_FOR_S, tabOf, tabsHTML, whenText, DAYS_OVER, EMPTY } from '../static/todo.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const NOW = 1_800_000_000;
const row = (over = {}) => ({ id: 41, text: 'Sam Doe asked on the club form whether he can join. I would check the policy and draft a reply.',
  task: 'Read the form entry and draft a short reply from me; do not send it.', why: 'He wrote a few minutes ago.',
  refs: ['mail:box-a:00aa11bb22cc33dd'], status: 'pending', created_at: NOW - 600, kind: 'reply', ...over });
const strip = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the first button names the write the card names: Draft for a reply, Save for work', () => {
  assert.equal(verbFor('reply'), 'Draft');
  assert.equal(verbFor('followup'), 'Draft');
  assert.equal(verbFor('fix'), 'Draft');
  assert.equal(verbFor('work'), 'Save');
  assert.equal(verbFor('deadline'), 'Save');
  assert.equal(verbFor(''), 'Save');
  for (const k of ['reply', 'work', 'other', 'nonsense']) assert.doesNotMatch(verbFor(k), /^(Yes|No|Approve|Reject|Allow)$/);
});

test('a suggestion is his to take while it waits, and for a day after it lapses', () => {
  assert.equal(isOpen(row(), NOW), true);
  assert.equal(isOpen(row({ status: 'expired', created_at: NOW - OPEN_FOR_S + 60 }), NOW), true);
  assert.equal(isOpen(row({ status: 'expired', created_at: NOW - OPEN_FOR_S - 60 }), NOW), false);
  for (const status of ['accepted', 'dismissed', 'failed']) assert.equal(isOpen(row({ status }), NOW), false, status);
});

test('only what reached him is listed, newest first', () => {
  const rows = shownRows({ rows: [row({ id: 1, created_at: NOW - 900 }), row({ id: 2, status: 'failed' }), row({ id: 3, created_at: NOW - 60 }), row({ id: 4, text: ' ' })] });
  assert.deepEqual(rows.map(r => r.id), [3, 1]);
  assert.deepEqual(shownRows(null), []);
});

test('a row carries the real logo of where it came from, Blatbot\'s own picture for its own, never a line icon', () => {
  assert.equal(serviceOf(['mail:box-a:00aa11bb22cc33dd']), 'gmail');
  assert.equal(serviceOf(['coursework Homework 4']), 'd2l');
  assert.equal(serviceOf(['event 11am Weekly sync']), 'google calendar');
  assert.equal(serviceOf(['PR #12 lock path fix']), 'github');
  assert.equal(serviceOf(['mac_messages:mac:+15555550100:abc']), 'imessage');
  assert.match(markOf(row()).logo, /\/static\/logos\/gmail\.svg/);
  assert.match(markOf(row({ refs: ['coursework Homework 4'] })).logo, /d2l\.svg/);
  // what Blatbot raised by itself: its own picture
  for (const refs of [[], ['follow-up #61'], ['schedule #12', 'request #700'], ['goal 4']]) assert.deepEqual(markOf(row({ refs })), { bot: true }, refs.join());
  // the gateway's source: the product's own file when there is one, else the gateway's logo of the connection's domain
  assert.match(markOf(row({ refs: ['club_tasks:7'], source: { key: 'club_tasks', group: 'Work', connection: 'sample-app', title: 'Sample App', logo: 'sample.example' } }), '/console/api').logo,
    /^\/console\/api\/connections\/logo\/sample\.example$/);
  assert.match(markOf(row({ source: { key: 'inbox_a', group: 'Mail', connection: 'box-a', title: 'Box A', logo: 'google.com' } }), '/api').logo, /gmail\.svg/);
  assert.match(markOf(row({ refs: [], source: { key: 'work_chat', group: 'Chats', connection: 'telegram', title: 'Work chats', logo: '' } }), '/api').logo, /telegram\.svg/);
  assert.deepEqual(markOf(row({ refs: [], source: { key: '', title: '' } })), { bot: true });
  assert.deepEqual(markOf(row({ refs: ['club_tasks:7'] })), {});
  // the marks drawn: an image, or nothing; never a drawn icon
  for (const r of [row(), row({ refs: [] }), row({ refs: ['club_tasks:7'] })]) {
    const head = itemHTML(r, { botAvatar: '/console/api/avatar' }, NOW).split('<span class="ln-who')[0];
    assert.doesNotMatch(head, /<svg|<path|<circle|sg-kind|prep-stamp/);
    assert.doesNotMatch(strip(`${head}>`), /\w/);
  }
  assert.match(itemHTML(row({ refs: [] }), { botAvatar: '/console/api/avatar' }, NOW), /class="ln-mark is-face"><img src="\/console\/api\/avatar"/);
});

test('no raw id reaches him', () => {
  assert.equal(noIds('Follow-up #61 is due at 4pm'), 'Follow-up is due at 4pm');
  assert.equal(noIds('Requests #699-#702 all failed'), 'Requests all failed');
  assert.equal(noIds('Read it (message box-a:1a280cf12ffe2d41) and reply'), 'Read it and reply');
  assert.equal(noIds('see 123e4567-e89b-12d3-a456-426614174000 now'), 'see now');
  assert.equal(noIds('Homework #4 is due'), 'Homework #4 is due');
  const html = itemHTML(row({ text: 'Request #684 failed. I would retry it.', why: 'Schedule #12 failed (mail:box:1a2b3c4d5e6f7a8b).' }), { open: '41', more: '41' }, NOW);
  assert.doesNotMatch(strip(html), /#\d{2,}|[0-9a-f]{12,}/);
});

test('the name is the first sentence, whole words, no leftover structure', () => {
  assert.equal(nameOf(row().text), 'Sam Doe asked on the club form whether he can join');
  assert.equal(nameOf('Fw: Plan asked: {"draft": "Hi"}'), 'Fw: Plan asked');
  assert.equal(wordsOf('Fw: Plan asked: {"draft": "Hi"}'), 'Fw: Plan asked');
});

test('at rest a row is its mark, who, its name, where it stands and when; nothing else', () => {
  const html = itemHTML(row(), {}, NOW);
  const head = html.match(/<button type="button" class="ln-row"[\s\S]*?<\/time><\/button>/)[0];
  const words = strip(head);
  const lead = 'Blatbot Sam Doe asked on the club form whether he can join Waiting on you ';
  assert.ok(words.startsWith(lead), words);
  assert.equal(words.slice(lead.length), '10 min ago');
  assert.match(head, /<span class="ln-st"><span class="st" data-tone="wait">Waiting on you<\/span><\/span>/);
  assert.match(html, /class="ln is-needs"/);
  assert.match(html, /aria-expanded="false"/);
});

test('opened, an open suggestion shows what and why and its card\'s named buttons: the verb, Skip, More', () => {
  const html = itemHTML(row(), { open: '41' }, NOW);
  assert.match(html, /class="ln is-needs is-open"/);
  assert.match(html, /<div class="op-block">Sam Doe asked on the club form whether he can join\. I would check the policy and draft a reply\.<\/div>/);
  assert.match(html, /<div class="op-block is-quiet">He wrote a few minutes ago\.<\/div>/);
  assert.match(html, /data-sg-act="yes"[^>]*>Draft<\/button>/);
  assert.match(html, /class="button button-quiet" data-sg-act="no"[^>]*>Skip<\/button>/);
  assert.equal((html.match(/button-primary/g) || []).length, 1);
  assert.match(html, /data-sg-more aria-expanded="false">More<\/button>/);
  assert.match(itemHTML(row(), { open: '41', more: '41' }, NOW), /data-sg-more aria-expanded="true">Hide<\/button>/);
  // every control is named in words; none is an icon alone
  for (const b of html.match(/<button[\s\S]*?<\/button>/g)) assert.match(strip(b), /\w/);
});

test('where it stands is one plain word from its record, coloured by tone, in its own column', () => {
  const at = (over) => statusOf(row(over), NOW);
  assert.deepEqual(at({}), { word: 'Waiting on you', tone: 'wait' });
  assert.deepEqual(at({ status: 'expired', created_at: NOW - 3600 }), { word: 'Waiting on you', tone: 'wait' });
  assert.deepEqual(at({ status: 'accepted' }), { word: 'Started', tone: 'ok' });
  assert.deepEqual(at({ status: 'dismissed' }), { word: 'Skipped', tone: 'off' });
  assert.deepEqual(at({ status: 'expired', created_at: NOW - 2 * OPEN_FOR_S }), { word: 'Lapsed', tone: 'off' });
});

test('one he answered reads as answered: no buttons, its word in the status column, no stamp or pill', () => {
  for (const [status, word, tone] of [['accepted', 'Started', 'ok'], ['dismissed', 'Skipped', 'off'], ['expired', 'Lapsed', 'off']]) {
    const html = itemHTML(row({ status, created_at: NOW - 2 * OPEN_FOR_S }), { open: '41' }, NOW);
    assert.doesNotMatch(html, /data-sg-act/, status);
    assert.match(html, /class="ln is-done is-open"/, status);
    assert.match(html, new RegExp(`<span class="st" data-tone="${tone}">${word}</span>`), status);
    assert.doesNotMatch(html, /prep-stamp|class="pill|class="stamp/, status);
  }
});

test('a pressed button is held until the answer is back', () => {
  const html = itemHTML(row(), { open: '41', busy: new Map([['41', 'yes']]) }, NOW);
  assert.match(html, /button-primary is-busy" data-sg-act="yes" disabled/);
  assert.match(html, /data-sg-act="no" disabled/);
});

test('days are plain headings with no counts; an empty list is one short word', () => {
  const now = new Date(NOW * 1000);
  const rows = [row({ id: 1, created_at: NOW - 60 }), row({ id: 2, created_at: NOW - 86400 - 60 }), row({ id: 3, created_at: NOW - 9 * 86400 })];
  // a short list has no headings; the time says how long ago, then the date
  assert.doesNotMatch(listHTML(rows, {}, now), /ln-day/);
  for (let i = 4; i <= DAYS_OVER + 1; i++) rows.push(row({ id: i, created_at: NOW - 9 * 86400 - i }));
  const groups = groupByDay(rows, now);
  assert.equal(groups[0].label, 'Today');
  assert.equal(groups[1].label, 'Yesterday');
  const html = listHTML(rows, {}, now);
  const heads = [...html.matchAll(/<h3 class="ln-day"[^>]*>([^<]*)<\/h3>/g)].map(m => m[1]);
  assert.equal(heads.length, 3);
  assert.match(html, /<time[^>]*>\d{1,2}:\d{2}\s?(AM|PM)?<\/time>/i);
  for (const h of heads) assert.doesNotMatch(h, /\(\d+\)|\b\d+ (items?|tasks?|suggestions?)\b/i);
  const empty = listHTML([], {}, now);
  assert.match(empty, /class="ln-none"/);
  assert.equal(strip(empty), 'None');
});

test('his answer goes through the same route as a card\'s button in the console', () => {
  const src = read('static/todo.js');
  assert.match(src, /post\('\/requests\/decide', \{ id: Number\(id\), decision \}\)/);
  assert.match(src, /act\(item\.dataset\.sg, actBtn\.dataset\.sgAct\)/);
  assert.match(src, /api\(`\/suggestions\?limit=\$\{LIMIT\}`\)/);
});

test('the page is called Suggested everywhere he looks, and the old address still opens it', () => {
  const html = read('index.html'); const con = read('static/console.js');
  assert.match(html, /<a href="\/console\/suggested" data-route="todo">[^\n]*<span class="nav-text">Suggested<\/span><\/a>/);
  assert.match(html, /<h1 id="todo-title">Suggested<\/h1>/);
  assert.match(con, /todo: '\/console\/suggested',/);
  assert.match(con, /todo: 'Suggested' \};/);
  assert.match(con, /\n  todo: VIEW_PATHS\.todo,\n\}/);
  for (const [name, text] of [['index.html', html], ['static/todo.js', read('static/todo.js')]]) {
    assert.doesNotMatch(text.replace(/\/\/.*$/gm, ''), />\s*To do\s*</, name);
  }
  assert.doesNotMatch(con, /'To do'/);
});

test('the page follows the event stream: an answer anywhere is read again at once', () => {
  const con = read('static/console.js');
  assert.match(con, /for \(const kind of \['request\.state_changed', 'requests\.changed', 'request\.created', 'todo\.changed'\]\) source\.addEventListener\(kind, \(\) => todoView\.onEvent\(\)\);/);
});

test('what only the old to-do page used is gone', () => {
  const html = read('index.html');
  for (const gone of ['todo-tabs', 'todo-log', 'todo-side', 'todo-layout']) assert.doesNotMatch(html, new RegExp(gone), gone);
  const src = read('static/todo.js'); const css = read('static/list.css');
  for (const gone of ['/todos', 'todo-tab', 'workstream', 'todo-whose']) {
    assert.doesNotMatch(src, new RegExp(gone), `todo.js: ${gone}`);
    assert.doesNotMatch(css, new RegExp(gone), `list.css: ${gone}`);
  }
});

test('the rows draw no blue edge and no focus ring of their own', () => {
  const css = read('static/list.css');
  assert.doesNotMatch(css, /:focus/);
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.(ln|op|tab)/.test(sel)) assert.doesNotMatch(body, /--f-ring|--f-pick/, sel.trim());
});

test('the time at the right: how long ago, then the date', () => {
  assert.equal(whenText(NOW - 20, NOW), 'Just now');
  assert.equal(whenText(NOW - 8 * 60, NOW), '8 min ago');
  assert.equal(whenText(NOW - 3 * 3600 - 5, NOW), '3 h ago');
  assert.match(whenText(NOW - 3 * 86400, NOW), /^[A-Z][a-z]{2} \d{1,2}$/);
});

test('tabs by what he must do, plain words, no counts, Needs you first', () => {
  assert.equal(tabOf(row(), NOW), 'needs');
  assert.equal(tabOf(row({ status: 'expired', created_at: NOW - 3600 }), NOW), 'needs');
  assert.equal(tabOf(row({ status: 'accepted' }), NOW), 'started');
  assert.equal(tabOf(row({ status: 'dismissed' }), NOW), 'closed');
  assert.equal(tabOf(row({ status: 'expired', created_at: NOW - 2 * OPEN_FOR_S }), NOW), 'closed');
  const html = tabsHTML('needs');
  assert.deepEqual([...html.matchAll(/>([^<]+)<\/button>/g)].map(m => m[1]), ['Needs you', 'Started', 'Closed']);
  assert.match(html, /data-sg-tab="needs" aria-pressed="true"/);
  assert.doesNotMatch(strip(html), /\d/);
  const data = { rows: [row({ id: 1 }), row({ id: 2, status: 'accepted' }), row({ id: 3, status: 'dismissed' })] };
  assert.deepEqual(shownRows(data, 'needs', NOW).map(r => r.id), [1]);
  assert.deepEqual(shownRows(data, 'started', NOW).map(r => r.id), [2]);
  assert.deepEqual(shownRows(data, 'closed', NOW).map(r => r.id), [3]);
  assert.equal(listHTML(shownRows({ rows: [] }, 'needs', NOW)), EMPTY);
  assert.equal(strip(EMPTY), 'None');
  assert.match(read('static/todo.js'), /tab: 'needs'/);
});

test('needs him reads brighter and heavier, dealt with dimmer', () => {
  assert.match(itemHTML(row(), {}, NOW), /class="ln is-needs"/);
  assert.match(itemHTML(row({ status: 'accepted' }), {}, NOW), /class="ln is-done"/);
  const css = read('static/list.css');
  assert.match(css, /\.ln\.is-needs \.ln-who > b, \.ln\.is-needs \.ln-what > b \{ color: var\(--f-fg\); font-weight: 600; \}/);
  assert.match(css, /\.ln\.is-done \.ln-who > b, \.ln\.is-done \.ln-what > b \{ font-weight: 400; \}/);
});

test('with the card\'s headline from the gateway: who (then where), what (then why now), status, when', () => {
  const r = row({ title: 'Draft a reply about joining', who: 'Sam Doe', source: { key: 'forms', group: 'Clubs', connection: 'sample-site', title: 'Club site', logo: 'club.example' } });
  const html = itemHTML(r, { apiBase: '/api' }, NOW);
  assert.match(html, /<span class="ln-who"><b>Sam Doe<\/b><i>Club site<\/i><\/span><span class="ln-what"><b>Draft a reply about joining<\/b><i>He wrote a few minutes ago\.<\/i><\/span>/);
  // what Blatbot raised itself names Blatbot as who
  const own = itemHTML(row({ refs: [], title: 'Check the deploy lock', who: '', source: null }), { botTitle: 'Blatbot' }, NOW);
  assert.match(own, /<span class="ln-who"><b>Blatbot<\/b><\/span>/);
});
