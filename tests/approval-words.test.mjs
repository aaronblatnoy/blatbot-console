// An ask's words on the console are the card's own (approvalcard.js blocksOf): laid out as what they are, a letter or a
// call or a paragraph, in the card's order, with none left out. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocksOf } from '../static/approvalcard.js';

test('a call is a named set of fields', () => {
  assert.deepEqual(blocksOf(['Use the shell\nCwd: ~/work\nCommand: make report; ls']), [
    { type: 'panel', title: 'Use the shell', fields: [['Cwd', '~/work'], ['Command', 'make report; ls']], body: [] }]);
});

test('a letter is its fields then its words, until the next named set', () => {
  const blocks = blocksOf(['Original email\nFrom: Sam <sam@example.com>\nSubject: Hello', 'Message:\nHi there,', 'Could you look at this?', 'Best,\nSam',
    'I would send\nTo: sam@example.com\nSubject: Re: Hello', 'Message:\nSure.', 'Note: Not confirmed yet.']);
  assert.deepEqual(blocks.map(b => b.type), ['panel', 'panel', 'notes']);
  assert.equal(blocks[0].title, 'Original email');
  assert.deepEqual(blocks[0].body, ['Hi there,', 'Could you look at this?', 'Best,\nSam']);
  assert.deepEqual(blocks[1].fields, [['To', 'sam@example.com'], ['Subject', 'Re: Hello']]);
  assert.deepEqual(blocks[1].body, ['Sure.']);
});

test('a line like "Subject: ..." inside a letter stays one of its words', () => {
  const [letter] = blocksOf(['I would send\nTo: sam@example.com', 'Message:\nHere it is.', 'Subject: What is it worth?', 'Dear Sam,']);
  assert.deepEqual(letter.body, ['Here it is.', 'Subject: What is it worth?', 'Dear Sam,']);
});

test('no word is lost, whatever the shape', () => {
  const parts = ['I would click Send on the page.', 'Use a thing\nWhat: one\nThen: two', 'plain again', 'Message:\nloose words', 'Note: a\nNote: b'];
  const flat = blocksOf(parts).flatMap(b => (b.type === 'panel' ? [b.title, ...b.fields.flat(), ...b.body] : b.type === 'notes' ? b.lines : [b.text])).join(' ');
  for (const word of parts.join(' ').replace('Message:', '').split(/[\s]+/).map(w => w.replace(/:$/, ''))) assert.ok(flat.includes(word), word);
});
