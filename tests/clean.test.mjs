import test from 'node:test';
import assert from 'node:assert/strict';
import { stripIds, showText, showTitle, foldAt, wholeSentences, dropClippedTail, isInternalInstruction, splitInlineBullets } from '../static/clean.js';

const CARD = 'Draft a reply from my Messages to Judea and Samaria Podcast (chat Judea and Samaria Podcast, chat id 5e1c942bcec54d9bbb16bd10ffcfd9b3). They want: who records. Read the chat first, then hold the text for my yes.';

test('a button instruction shows as a short name, never its text', () => {
  assert.equal(showText(CARD), 'Reply to Judea and Samaria Podcast');
  assert.equal(showTitle(CARD), 'Reply to Judea and Samaria Podcast');
  assert.equal(showTitle('Draft a reply from my Mes...'), 'Reply');
  assert.ok(isInternalInstruction(CARD));
});

test('an instruction with nothing nameable disappears', () => {
  assert.equal(showText('Read the chat first, then hold the text for my yes.'), '');
});

test('id shaped text is stripped from ordinary messages', () => {
  const cases = [
    ['see chat id 5e1c942bcec54d9bbb16bd10ffcfd9b3 now', '5e1c942b'],
    ['conversation_id=90321a75-f1ef-4740-b180-48d0e4aa9e2b done', '90321a75'],
    ['the group -1001234567890 said hi', '1234567890'],
    ['hash 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08 here', '9f86d0'],
    ['uuid 90321a75-f1ef-4740-b180-48d0e4aa9e2b ok', '90321a75'],
    ['(chat Book Club, chat id 12345678901)', '12345678901'],
  ];
  for (const [raw, gone] of cases) {
    const out = stripIds(raw);
    assert.ok(!out.includes(gone), `${raw} -> ${out}`);
    assert.ok(!/chat id|conversation_id/i.test(out), out);
  }
});

test('plain words, phone numbers and short numbers survive', () => {
  assert.equal(stripIds('Call +15551234567 at 3 pm about 2026 plans'), 'Call +15551234567 at 3 pm about 2026 plans');
  assert.equal(stripIds('Tyler as the lead.'), 'Tyler as the lead.');
});

const para = n => Array.from({ length: n }, (_, i) => `Sentence ${i + 1} is here.`).join(' ');

test('short text is not folded', () => {
  assert.deepEqual(foldAt('Short one.', 900), { head: 'Short one.', rest: '' });
});

test('long text folds at a sentence end, never mid-word, no ellipsis', () => {
  const t = para(200);
  const { head, rest } = foldAt(t, 300);
  assert.ok(head.length <= 300 && head.length > 100);
  assert.match(head, /[.!?]$/);
  assert.ok(!head.endsWith('...'));
  assert.equal(`${head} ${rest}`, t);
});

test('long text prefers a paragraph break', () => {
  const t = `${para(10)}\n\n${para(10)}\n\n${para(100)}`;
  const { head } = foldAt(t, 400);
  assert.ok(head.includes('\n\n') || /[.!?]$/.test(head));
  assert.match(head, /[.!?]$/);
});

test('one huge sentence is taken whole rather than split in a word', () => {
  const t = `${'word '.repeat(400)}end. Next.`;
  const { head, rest } = foldAt(t, 300);
  assert.match(head, /end\.$/);
  assert.equal(rest, 'Next.');
});

test('a clipped preview keeps whole sentences only', () => {
  assert.equal(wholeSentences('First done. Second is here. Third was cut mid wo', true), 'First done. Second is here.');
  assert.equal(wholeSentences('no boundary here at all and then cut mid wo', true), 'no boundary here at all and then cut mid');
  assert.equal(wholeSentences('Whole text.', false), 'Whole text.');
});

test('text the sender clipped ends at its last whole sentence', () => {
  assert.equal(dropClippedTail("Done with A. I checked the call list and this week's is…"), 'Done with A.');
  assert.equal(dropClippedTail('Fine as it is.'), 'Fine as it is.');
  assert.equal(dropClippedTail('one long clause with no stop and then…'), 'one long clause with no stop and then');
});

test('private-use marker characters never reach the screen', () => {
  assert.equal(showText('\ue003\u2699\ufe0f Host \u00b7 admin show access\ue004 I would show it. \ue009\ue005\u21a9 Install \ue006'), '\u2699\ufe0f Host \u00b7 admin show access\nI would show it.\n\u21a9 Install');
});

test('a flattened bullet run becomes a lead and its items', () => {
  const r = splitInlineBullets('Chrome is installed. \u2022 Version: 1 \u2022 Launcher: x \u2022 Done by y');
  assert.equal(r.lead, 'Chrome is installed.');
  assert.deepEqual(r.items, ['Version: 1', 'Launcher: x', 'Done by y']);
  assert.equal(splitInlineBullets('One \u2022 only'), null);
});

test('a card whose line breaks were flattened is split on its markers', () => {
  const flat = '⚙ Host · admin show access I would show the access settings. ↩ Install chrome on black sky · 9:47 PM';
  assert.equal(showText(flat), '⚙ Host · admin show access\nI would show the access settings.\n↩ Install chrome on black sky · 9:47 PM');
});

test('a card with real line breaks keeps them', () => {
  const card = '⚙ Host\nBody line.\n↩ Reply · 9:47 PM';
  assert.equal(showText(card), '⚙ Host\nBody line.\n↩ Reply · 9:47 PM');
});

test('without markers a leading reply symbol still starts its own line', () => {
  assert.equal(showText('Body here. ↩ Reply one'), 'Body here.\n↩ Reply one');
});
