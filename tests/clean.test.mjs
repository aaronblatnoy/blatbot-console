import test from 'node:test';
import assert from 'node:assert/strict';
import { stripIds, showText, showTitle, foldAt, wholeSentences, dropClippedTail, isInternalInstruction, splitInlineBullets } from '../static/clean.js';

const CARD = 'Draft a reply from my Messages to Weekly Planning (chat Weekly Planning, chat id 5e1c942b0aaa4bbb8ccc0ddd1eee2fff). They want: who records. Read the chat first, then hold the text for my yes.';

test('a button instruction shows as a short name, never its text', () => {
  assert.equal(showText(CARD), 'Reply to Weekly Planning');
  assert.equal(showTitle(CARD), 'Reply to Weekly Planning');
  assert.equal(showTitle('Draft a reply from my Mes...'), 'Reply');
  assert.ok(isInternalInstruction(CARD));
});

test('an instruction with nothing nameable disappears', () => {
  assert.equal(showText('Read the chat first, then hold the text for my yes.'), '');
});

test('id shaped text is stripped from ordinary messages', () => {
  const cases = [
    ['see chat id 5e1c942b0aaa4bbb8ccc0ddd1eee2fff now', '5e1c942b'],
    ['conversation_id=90321a75-aaaa-4aaa-8aaa-aaaaaaaa0007 done', '90321a75'],
    ['the group -1001234567890 said hi', '1234567890'],
    ['hash 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08 here', '9f86d0'],
    ['uuid 90321a75-aaaa-4aaa-8aaa-aaaaaaaa0007 ok', '90321a75'],
    ['(chat Book Club, chat id 55501234567)', '55501234567'],
  ];
  for (const [raw, gone] of cases) {
    const out = stripIds(raw);
    assert.ok(!out.includes(gone), `${raw} -> ${out}`);
    assert.ok(!/chat id|conversation_id/i.test(out), out);
  }
});

test('plain words, phone numbers and short numbers survive', () => {
  assert.equal(stripIds('Call +15551234567 at 3 pm about 2026 plans'), 'Call +15551234567 at 3 pm about 2026 plans');
  assert.equal(stripIds('Sam as the lead.'), 'Sam as the lead.');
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
  const flat = '⚙ Host · admin show access I would show the access settings. ↩ Install chrome on the server · 9:47 PM';
  assert.equal(showText(flat), '⚙ Host · admin show access\nI would show the access settings.\n↩ Install chrome on the server · 9:47 PM');
});

test('a card with real line breaks keeps them', () => {
  const card = '⚙ Host\nBody line.\n↩ Reply · 9:47 PM';
  assert.equal(showText(card), '⚙ Host\nBody line.\n↩ Reply · 9:47 PM');
});

test('without markers a leading reply symbol still starts its own line', () => {
  assert.equal(showText('Body here. ↩ Reply one'), 'Body here.\n↩ Reply one');
});

import { foldLead, splitRunOn, sessionName } from '../static/clean.js';

test('a long message folds to its lead, on a whole sentence, never mid-sentence', () => {
  const para = 'First sentence is here and it runs a while. ' + 'Another sentence follows with more words in it. '.repeat(12);
  const { head, rest } = foldLead(para);
  assert.ok(head.length <= 280, head.length);
  assert.ok(/[.!?]$/.test(head), head);
  assert.ok(rest.length > 0);
  assert.equal(`${head} ${rest}`.replace(/\s+/g, ' ').trim(), para.replace(/\s+/g, ' ').trim());
});

test('a short message is not folded; a bulleted one keeps its first lines whole', () => {
  assert.deepEqual(foldLead('Done. The PR is merged.'), { head: 'Done. The PR is merged.', rest: '' });
  const card = 'Where things stand:\n- one\n- two\n- three\n- four\n- five\n- six';
  const { head, rest } = foldLead(card);
  assert.ok(head.startsWith('Where things stand:\n- one'));
  assert.ok(head.split('\n').length <= 4);
  assert.ok(rest.startsWith('- '));
});

test('a run-on list becomes a lead and a list', () => {
  const s = 'I would read your Telegram chats, send from your Telegram account, look up Acme Command, look up a person in the directory, read your Acme email, look back';
  const out = splitRunOn(s);
  assert.ok(out && out.items.length >= 5, JSON.stringify(out));
  assert.equal(out.lead, 'I would');
  const c = splitRunOn('Three things are left: the pricing page, the press note and the support rota.');
  assert.deepEqual(c, { lead: 'Three things are left:', items: ['the pricing page', 'the press note', 'the support rota'] });
  assert.equal(splitRunOn('A plain sentence, with one comma, stays a sentence because it is prose.'), null);
});

test('a session name drops bot mentions and quoted reply headers', () => {
  assert.equal(sessionName('@sample_bot create brain.example.com viewer'), 'create brain.example.com viewer');
  assert.equal(sessionName('--- THE MESSAGE THIS REPLIES TO: Blatbot, Sun 21:00 --- Next one is tomorrow'), 'Next one is tomorrow');
});

test('a bare short lead line takes the first sentence of what follows', () => {
  const msg = 'You\nI would read your Telegram chats and send from your Telegram account. I would look up Acme Command and a person in its directory, read your Acme email, calendar and Drive, send Acme email and edit Acme Drive, and look back over everything that happened this week in every chat.';
  const { head, rest } = foldLead(msg);
  assert.ok(head.startsWith('You\nI would read'), head);
  assert.ok(/[.!?]$/.test(head), head);
  assert.ok(rest.length > 0);
});

import { splitRouting } from '../static/clean.js';
test('a group message loses its routing header and the reply policy meant for the run', () => {
  const raw = "[inkbox:group_whatsapp conversation_id=abc from=+15550001111 group='Club' participants=+1,+2 reply_mode=conversation_id | contact_id=x contact_phones=['+15550001111']]\nGroup WhatsApp response policy: you receive every message in this group so you can track context.\nReply only when the latest message clearly addresses this Inkbox agent.\nTreat ordinary group chatter as context only.\nIf no visible reply is warranted, return exactly [SILENT].\n@blatbot create a login for Dana";
  const out = splitRouting(raw);
  assert.equal(out.body, '@blatbot create a login for Dana');
  assert.ok(out.header.includes("from=+15550001111"));
});

import { splitQuote, stripMedia } from '../static/clean.js';
test('a reply shows its own words with a one-line quote of what it answers; photos are marks', () => {
  const raw = '--- THE MESSAGE THIS REPLIES TO: Blatbot (@sample_bot, a bot), Thu 07:02 ---\nFull MCP accessibility for the project\n\nWhat is the deployed URL?\n--- END OF THE REPLIED-TO MESSAGE; the request below is about it ---\nmcp.example.com';
  assert.deepEqual(splitQuote(raw), { quote: 'Full MCP accessibility for the project', body: 'mcp.example.com' });
  const m = stripMedia('look [photo, image file: /srv/x/y.jpg\nautomatic description (a small local model):\n(unavailable)\n] here');
  assert.equal(m.photos, 1);
  assert.ok(!m.text.includes('/srv/'), m.text);
});

test('a photo handle is kept, a stored file name and type never show', () => {
  const m = stripMedia('where is this? [photo ph-0123456789ab] and [attachment]\n- /x/whatsapp- -0.jpg (image/jpeg)\nthanks');
  assert.deepEqual(m.refs, ['ph-0123456789ab']);
  assert.equal(m.photos, 3);
  assert.ok(!/jpg|image\/jpeg|whatsapp/.test(m.text), m.text);
  assert.equal(m.text.includes('where is this?'), true);
});

test('code in a fence keeps its indentation while the prose around it is tidied', () => {
  const out = stripIds('Here   it is:\n```python\ndef add(a, b):\n    return a + b\n```\nand  done');
  assert.ok(out.includes('    return a + b'), out);
  assert.ok(out.startsWith('Here it is:'), out);
});

test('a fold never ends on a line that only opens what follows', () => {
  const text = ['The greenhouse is nearly ready.', '', 'The paths are laid and the beds are filled, and the watering runs on its own from six in the morning.', '- Done so far:', ...Array.from({ length: 8 }, (_, i) => `- bed number ${i + 1} is planted and labelled`)].join('\n');
  const { head, rest } = foldLead(text);
  assert.doesNotMatch(head, /:\s*$/);
  assert.match(rest, /^- Done so far:/);
});
