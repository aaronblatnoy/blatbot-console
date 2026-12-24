// Rows say little (the owner, 2026-12-23: "the things are generally too wordy"): a row is its name or one short line of
// its words, never both; the whole of a cut one is its title and what the row opens to. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { short, rowHTML } from '../static/rows.js';
import { wholeName, mayBeCut, askName, askWhole } from '../static/clean.js';

test('a short line is whole; a cut one ends on a whole word and is seen to be cut', () => {
  assert.equal(short('Water the tomatoes'), 'Water the tomatoes');
  assert.equal(short('  * Water\n the   tomatoes '), 'Water the tomatoes');
  const whole = 'Water the tomatoes in the big greenhouse and then the ones by the fence before it rains';
  const long = short(whole);
  assert.ok(long.length <= 61 && long.endsWith('…') && whole.startsWith(`${long.slice(0, -1)} `), long);
  assert.doesNotMatch(long, /\b(?:and|the|by|of|in|to)…$/);
  assert.equal(short('Move the club calendar to the new address (it was the old one until the spring term)'), 'Move the club calendar to the new address…');
});

// The owner, 2026-12-23: "i don't see what half this ... actually says". Nothing is cut without a sign.
test('a name that arrived cut is its fuller text; with none it is seen to be cut; a whole one stays as it is', () => {
  assert.equal(wholeName('Robin asked a few minutes ago that you', 'Robin asked a few minutes ago that you water the tomatoes. I would do it at noon.'), 'Robin asked a few minutes ago that you water the tomatoes');
  assert.equal(wholeName('Greenhouse plan: beds, paths and water (May 5', 'Another text'), 'Greenhouse plan: beds, paths and water (May 5…');
  assert.equal(wholeName('Update the greenhouse website to be able', ''), 'Update the greenhouse website to be able…');
  assert.equal(wholeName('Pick helpers for the big greenhouse request list', 'The list has waited'), 'Pick helpers for the big greenhouse request list');
  assert.equal(wholeName('A film of the greenhouse in the rain', 'A film of the greenhouse in the rain, taken from the fence'), 'A film of the greenhouse in the rain');
  assert.equal(wholeName('Water the tomatoes', 'Water the tomatoes and the beans'), 'Water the tomatoes');
  assert.ok(mayBeCut('Compare May 5 greenhouse notes with the live') && !mayBeCut('Water the tomatoes'));
});

test('a row shows its name or one line, never both, and keeps the whole of a cut name', () => {
  const both = rowHTML({ who: 'Robin', title: 'Water the tomatoes', preview: 'before it rains' });
  assert.match(both, /<b>Water the tomatoes<\/b>/);
  assert.doesNotMatch(both, /before it rains/);
  const words = 'please could you water the tomatoes in the big greenhouse before it rains this afternoon';
  assert.match(rowHTML({ who: 'Robin', preview: words }), new RegExp(`<i title="${words}">`));
});

test('a row with no one to name gives the room to its name', () => {
  const plain = rowHTML({ title: 'Water the tomatoes' });
  assert.match(plain, /^<div class="ln is-plain"/);
  assert.doesNotMatch(plain, /ln-who/);
});

test('how long ago is a number and a letter', () => {
  const when = w => rowHTML({ title: 'Water the tomatoes', when: w }).match(/<time[^>]*>([^<]*)</)[1];
  assert.deepEqual(['15 min ago', '3 h ago', '2 d ago', 'Just now', 'Dec 5'].map(when), ['15m', '3h', '2d', 'Now', 'Dec 5']);
});

test('any row whose name arrived cut inside a bracket is seen to be cut', () => {
  assert.match(rowHTML({ title: 'Find the greenhouse watering plan (beds, paths' }), />Find the greenhouse watering plan \(beds, paths…<\/b>/);
});

test('an answer to someone is who asked and what', () => {
  assert.equal(askName('Answer Robin — Hi Gardenbot, when does the greenhouse open', 'Gardenbot'), 'Robin: when does the greenhouse open');
  assert.equal(askName('Answer Robin — when does it open', 'Gardenbot'), 'Robin: when does it open');
  assert.equal(askName('Answer Robin — Hi Gardenbot', 'Gardenbot'), 'Robin: Hi Gardenbot');
  assert.equal(askName('Send the seed list', 'Gardenbot'), 'Send the seed list');
});

test('an ask the gateway named by its first words is named by the whole message, and one message is not said twice', () => {
  const card = { headline: 'Answer Robin — Hi Gardenbot, when does the', trigger_line: '↩ Robin: hi Gardenbot, when does the greenhouse open · 9:41 PM' };
  assert.deepEqual(askWhole(card), { name: 'Answer Robin — hi Gardenbot, when does the greenhouse open', told: true });
  const two = { ...card, trigger_opened: '↩ Robin: is it raining\n\nhi Gardenbot, when does the greenhouse open\n\nand the shed · 9:41 PM' };
  assert.deepEqual(askWhole(two), { name: 'Answer Robin — hi Gardenbot, when does the greenhouse open', told: false });
  assert.deepEqual(askWhole({ ...card, trigger_line: '↩ Robin: something else · 9:41 PM' }).told, false);
  assert.deepEqual(askWhole({ headline: 'Send the seed list', trigger_line: '↩ Robin: please send it · 9:41 PM' }), { name: 'Send the seed list', told: false });
});
