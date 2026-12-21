// Goals (the owner, 2026-12-21, the plan he accepted after "i want to be able to manipulate goals when i click on the
// various itmes not just get a meaningless blob of text"): the step Blatbot takes next is marked on each goal; how
// often Blatbot works on a goal is a value on the opened goal that he changes in place; the opened goal shows its runs
// and what they made as rows, not a log of text lines. These hold those rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextStepIds, askStepId, rhythmWords, RHYTHMS, runRow, madeMark } from '../static/goals.js';

const JS = readFileSync(new URL('../static/goals.js', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../static/goals.css', import.meta.url), 'utf8');
const panel = (JS.match(/function panelHTML\([\s\S]*?\n  \}/) || [''])[0];

const act = (id, extra = {}) => ({ id, text: `Step ${id}`, kind: 'read', state: 'todo', done: false, ready: false, after: [], ...extra });
const goalOf = (activities, drive = {}) => ({ id: 1, checklist: activities.map(a => ({ id: a.id, text: a.text, done: a.done })), project: { plan: { activities } }, drive });

// ---- the next step ------------------------------------------------------------------------------------------------
test('a chain: the one ready step is next, the steps after it are not', () => {
  const g = goalOf([act('a', { done: true, state: 'done' }), act('b', { ready: true, after: ['a'] }), act('c', { after: ['b'] })]);
  assert.deepEqual([...nextStepIds(g)], ['b']);
});

test('parallel paths: every ready step Blatbot takes itself is next; a reply someone owes is not', () => {
  const g = goalOf([act('dns', { ready: true }), act('path', { ready: true }), act('answer', { ready: true, kind: 'reply' }),
    act('join', { after: ['answer', 'path'] }), act('audit', { ready: true })]);
  assert.deepEqual([...nextStepIds(g)].sort(), ['audit', 'dns', 'path']);
});

test('a question to him is about the ready reply step, else the only ready step; that step is his, not next', () => {
  const ask = { ask: { kind: 'answer', request_id: 9, question: 'Which one?', choices: ['A', 'B'] } };
  const withReply = goalOf([act('x', { ready: true }), act('y', { ready: true, kind: 'reply' })], ask);
  assert.equal(askStepId(withReply), 'y');
  assert.deepEqual([...nextStepIds(withReply)], ['x']);
  const single = goalOf([act('p', { done: true, state: 'done' }), act('q', { ready: true, after: ['p'] }), act('r', { after: ['q'] })], ask);
  assert.equal(askStepId(single), 'q');
  assert.deepEqual([...nextStepIds(single)], []);
  assert.equal(askStepId(goalOf([act('z', { ready: true })])), '', 'no question, no step on him');
});

test('a step already running, failed or waiting on his yes is not marked next', () => {
  const g = goalOf([act('a', { ready: true, state: 'running' }), act('b', { ready: true, state: 'failed' }), act('c', { ready: true, state: 'yes' }), act('d', { ready: true })]);
  assert.deepEqual([...nextStepIds(g)], ['d']);
});

test('a goal with no plan yet takes its first open item next', () => {
  const g = { id: 2, checklist: [{ text: 'One', done: true }, { text: 'Two', done: false }, { text: 'Three', done: false }], project: {}, drive: {} };
  assert.deepEqual([...nextStepIds(g)], ['s2']);
  assert.deepEqual([...nextStepIds({ checklist: [{ text: 'Done', done: true }] })], []);
});

test('the next step is marked on its row only: a brighter name and the ready dot, nothing added to the header', () => {
  assert.match(JS, /\$\{m\.isNext \? ' is-next' : ''\}/);
  assert.match(CSS, /\.goal-line\.gr-row\.is-next \{[^}]*color: var\(--f-fg/);
  const header = (JS.match(/<header class="title-bar"><span class="tb-icon tone-running">[\s\S]*?<\/header>/) || [''])[0];
  assert.ok(header && !/next|rhythm|history/i.test(header), 'something new is on the card header');
});

// ---- how often ----------------------------------------------------------------------------------------------------
test('how often reads in his words, and the four choices are those words', () => {
  assert.deepEqual(RHYTHMS.map(r => r[1]), ['Every hour', 'Every 6 hours', 'Daily', 'Weekly']);
  assert.equal(rhythmWords(3600), 'Every hour');
  assert.equal(rhythmWords(21600), 'Every 6 hours');
  assert.equal(rhythmWords(86400), 'Daily');
  assert.equal(rhythmWords(604800), 'Weekly');
  assert.equal(rhythmWords(2 * 3600), 'Every 2 hours');
  assert.equal(rhythmWords(1800), 'Every 30 minutes');
  assert.equal(rhythmWords(3 * 86400), 'Every 3 days');
  assert.equal(rhythmWords(2 * 604800), 'Every 2 weeks');
  assert.ok(!/\bh\b|cadence/i.test(RHYTHMS.map(r => r[1]).join(' ')));
});

test('how often is a value on the opened goal that opens its choices in place and saves cadence_hours', () => {
  assert.match(panel, /kv\('How often', rhythmControl\(goal\)\)/);
  assert.ok(!/kv\('Cadence'/.test(panel), 'the bare Cadence value is still there');
  assert.match(JS, /post\('\/goals\/update', \{ id, changes: \{ cadence_hours: hours \} \}\)/);
  assert.match(JS, /data-rhythm-fold=/);
  assert.match(CSS, /\.gr-fold \{[^}]*grid-template-rows: 0fr;[^}]*transition: grid-template-rows/);
  assert.match(CSS, /\.gr-fold\.is-open \{ grid-template-rows: 1fr; \}/);
});

// ---- history ------------------------------------------------------------------------------------------------------
test('a run row: the step as subject (the goal\'s own check when no step), one status word, its line, never an id', () => {
  assert.deepEqual(runRow({ state: 'done', at: 5, step: 'Book the spring hall', line: 'Booked it (#77).' }),
    { subject: 'Book the spring hall', word: 'Done', tone: 'ok', preview: 'Booked it.', at: 5, made: [] });
  assert.equal(runRow({ state: 'failed', step: '' }).subject, 'Check');
  assert.deepEqual([runRow({ state: 'failed' }).word, runRow({ state: 'failed' }).tone], ['Failed', 'bad']);
  assert.deepEqual([runRow({ state: 'yes' }).word, runRow({ state: 'yes' }).tone], ['Waiting on you', 'wait']);
  assert.deepEqual([runRow({ state: 'running', doing: 'Reading' }).word, runRow({ state: 'running', doing: 'Reading' }).preview], ['Running', 'Reading']);
  assert.equal(runRow({ state: 'declined' }).tone, 'bad');
  assert.equal(runRow({ state: 'done', step: 'send_email to the team' }).subject, 'send email to the team');
});

test('what a run made carries the real mark of the product its link is on', () => {
  assert.equal(madeMark('https://github.com/example-org/example/pull/1'), 'github');
  assert.equal(madeMark('https://mail.google.com/mail/u/0/#drafts/x'), 'gmail');
  assert.equal(madeMark('https://docs.google.com/document/d/x'), 'drive');
  assert.equal(madeMark('https://example.org/page'), '');
  assert.equal(madeMark('not a link'), '');
  assert.match(JS, /logoFor\(madeMark\(m\.link\)\)/);
});

test('the opened goal shows History as rows (no Log of text lines), and no History when it has no runs', () => {
  assert.ok(!/<h3>Log<\/h3>|goal-event/.test(JS), 'the log of text lines is still drawn');
  assert.match(panel, /\$\{runs \? `<section class="prep-block gh-block"><h3>History<\/h3>/);
  assert.match(JS, /<span class="st" data-tone="\$\{r\.tone\}">/);
  // the row's columns: what (subject and preview), the status word in its own fixed column, when at the right
  assert.match(CSS, /#goal-side-body \.gh-row \{[^}]*grid-template-columns: minmax\(0, 1fr\) 92px 52px;/);
  assert.match(CSS, /\.gh-what > b \{[^}]*font-weight: 600;/);
  assert.match(CSS, /\.gh-fold \{[^}]*grid-template-rows: 0fr;[^}]*transition: grid-template-rows/);
  assert.ok(!/request_id\}|#\$\{/.test(JS.match(/function historyRows[\s\S]*?\n  \}/)[0]), 'a raw id in the history');
});

test('a preview with no room for a whole word is left out, never shown cut', () => {
  assert.match(JS, /function dropCutPreviews\(body\)[\s\S]*?el\.scrollWidth > el\.clientWidth \+ 1[\s\S]*?el\.style\.display = 'none'/);
  assert.match(JS, /dropCutPreviews\(body\);/);
});
