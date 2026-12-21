// The event inbox reads as an inbox (owner, 2026-12-21: "like casual rows", "keep it nice and sleek"):
// one flat list of thin rows, newest first, under plain day headings; a status word only when an event is not
// simply finished; a row opens in place. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  inboxEvents, eventStatus, statusHTML, whoOf, markOf, dayLabel, firstWords, inboxListHTML, openedHTML, fixPage, presentKinds,
} from '../static/inbox.js';

const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
const NOW = new Date(2030, 4, 15, 15, 0, 0).getTime();
const at = (hoursAgo) => (NOW - hoursAgo * 3600000) / 1000;
const ev = (id, extra = {}) => ({ id, status: 'done', kind: 'message', kind_label: 'Message', surface: 'Telegram', where: '', from: '', own: false,
  quote: '', preview: `made-up words ${id}`, attempts: 1, error: '', created_at: at(id), chars: 10, ...extra });
const DATA = { counts: {}, lanes: [
  { lane: 'person:a', label: 'Robin', events: [ev(1), ev(30, { status: 'failed', kind: 'goal', kind_label: 'Goal', surface: 'goal', error: 'it broke' })] },
  { lane: 'owner', label: 'Sam', events: [ev(2, { status: 'running', kind: 'timer', kind_label: 'Timer', surface: 'timer' }), ev(50, { status: 'pending' })] },
] };
const helpers = { esc, clean: v => String(v || ''), icon: () => '', formatTime: () => 'May 15', surfaceWord: v => v, paths: { goals: '/console/goals', runs: '/console/runs' }, open: new Set(), now: NOW, body: () => '<div class="ib-said">opened</div>' };

test('every event of every lane is one list, newest first; the tabs filter it', () => {
  assert.deepEqual(inboxEvents(DATA).map(x => x.event.id), [1, 2, 30, 50]);
  assert.deepEqual(inboxEvents(DATA, { status: 'open' }).map(x => x.event.id), [2, 50]);
  assert.deepEqual(inboxEvents(DATA, { status: 'failed' }).map(x => x.event.id), [30]);
  assert.deepEqual(inboxEvents(DATA, { kind: 'timer' }).map(x => x.event.id), [2]);
  assert.deepEqual(presentKinds(DATA).map(([v]) => v), ['all', 'message', 'timer']);
});

test('a status word only when the event is not simply finished, as the one status style', () => {
  assert.equal(eventStatus(ev(1)), null);
  assert.deepEqual(eventStatus(ev(1, { status: 'failed' })), { word: 'Failed', tone: 'bad' });
  assert.deepEqual(eventStatus(ev(1, { held: true })), { word: 'Held', tone: 'wait' });
  assert.equal(eventStatus(ev(1, { status: 'running' })).tone, 'run');
  const html = statusHTML(eventStatus(ev(1, { status: 'failed' })), esc);
  assert.equal(html, '<span class="st" data-tone="bad">Failed</span>');
  assert.doesNotMatch(html, /svg|pill|stamp|[A-Z]{2}/);
});

test('who: the sender of a message, else the chat, else what the event is', () => {
  assert.equal(whoOf(ev(1, { from: 'Kim' }), { lane: 'tg:-1', label: 'Garden club' }), 'Kim');
  assert.equal(whoOf(ev(1), { lane: 'tg:-1', label: 'Garden club' }), 'Garden club');
  assert.equal(whoOf(ev(1, { kind: 'proof', kind_label: 'Proof' }), { lane: 'owner', label: 'Sam' }), 'Proof');
  assert.equal(whoOf(ev(1, { kind: 'session', kind_label: 'Session' }), { lane: 'session:x', label: 'Someone' }), 'Session');
});

test('the mark is the channel\'s real logo or an engraved stamp of what it is, never a letter', () => {
  assert.match(markOf(ev(1)).logo, /logos\/telegram\.svg/);
  assert.match(markOf(ev(1, { surface: 'iMessage' })).logo, /logos\/imessage\.svg/);
  assert.match(markOf(ev(1, { surface: 'Claude Code session' })).logo, /logos\/claude\.svg/);
  const timer = markOf(ev(1, { kind: 'timer', surface: 'timer' }));
  assert.ok(timer.stamp && !timer.logo);
});

test('plain day headings with no counts', () => {
  assert.equal(dayLabel(at(1), NOW), 'Today');
  assert.equal(dayLabel(at(24), NOW), 'Yesterday');
  assert.doesNotMatch(dayLabel(at(24 * 5), NOW), /^(Today|Yesterday)$/);
  const html = inboxListHTML(inboxEvents(DATA), helpers);
  const days = [...html.matchAll(/<h3 class="ib-day">([^<]*)<\/h3>/g)].map(m => m[1]);
  assert.deepEqual(days.slice(0, 2), ['Today', 'Yesterday']);
  for (const d of days) assert.doesNotMatch(d, /\(\d+\)|\d+ (events|items)/);
});

test('a row at rest is one line of five cells and opens in place', () => {
  const html = inboxListHTML(inboxEvents(DATA), helpers);
  assert.equal((html.match(/class="ib-row/g) || []).length, 4);
  assert.doesNotMatch(html, /lane-card|stat-card/);
  const row = html.split('<div class="ib-row').find(r => r.includes('data-ev="1"'));
  assert.match(row, /<button type="button" class="ib-line"[^>]*>(<span class="ib-mark[\s\S]*?<\/span>)<span class="row-who">[^<]*<\/span><span class="row-title">[^<]*<\/span><span class="ib-state"><\/span><time/);
  assert.match(row, /class="ib-open"[^>]* inert><div class="ib-open-inner"><\/div>/);
  const open = inboxListHTML(inboxEvents(DATA), { ...helpers, open: new Set([1]) });
  assert.match(open, /class="ib-row is-open" data-ev="1"[\s\S]*?<div class="ib-said">opened<\/div>/);
});

test('the opened row: the whole message, its facts, and a failure leads to the page that holds it', () => {
  const failed = ev(30, { status: 'failed', kind: 'goal', kind_label: 'Goal', surface: 'goal', error: 'it broke' });
  const html = openedHTML(failed, { lane: 'owner', label: 'Sam' }, { ...helpers, whole: 'All of it.\nSecond line.' });
  assert.match(html, /<div class="ib-said">All of it.\nSecond line.<\/div>/);
  assert.match(html, /class="ib-error">it broke/);
  assert.match(html, /href="\/console\/goals" data-route="goals">Goals<\/a>/);
  assert.deepEqual(fixPage(ev(1, { status: 'failed' })), { route: 'runs', label: 'Runs' });
  assert.equal(fixPage(ev(1)), null);
});

test('the first words drop the bot\'s own mention and bracketed asides', () => {
  assert.equal(firstWords('@sample_bot  plan the\nparty'), 'plan the party');
  assert.equal(firstWords('Comment: Tab one (2 pictures: a; b). more words'), 'Comment: Tab one. more words');
  assert.equal(firstWords('look https://www.example.com/a/very/long/path?x=1 now'), 'look example.com now');
});

const css = readFileSync(new URL('../static/inbox.css', import.meta.url), 'utf8');
test('the rows stay on one line, the fold animates, and nothing is blue', () => {
  assert.match(css, /\.ib-line > \* \{[^}]*white-space: nowrap/);
  assert.match(css, /\.ib-open \{[^}]*grid-template-rows: 0fr;[^}]*transition: grid-template-rows/);
  assert.match(css, /\.ib-row\.is-open > \.ib-open \{ grid-template-rows: 1fr; \}/);
  assert.doesNotMatch(css, /--f-ring|--f-pick|--running|--accent|#3d96ea|61,\s*150,\s*234|122,\s*168,\s*255/i);
  assert.doesNotMatch(css, /overflow-x:\s*(auto|scroll)/);
});

const src = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
test('the page draws the list, not a card per person, and its tabs carry no counts', () => {
  const body = src.slice(src.indexOf('function renderInbox()'), src.indexOf('function renderOutbox()'));
  assert.doesNotMatch(body, /lane-card|statCard|seg-count|Lanes by person/);
  assert.match(body, /inboxTabsHTML\('Source', presentKinds\(data\), state\.inboxKind\)/);
  assert.doesNotMatch(src, /inbox: \['inbox', 'Totals'/);
});

test('a fitted name never ends on a joining word, however many there are', () => {
  const duet = readFileSync(new URL('../static/duet.js', import.meta.url), 'utf8');
  assert.match(duet, /for \(let prev = ''; prev !== cut;\)/);
});
