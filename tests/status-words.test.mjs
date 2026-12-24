// The one way a status is shown (the owner, 2026-12-21): a plain word coloured by tone, from a table per kind
// of record. A follow-up timer that is merely set read "Waiting on you" because one shared map said
// pending = "Waiting on you" for every kind of record. These tests hold the per-kind tables to the truth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../static/console.js', import.meta.url), 'utf8');
const frame = readFileSync(new URL('../static/frame.css', import.meta.url), 'utf8');
const table = js.match(/const STATUS = (\{[\s\S]*?\n\});/);
const STATUS = Function(`return ${table[1].replace(/^\s*\/\/.*$/gm, '')}`)();
const word = (kind, state) => STATUS[kind][state][0];
const tone = (kind, state) => STATUS[kind][state][1];

test('a follow-up timer that is set and not due reads Scheduled, never Needs you', () => {
  assert.equal(word('followup', 'scheduled'), 'Scheduled');
  assert.equal(word('followup', 'pending'), 'Scheduled');   // an older gateway's stored status
  assert.equal(tone('followup', 'scheduled'), 'ok');
});

test('one word per follow-up state', () => {
  const want = { scheduled: 'Scheduled', due: 'Due now', running: 'Running', waiting: 'Needs you', done: 'Done',
    declined: 'Declined', failed: 'Failed', cancelled: 'Cancelled', fired: 'Done' };
  for (const [state, w] of Object.entries(want)) assert.equal(word('followup', state), w, state);
});

test('an approved schedule reads Scheduled; only a proposed one needs him', () => {
  assert.equal(word('schedule', 'active'), 'Scheduled');
  assert.equal(tone('schedule', 'active'), 'ok');
  assert.equal(word('schedule', 'proposed'), 'Needs you');
  assert.equal(tone('schedule', 'proposed'), 'wait');
  for (const s of ['paused', 'ended', 'stopped']) assert.equal(tone('schedule', s), 'off', s);
});

test('a request stored as pending is the one that waits on him', () => {
  assert.equal(word('request', 'pending'), 'Needs you');
  assert.equal(tone('request', 'pending'), 'wait');
  assert.equal(word('request', 'rejected'), 'Declined');
  assert.equal(tone('request', 'failed'), 'bad');
});

test('outgoing messages and inbox events never read Needs you', () => {
  for (const kind of ['message', 'event', 'suggestion']) {
    for (const [state, [w]] of Object.entries(STATUS[kind])) assert.notEqual(w, 'Needs you', `${kind} ${state}`);
  }
  assert.equal(word('event', 'pending'), 'Queued');
  assert.equal(tone('message', 'held'), 'wait');
});

test('Needs you appears only where the record waits on his answer', () => {
  const where = [];
  for (const [kind, states] of Object.entries(STATUS)) for (const [state, [w]] of Object.entries(states)) if (w === 'Needs you') where.push(`${kind}.${state}`);
  assert.deepEqual(where.sort(), ['followup.waiting', 'request.pending', 'schedule.proposed']);
});

test('a status is one or two plain words', () => {
  for (const states of Object.values(STATUS)) for (const [w] of Object.values(states)) assert.ok(w.split(' ').length <= 2, w);
});

test('every tone is one of the five', () => {
  for (const states of Object.values(STATUS)) for (const [, t] of Object.values(states)) assert.ok(['wait', 'bad', 'run', 'ok', 'off'].includes(t), t);
});

test('no shared state-word map and no pill status remain', () => {
  assert.doesNotMatch(js, /STATE_WORDS|statePill\(/);
  assert.match(js, /function statusHTML\(kind, value\)/);
});

test('the status style is the plain word block in frame.css', () => {
  const rule = (frame.match(/^\.st \{([^}]*)\}/m) || [])[1] || '';
  assert.match(rule, /color: var\(--f-muted\)/);
  assert.match(rule, /white-space: nowrap/);
  assert.doesNotMatch(rule, /background: (?!none)|border: (?!0)|border-radius|padding: (?!0)|uppercase/, 'a word, never a pill or a stamp');
  for (const t of ['wait', 'bad', 'run', 'off']) assert.match(frame, new RegExp(`\\.st\\[data-tone="${t}"\\]`));
});
