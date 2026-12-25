// A step's status is its own state, not what its last run came to: a run cut off by a restart is history, and the
// step the gateway put back in line shows as waiting to run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepState, runRow, cutOff } from '../static/goals.js';

const cut = { state: 'failed', line: 'interrupted by a restart', at: 1 };
const todo = { state: 'todo', ready: true, kind: 'action' };

test('interrupted then put back in line: the step is waiting to run, not failed', () => {
  assert.equal(stepState({ act: todo, run: cut, planned: true, next: true }), 'ready');
  assert.equal(stepState({ act: { ...todo, ready: false }, run: cut, planned: true }), 'later');
  assert.equal(stepState({ act: todo, run: cut, planned: false, next: true }), 'ready');
});

test('a step whose own state is failed still shows Failed, whatever its last run says', () => {
  assert.equal(stepState({ act: { state: 'failed' }, run: { state: 'failed', line: 'the page did not load' }, planned: true }), 'failed');
  assert.equal(stepState({ act: { state: 'failed' }, run: cut, planned: true }), 'failed');
  assert.equal(stepState({ act: { state: 'declined' }, planned: true }), 'failed');
});

test('with a plan an old failed run does not mark a step that is in line; a plain checklist has only the run', () => {
  const run = { state: 'failed', line: 'the page did not load' };
  assert.equal(stepState({ act: todo, run, planned: true, next: true }), 'ready');
  assert.equal(stepState({ act: todo, run, planned: false, next: true }), 'failed');
});

test('the cut-off run stays as history and does not read as the step failing', () => {
  assert.ok(cutOff(cut));
  assert.ok(!cutOff({ state: 'failed', line: 'the page did not load' }));
  const row = runRow({ ...cut, step: 'Read the status' });
  assert.deepEqual([row.word, row.tone, row.preview], ['Cut off', 'off', 'Cut off by a restart']);
  assert.equal(runRow({ state: 'failed', line: 'the page did not load' }).word, 'Failed');
});

test('the goal header does not say Failed for a cut-off run', () => {
  const js = readFileSync(new URL('../static/goals.js', import.meta.url), 'utf8');
  assert.match(js, /const failed = last && !cutOff\(last\) && RUN_MARK\[last\.state\];/);
});
