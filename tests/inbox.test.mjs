// The event inbox reads as an inbox, laid out as the decision inbox he likes (owner, 2026-12-21): word tabs by what
// he must do, named source chips, thin rows on fixed columns under plain day headings, a status word only when an
// event is not simply finished, weight by what needs him, a row that opens in place with one named action.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  inboxEvents, eventState, standing, whoOf, sourceOf, presentSources, dayLabel, whenText, firstWords, inboxListHTML, openedHTML,
  fixPage, barHTML, INBOX_TABS, rowState, subjectOf, actionOf, madeMark, madeHTML,
} from '../static/inbox.js';

const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
const NOW = new Date(2030, 4, 15, 15, 0, 0).getTime();
const at = hoursAgo => (NOW - hoursAgo * 3600000) / 1000;
const ev = (id, extra = {}) => ({ id, status: 'done', kind: 'message', kind_label: 'Message', surface: 'Telegram', where: '', from: '', own: false,
  quote: '', preview: `made-up words ${id}`, attempts: 1, error: '', created_at: at(id), chars: 10, ...extra });
const DATA = { counts: {}, lanes: [
  { lane: 'person:a', label: 'Robin', events: [ev(1), ev(30, { status: 'failed', kind: 'goal', kind_label: 'Goal', surface: 'goal', error: 'it broke' })] },
  { lane: 'owner', label: 'Sam', events: [ev(2, { status: 'running', kind: 'timer', kind_label: 'Timer', surface: 'timer' }), ev(50, { held: true })] },
] };
const h = { esc, clean: v => String(v || ''), icon: () => '', formatTime: () => 'May 15', surfaceWord: v => v, paths: { goals: '/console/goals', runs: '/console/runs' },
  open: new Set(), now: NOW, botAvatar: '/api/avatar', botTitle: 'Blatbot', status: st => `<span class="st" data-tone="x">${st}</span>`, body: () => '<p>opened</p>' };

test('one list, newest first; the tabs are what he must do and the chips where it came from', () => {
  assert.deepEqual(inboxEvents(DATA).map(x => x.event.id), [1, 2, 30, 50]);
  assert.deepEqual(inboxEvents(DATA, { tab: 'needs' }).map(x => x.event.id), [50]);
  assert.deepEqual(inboxEvents(DATA, { tab: 'live' }).map(x => x.event.id), [2]);
  assert.deepEqual(inboxEvents(DATA, { tab: 'failed' }).map(x => x.event.id), [30]);
  assert.deepEqual(inboxEvents(DATA, { tab: 'closed' }).map(x => x.event.id), [1]);
  assert.deepEqual(inboxEvents(DATA, { source: 'bot' }).map(x => x.event.id), [2, 30]);
  assert.deepEqual(INBOX_TABS.map(([, w]) => w), ['All', 'Needs you', 'In progress', 'Failed', 'Closed']);
  assert.deepEqual(presentSources(DATA).map(s => s.key), ['telegram', 'bot']);
});

test('the bar: plain word tabs and named chips, no counts; a menu stands in for the chips when narrow', () => {
  const bar = barHTML(DATA, { tab: 'all', source: 'all', botTitle: 'Blatbot', botAvatar: '/a' }, esc);
  assert.doesNotMatch(bar.replace(/<[^>]+>/g, ' '), /\d/);
  assert.match(bar, /data-ib-source="telegram"[^>]*><img[^>]*telegram\.svg[^>]*><span>Telegram<\/span>/);
  assert.match(bar, /data-ib-source="bot"[^>]*><img class="is-bot"[^>]*><span>Blatbot<\/span>/);
  assert.match(bar, /<select class="ib-source-menu" data-ib-source-menu aria-label="From">/);
  const css = readFileSync(new URL('../static/inbox.css', import.meta.url), 'utf8');
  assert.match(css, /@container \(max-width: 900px\) \{\s*\.ib-chips > \.ib-chip \{ display: none; \}/);
});

test('a status word only when not simply finished; a dot and full weight only when it needs him', () => {
  assert.equal(eventState(ev(1)), null);
  assert.equal(eventState(ev(1, { status: 'failed' })), 'failed');
  assert.equal(eventState(ev(1, { held: true })), 'held');
  assert.equal(standing(ev(1, { held: true })), 'needs');
  const html = inboxListHTML(inboxEvents(DATA), h);
  const row = id => html.split('<div class="ib-row').find(r => r.includes(`data-ev="${id}"`));
  assert.match(row(50), /^ is-needs/); assert.match(row(50), /ib-dot is-on/);
  assert.match(row(1), /^ is-closed/); assert.doesNotMatch(row(1), /is-on|class="st"/);
  assert.match(row(30), /<span class="ib-state"><span class="st" data-tone="x">failed<\/span><\/span>/);
});

test('who: the sender with the chat after it only when elsewhere; Blatbot for what it raised; the agent for a session', () => {
  assert.deepEqual(whoOf(ev(1, { from: 'Kim', where: 'Garden club' }), { lane: 'tg:-1', label: 'Garden club' }), { who: 'Kim', where: 'Garden club' });
  assert.deepEqual(whoOf(ev(1, { where: 'Sam Lee' }), { lane: 'owner', label: 'Sam' }), { who: 'Sam', where: '' });
  assert.deepEqual(whoOf(ev(1, { kind: 'proof', kind_label: 'Proof', surface: 'timer' }), { lane: 'owner', label: 'Sam' }), { who: 'Blatbot', where: 'Proof' });
  assert.deepEqual(whoOf(ev(1, { kind: 'session', surface: 'Claude Code session' }), { lane: 'session:x', label: 'Someone' }), { who: 'Claude Code', where: '' });
});

test('the mark is the real logo of where it came from, or Blatbot\'s own picture', () => {
  assert.match(sourceOf(ev(1)).logo, /logos\/telegram\.svg/);
  assert.match(sourceOf(ev(1, { surface: 'iMessage' })).logo, /logos\/imessage\.svg/);
  assert.match(sourceOf(ev(1, { surface: 'Claude Code session' })).logo, /logos\/claude\.svg/);
  assert.equal(sourceOf(ev(1, { surface: 'timer' })).bot, true);
  const html = inboxListHTML(inboxEvents(DATA), h);
  assert.match(html, /<span class="ib-mark is-bot"><img src="\/api\/avatar"/);
  assert.doesNotMatch(html, /<svg/);
});

test('plain day headings, the time at the right', () => {
  assert.equal(dayLabel(at(1), NOW), 'Today');
  assert.equal(dayLabel(at(24), NOW), 'Yesterday');
  assert.equal(whenText(at(0.1), NOW), '6 min ago');
  const html = inboxListHTML(inboxEvents(DATA), h);
  assert.deepEqual([...html.matchAll(/<h3 class="ib-day">([^<]*)<\/h3>/g)].map(m => m[1]).slice(0, 2), ['Today', 'Yesterday']);
});

test('a row is one line of six fixed cells and opens in place', () => {
  const html = inboxListHTML(inboxEvents(DATA), h);
  assert.equal((html.match(/class="ib-row/g) || []).length, 4);
  const row = html.split('<div class="ib-row').find(r => r.includes('data-ev="1"'));
  assert.match(row, /<button type="button" class="ib-line"[^>]*><span class="ib-dot"><\/span><span class="ib-mark[^"]*">[\s\S]*?<\/span><span class="ib-who"><b class="row-who">Robin<\/b><\/span><span class="row-title">[^<]*<\/span><span class="ib-state"><\/span><time/);
  assert.match(row, /class="ib-open"[^>]* inert><div class="ib-open-inner"><\/div>/);
  assert.match(inboxListHTML(inboxEvents(DATA), { ...h, open: new Set([1]) }), /class="ib-row is-closed is-open" data-ev="1"[\s\S]*?<p>opened<\/p>/);
  const css = readFileSync(new URL('../static/inbox.css', import.meta.url), 'utf8');
  assert.match(css, /\.ib-line > \* \{[^}]*white-space: nowrap/);
  assert.match(css, /\.ib-open \{[^}]*grid-template-rows: 0fr;[^}]*transition: grid-template-rows/);
  assert.doesNotMatch(css, /--f-ring|--f-pick|--running|--accent|#3d96ea|61,\s*150,\s*234|122,\s*168,\s*255/i);
  assert.doesNotMatch(css, /^\.st\b/m, 'the status style is the frame\'s, not a copy');
});

test('opened: its name, fact chips, the message with name and time, Blatbot\'s line on a failure, one named action', () => {
  const failed = ev(30, { status: 'failed', kind: 'goal', kind_label: 'Goal', surface: 'goal', error: 'it broke' });
  const html = openedHTML(failed, { lane: 'owner', label: 'Sam' }, { ...h, whole: 'All of it.\nSecond line.' });
  assert.match(html, /<h4 class="ib-name">Goal<\/h4>/);
  assert.match(html, /<div class="ib-said">All of it.\nSecond line.<\/div>/);
  assert.match(html, /ib-msg is-bot[\s\S]*class="ib-error">it broke/);
  assert.equal((html.match(/button-primary/g) || []).length, 1);
  assert.match(html, /href="\/console\/goals" data-route="goals">Open in Goals<\/a>/);
  const msg = openedHTML(ev(1, { from: 'Kim', where: 'Garden club', attempts: 3 }), { lane: 'tg:-1', label: 'Garden club' }, h);
  assert.match(msg, /<span class="ib-fact">Telegram<\/span><span class="ib-fact">Garden club<\/span><span class="ib-fact">Tried 3 times<\/span>/);
  assert.doesNotMatch(msg, /button-primary/);
  assert.equal(fixPage(ev(1)), null);
});

test('the first words drop the bot\'s mention, a link\'s path and bracketed asides', () => {
  assert.equal(firstWords('@sample_bot  plan the\nparty'), 'plan the party');
  assert.equal(firstWords('Comment: Tab one (2 pictures: a; b). more words'), 'Comment: Tab one. more words');
  assert.equal(firstWords('look https://www.example.com/a/very/long/path?x=1 now'), 'look example.com now');
});

test('a fitted name never ends on a joining word', () => {
  const duet = readFileSync(new URL('../static/duet.js', import.meta.url), 'utf8');
  assert.match(duet, /for \(let prev = ''; prev !== cut;\)/);
});

const src = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
test('the page draws through the console\'s one status function, with no card per person', () => {
  const body = src.slice(src.indexOf('function inboxHelpers()'), src.indexOf('function renderOutbox()'));
  assert.match(body, /status: \(st, kind = 'event'\) => statusHTML\(kind, st\)/);
  assert.doesNotMatch(body, /lane-card|statCard|seg-count|Lanes by person/);
  assert.match(src, /event: \{[^}]*open: \['Open', 'run'\], held: \['Held for you', 'wait'\]/);
});

// The gateway names each event and says what became of it (console/inboxfacts.py, 2026-12-21): the row reads who,
// the short subject in semibold, then the muted preview; the opened row shows the request it became.
const PR = 'https://github.com/example-org/example-repo/pull/7';
const named = ev(5, { subject: 'Fix the leaderboard double count', preview: 'hey can you fix the leaderboard before sunday',
  outcome: { state: 'done', title: 'Fix the leaderboard double count', result: 'Merged the fix.', at: at(4),
    made: [{ kind: 'merged', name: 'Pull request merged', title: 'Fix double count', link: PR }, { kind: 'file', name: 'File made', title: 'Notes', link: '' }], task_id: 41 } });

test('a row with a subject: the subject in semibold, then the preview, each fitted on its own', () => {
  const html = inboxListHTML([{ event: named, lane: { lane: 'person:a', label: 'Robin' } }], h);
  assert.match(html, /<span class="ib-what"><b class="row-title ib-subject">Fix the leaderboard double count<\/b><span class="row-title ib-preview">hey can you fix the leaderboard before sunday<\/span><\/span>/);
  const bare = inboxListHTML([{ event: ev(6), lane: { lane: 'person:a', label: 'Robin' } }], h);
  assert.match(bare, /<\/span><span class="row-title">made-up words 6<\/span><span class="ib-state">/);
  assert.equal(subjectOf({ subject: '  Two\n words ' }), 'Two words');
  const css = readFileSync(new URL('../static/inbox.css', import.meta.url), 'utf8');
  assert.match(css, /\.ib-line \.ib-subject \{[^}]*font-weight: 600/);
  assert.match(css, /\.ib-what > \.row-title \{[^}]*white-space: nowrap/);
});

test('a finished event shows where the request it became stands when that is not simply done', () => {
  assert.equal(rowState(named), null);
  assert.deepEqual(rowState(ev(7, { outcome: { state: 'running' } })), { kind: 'request', state: 'running' });
  assert.equal(standing(ev(7, { outcome: { state: 'running' } })), 'live');
  assert.equal(standing(ev(7, { outcome: { state: 'pending' } })), 'needs');
  assert.equal(standing(ev(7, { outcome: { state: 'waiting_owner' } })), 'needs');
  assert.equal(standing(ev(7, { outcome: { state: 'failed' } })), 'failed');
  assert.equal(standing(ev(7, { outcome: { state: 'rejected' } })), 'closed');
  assert.deepEqual(rowState(ev(7, { status: 'running', outcome: { state: 'pending' } })), { kind: 'event', state: 'running' });
  const seen = [];
  inboxListHTML([{ event: ev(7, { outcome: { state: 'pending' } }), lane: {} }], { ...h, status: (st, kind) => { seen.push([st, kind]); return ''; } });
  assert.deepEqual(seen, [['pending', 'request']]);
});

test('opened: named by its subject, then what became of it as Blatbot\'s message with the status, result and what it made', () => {
  const html = openedHTML(named, { lane: 'person:a', label: 'Robin' }, { ...h, status: (st, kind) => `<span class="st" data-kind="${kind}">${st}</span>` });
  assert.match(html, /<h4 class="ib-name">Fix the leaderboard double count<\/h4>/);
  assert.match(html, /<div class="ib-msg is-bot ib-outcome"><div class="ib-msg-head"><span class="ib-mark is-bot">[\s\S]*?<b>Blatbot<\/b><time>May 15<\/time><span class="ib-msg-st"><span class="st" data-kind="request">done<\/span><\/span><\/div><div class="ib-said">Merged the fix.<\/div>/);
  assert.match(html, /<a class="ib-made-item" href="https:\/\/github\.com\/example-org\/example-repo\/pull\/7" target="_blank" rel="noopener" title="Pull request merged"><img src="[^"]*logos\/github\.svg[^"]*"[^>]*><span>Fix double count<\/span><\/a>/);
  assert.match(html, /<span class="ib-made-item" title="File made"><span>Notes<\/span><\/span>/);
  assert.match(html, /<a class="button button-primary" href="\/console\/runs\/41" data-route="runs">Open in Runs<\/a>/);
  assert.equal((html.match(/button-primary/g) || []).length, 1);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\b41\b/, 'no raw id in any words');
});

test('the one action: what failed, else Approvals for a request waiting on him, else its run', () => {
  assert.deepEqual(actionOf(ev(8, { status: 'failed', kind: 'goal', outcome: { state: 'pending' } })), { route: 'goals', label: 'Open in Goals' });
  assert.deepEqual(actionOf(ev(8, { outcome: { state: 'pending', task_id: 3 } })), { route: 'approvals', label: 'Open in Approvals' });
  assert.deepEqual(actionOf(ev(8, { outcome: { state: 'done', task_id: 3 } })), { route: 'runs', label: 'Open in Runs', sub: '3' });
  assert.equal(actionOf(ev(8)), null);
  assert.equal(actionOf(ev(8, { outcome: { state: 'done' } })), null);
});

test('a made thing carries the logo of the product its link is on, else the console\'s mark for its kind', () => {
  assert.match(madeMark({ kind: 'merged', link: PR }).logo, /github\.svg/);
  assert.match(madeMark({ kind: 'file', link: 'https://docs.google.com/document/d/x' }).logo, /google_drive\.svg/);
  assert.deepEqual(madeMark({ kind: 'draft', link: '' }), { icon: 'mail' });
  assert.deepEqual(madeMark({ kind: 'merged', link: 'https://example.com/x' }), { icon: 'merge' });
  assert.equal(madeHTML([], h), '');
});

test('the list re-reads on the gateway\'s inbox hint and drops its 20-second read once it has heard one', () => {
  assert.match(src, /'\/inbox': \['request\.state_changed', 'inbox\.changed'\]/);
  assert.match(src, /inbox: \{[^}]*'inbox\.changed': 'refreshInbox'/);
  const listen = src.slice(src.indexOf('function inboxListen('), src.indexOf('function renderOutbox()'));
  assert.match(listen, /addEventListener\('inbox\.changed', \(\) => \{ state\.inboxHeard = true; \}\)/);
  assert.match(listen, /if \(state\.inboxHeard\) \{ clearInterval\(inboxTick\); return; \}/);
});
