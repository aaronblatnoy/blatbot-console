// An ask's words on the console are the card's own (approvalcard.js blocksOf): laid out as what they are, a letter or a
// call or a paragraph, in the card's order, with none left out. Made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocksOf, factsOf, ledTo, initApprovalCards } from '../static/approvalcard.js';
import { openHTML } from '../static/todo.js';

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

// ---- An approval in a suggested task's layout (the owner, 2026-12-24) -----------------------------------------------
const APPROVAL_CARD = { headline: 'Approval needed: Merge pull request 41 into example/trail-map', kind: 'code',
  trigger_line: '↩ Dana Reyes · Lakeside crew · 5:21 PM', trigger: { who: 'Dana Reyes', words: 'Can you fix the legend?', context: '' },
  words: ['Original message\nFrom: Dana Reyes\nIn: Lakeside crew\nDate: 5:21 PM', 'Message: Can you fix the legend?',
    'I would merge\nRepository: example/trail-map\nPull request: Number 41', 'Summary: Fixes the legend colors.\nMerging it: puts this on the main branch.'],
  words_opened: [], conversation: [], answers: [],
  buttons: [{ label: 'Merge', does: 'yes' }, { label: 'Edit', does: 'edit' }, { label: 'Skip', does: 'skip' }] };

test('a name alone over a set of fields names it, and a long field keeps its paragraphs', () => {
  assert.deepEqual(blocksOf(['I would run', 'What: Click Log in\nDetail: On the sign-in page.']), [
    { type: 'panel', title: 'I would run', fields: [['What', 'Click Log in'], ['Detail', 'On the sign-in page.']], body: [] }]);
  const [brief] = blocksOf(['I would start\nRepository: example/trail-map', 'Brief:\nFix the legend.', 'Then run the tests.\nReport back.']);
  assert.deepEqual(brief.fields, [['Repository', 'example/trail-map'], ['Brief', 'Fix the legend.\n\nThen run the tests.\nReport back.']]);
});

test('a message whole on its name\'s own line ends there: a file after it is a field', () => {
  const [work] = blocksOf(['I would send\nTo: Sam', 'Message: The times are attached.', 'File: times.pdf']);
  assert.deepEqual([work.body, work.fields], [['The times are attached.'], [['To', 'Sam'], ['File', 'times.pdf']]]);
});

test('the file that goes with a long letter is a field; the same words inside the letter stay in it', () => {
  const [work] = blocksOf(['I would reply\nTo: Sam', 'Message:\nHi Sam,', 'File: is the word I use.', 'Alex', 'File: times.pdf']);
  assert.deepEqual([work.body, work.fields], [['Hi Sam,', 'File: is the word I use.', 'Alex'], [['To', 'Sam'], ['File', 'times.pdf']]]);
});

test('what merging does is its own field after a long summary', () => {
  const [work] = blocksOf(['I would merge\nPull request: Number 41', 'Summary:\nSwaps the colors.\nMerging it: puts this on the main branch.']);
  assert.deepEqual(work.fields, [['Pull request', 'Number 41'], ['Summary', 'Swaps the colors.'], ['Merging it', 'puts this on the main branch.']]);
});

test('what set it off is read from the card\'s own source line', () => {
  assert.deepEqual(factsOf(APPROVAL_CARD.trigger_line), [['Who', 'Dana Reyes'], ['From', 'Lakeside crew'], ['When', '5:21 PM']]);
  assert.deepEqual(factsOf('↩ Goal · Spring season · Fri 12/12 5:40 PM'), [['From', 'Goal: Spring season'], ['When', 'Fri 12/12 5:40 PM']]);
  assert.deepEqual(factsOf(''), []);
  assert.equal(ledTo(APPROVAL_CARD), 'Can you fix the legend?');
  assert.equal(ledTo({ trigger: { words: 'x'.repeat(200) } }), '');
});

test('an approval opens with a suggestion\'s own structure and classes, and has Edit on its bar', () => {
  globalThis.document ??= { addEventListener() {} };
  const cards = initApprovalCards({ escapeHTML: v => String(v).replace(/</g, '&lt;'), icon: n => `<svg data-i="${n}"></svg>`, avatar: () => '', apiBase: () => '', scopeChips: () => '' });
  const html = cards.html({ id: 7, created_at: '', scopes: [], card: APPROVAL_CARD });
  const suggested = openHTML({ id: 7, text: 'Fix the legend. I would check it.', why: 'Dana asked.', status: 'pending', created_at: Date.now() / 1000, kind: 'work', task: 'Fix it' }, {});
  const order = h => ['decide-scroll', 'decide-name', 'acard-trigger', 'ask-facts', 'decide-bar', 'acard-actions'].map(c => h.indexOf(`class="${c}`));
  for (const at of [order(html), order(suggested)]) assert.ok(at.every((n, i) => n >= 0 && (!i || n > at[i - 1])), at.join());
  assert.match(html, /<h2 class="decide-name"[^>]*>Merge pull request 41 into example\/trail-map<\/h2>/);
  assert.match(html, /<details class="letter"><summary class="letter-name">Original message/);
  assert.match(html, /<div class="letter-name">I would merge<\/div>/);
  assert.deepEqual([...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m => m[1]), ['Change', 'Merge', 'Edit', 'Skip']);
  assert.match(html, /data-show-edit/);
});

// ---- An original from a chat: a heading, then one line per message "who, time: words" (2026-12-24) -----------------
const CHAT_ORIGINAL = 'Original message\nDana Reyes, Tue 12/15 4:26 PM: please remind Sam to share the field notes\nDana Reyes, 4:27 PM: Thank you';
const CHAT_DRAFT = ['I would send\nTo: Dana Reyes\nOn: Telegram', 'Message: Shared it just now'];

test('a chat original is a panel with one row per message', () => {
  const [original, draft, ...rest] = blocksOf([CHAT_ORIGINAL, ...CHAT_DRAFT]);
  assert.deepEqual(original, { type: 'panel', title: 'Original message', fields: [], body: [], talk: [
    { who: 'Dana Reyes', when: 'Tue 12/15 4:26 PM', words: 'please remind Sam to share the field notes' },
    { who: 'Dana Reyes', when: '4:27 PM', words: 'Thank you' }] });
  assert.deepEqual(draft, { type: 'panel', title: 'I would send', fields: [['To', 'Dana Reyes'], ['On', 'Telegram']], body: ['Shared it just now'] });
  assert.deepEqual(rest, []);
});

test('a text original, an untimed line and a name with a comma', () => {
  assert.deepEqual(blocksOf(['Original text\nDana Reyes: on my way'])[0].talk, [{ who: 'Dana Reyes', when: '', words: 'on my way' }]);
  assert.equal(blocksOf(['Original message\nSam Lee, Jr., 4:27 PM: yes: today'])[0].talk[0].who, 'Sam Lee, Jr.');
});

test('a long chat message keeps its lines and paragraphs, until the next named set', () => {
  const [original, next, notes] = blocksOf(['Original message\nDana Reyes, 4:26 PM: two things\nNote: bring the map', 'Water: two litres\nBoots: yes',
    'Sam, 4:30 PM: ok', 'I would send', 'Note: Not confirmed yet.']);
  assert.deepEqual(original.talk.map(m => m.words), ['two things\nNote: bring the map\n\nWater: two litres\nBoots: yes', 'ok']);
  assert.equal(next.title, 'I would send');
  assert.equal(notes.type, 'notes');
});

test('the email original and draft parse as before', () => {
  assert.deepEqual(blocksOf(['Original email\nFrom: Dana Reyes <dana@example.org>\nTo: sam@example.org\nDate: Tue, Dec 15, 4:26 PM\nSubject: Field notes',
    'Message: Can you share the field notes?', 'I would reply\nTo: dana@example.org\nSubject: Re: Field notes', 'Message:\nShared it just now.']), [
    { type: 'panel', title: 'Original email', fields: [['From', 'Dana Reyes <dana@example.org>'], ['To', 'sam@example.org'], ['Date', 'Tue, Dec 15, 4:26 PM'], ['Subject', 'Field notes']], body: ['Can you share the field notes?'] },
    { type: 'panel', title: 'I would reply', fields: [['To', 'dana@example.org'], ['Subject', 'Re: Field notes']], body: ['Shared it just now.'] }]);
});

test('a chat card draws the original shut with its rows, and the draft as one panel, on every path', () => {
  globalThis.document ??= { addEventListener() {} };
  const cards = initApprovalCards({ escapeHTML: v => String(v).replace(/</g, '&lt;'), icon: () => '', avatar: () => '', apiBase: () => '', scopeChips: () => '' });
  for (const headline of ['Approval needed: Send a Telegram message to Dana Reyes', 'Send a Telegram message to Dana Reyes']) {
    const html = cards.html({ id: 9, created_at: '', scopes: [], card: { headline, kind: 'message', words: [CHAT_ORIGINAL, ...CHAT_DRAFT], words_opened: [], conversation: [], answers: [], buttons: [],
      trigger_line: '', message: { to: 'Dana Reyes', words: 'Shared it just now' } } });
    assert.match(html, /<details class="letter"><summary class="letter-name">Original message/);
    assert.equal([...html.matchAll(/<li><b class="talk-who">/g)].length, 2);
    assert.match(html, /<div class="letter-name">I would send<\/div>\s*<dl class="letter-to"><dt>To<\/dt><dd>Dana Reyes<\/dd><dt>On<\/dt><dd>Telegram<\/dd><\/dl>\s*<div class="letter-words"><p>Shared it just now<\/p>/);
    assert.doesNotMatch(html, /acard-part/);
  }
});
