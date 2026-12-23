// Upcoming is one list of what the bot will do at a time (the owner, 2026-12-21): follow-up timers and
// schedules together, soonest first, formatted rows not paragraphs; what finished or was cancelled below;
// records that are not scheduled work (proof reviews, the gate's own timers) left out; two rows for the same
// job at the same minute both shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../static/list.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = js.slice(js.indexOf('const UPCOMING_FOLLOWUP_KINDS'), js.indexOf('const upSection'));
const load = state => Function('state', 'clean', 'sentenceCase', 'logoFor', 'escapeHTML', 'channelMark', 'HOME_API',
  `${src}; return { upcomingItems, upcomingSplit };`)(state, s => String(s || ''), s => s ? s[0].toUpperCase() + s.slice(1) : '', () => '', s => s, () => '', '');

const T = 1_900_000_000;
const fu = (id, extra) => ({ id, kind: '', status: 'pending', state: 'scheduled', due_at: T + id, at: T + id, note: 'Post it', for: 'Board chat', name: `Job ${id}`, ...extra });
const sch = (id, extra) => ({ id, title: `Schedule ${id}`, state: 'active', state_label: 'Scheduled', next_run: T + id, cadence_text: 'every week', prompt: 'Do it', ...extra });

test('timers and schedules are one list, soonest first', () => {
  const { upcomingItems, upcomingSplit } = load({ followups: { rows: [fu(30), fu(10)] }, schedules: [sch(20)] });
  const { soon } = upcomingSplit(upcomingItems());
  assert.deepEqual(soon.map(i => `${i.type}:${i.id}`), ['followup:10', 'schedule:20', 'followup:30']);
});

test('two jobs due at the same minute both show', () => {
  const { upcomingItems, upcomingSplit } = load({ followups: { rows: [fu(5, { at: T, due_at: T, name: 'Remind the board' })] }, schedules: [sch(6, { next_run: T, title: 'Remind the board' })] });
  assert.equal(upcomingSplit(upcomingItems()).soon.length, 2);
});

test('proof reviews and the gate\'s own timers are not scheduled work', () => {
  const rows = ['proof', 'goal', 'ready', 'wait', 'remind', 'checkback'].map((kind, i) => fu(i + 1, { kind }));
  const { upcomingItems } = load({ followups: { rows }, schedules: [sch(9, { system: true })] });
  assert.deepEqual(upcomingItems(), []);
});

test('on a gateway that sends no kind, a timer with no task (a proof review) is left out', () => {
  const { upcomingItems } = load({ followups: { rows: [{ id: 1, task_id: 0, status: 'pending', due_at: T, note: 'Approved, not reported live yet' }, { id: 2, task_id: 7, status: 'pending', due_at: T, note: 'x' }] } });
  assert.deepEqual(upcomingItems().map(i => i.id), [2]);
});

test('finished, stopped and cancelled go below, newest first', () => {
  const { upcomingItems, upcomingSplit } = load({ followups: { rows: [fu(1, { state: 'cancelled', status: 'cancelled', at: T + 1 }), fu(2, { state: 'done', status: 'fired', at: T + 2 })] },
    schedules: [sch(3, { state: 'ended', state_label: 'Stopped', next_run: null, last_run: { started_at: T + 3 } }), sch(4, { state: 'paused', state_label: 'Paused', next_run: null })] });
  const { soon, past } = upcomingSplit(upcomingItems());
  assert.equal(soon.length, 0);
  assert.deepEqual(past.map(i => i.id), [3, 2, 1, 4]);
});

test('a proposed schedule and a timer whose run waits on his yes are the rows that need him', () => {
  const { upcomingItems } = load({ followups: { rows: [fu(1, { state: 'waiting', status: 'fired' }), fu(2)] }, schedules: [sch(3, { state: 'proposed', state_label: 'Needs your yes', next_run: null })] });
  assert.deepEqual(upcomingItems().filter(i => i.needsHim).map(i => `${i.type}:${i.id}`), ['followup:1', 'schedule:3']);
});

test('an older gateway\'s stored pending timer is live and Scheduled', () => {
  const { upcomingItems } = load({ followups: { rows: [{ id: 1, kind: '', status: 'pending', due_at: T, note: 'x', for: 'A' }] } });
  const [item] = upcomingItems();
  assert.equal(item.live, true);
  assert.equal(item.key, 'pending');
  assert.match(js, /followup: \{[^}]*pending: \['Scheduled', 'ok'\]/);
});

test('the page is the one list, rows draw their status as a word and no pill', () => {
  const page = html.match(/<section id="timers"[\s\S]*?<\/section>/)[0];
  assert.match(page, /<div id="upcoming-list" class="list is-dated"/);
  assert.doesNotMatch(page, /Follow-ups|Schedules|card-flat|schedules-list/);
  const row = js.slice(js.indexOf('function upcomingRowHTML'), js.indexOf('function renderUpcoming'));
  assert.match(row, /statusHTML\(item\.kind, item\.key\)/);
  assert.doesNotMatch(row, /class="pill|class="state /);
});

test('the opened row animates and has one primary action at most', () => {
  assert.match(css, /\.ln-open \{ display: grid; grid-template-rows: 0fr; transition: grid-template-rows/);
  assert.match(css, /\.ln\.is-open > \.ln-open \{ grid-template-rows: 1fr; \}/);
  assert.match(css, /\.more-rows\.is-open > \.ln-open[^{]*\{ grid-template-rows: 1fr; \}/);
  const controls = js.slice(js.indexOf('function upScheduleControls'), js.indexOf('function upcomingRowHTML'));
  assert.match(controls, /action === primary \? 'button-primary' : 'button-quiet'/);
  assert.doesNotMatch(css, /border-radius: 999px/);
});

test('no raw ids in a row: a request number reads as a request', () => {
  const { upcomingItems } = load({ followups: { rows: [fu(1, { note: 'Remind Robin about #1597 (id ab12-cd)' })] } });
  assert.equal(upcomingItems()[0].preview, 'Remind Robin about a request');
});
