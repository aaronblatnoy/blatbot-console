// A proof waiting on the owner is drawn as a card on the Approvals page (approvalcard.js proofHtml). The owner,
// 2026-12-20: "i should be able to approve from blatbot console", "or disapprove or comment or whatever". These hold
// what the card shows at rest: its headline, its pictures and its own buttons, and nothing else in words.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { addEventListener() {} };
const { initApprovalCards } = await import('../static/approvalcard.js');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cards = initApprovalCards({ escapeHTML: esc, icon: name => `<svg data-icon="${name}"></svg>`, avatar: () => '',
  apiBase: () => 'http://api.example.test/console/api', scopeChips: () => '' });

const PROOF = {
  key: 'a1b2c3d4', title: 'Checkout page, desktop and phone', about: 'The new checkout page on the demo shop.',
  on_approve: 'On Merge: merge the pull request', at: 1766000000,
  pictures: [{ n: 0, kind: 'photo', caption: 'Desktop' }, { n: 1, kind: 'clip', caption: 'Phone' }],
  buttons: ['Merge', "Don't merge", 'Comment'], labels: { approve: 'Merge', disapprove: "Don't merge", comment: 'Comment' },
};

const atRest = html => html.replace(/<div class="acard-fold"[\s\S]*?<\/div><\/div>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the card carries the proof\'s own button names, in order', () => {
  const html = cards.proofHtml(PROOF);
  const names = [...html.matchAll(/<button class="button[^"]*"[^>]*data-proof-(?:verdict|words)="[^"]+"[^>]*>([^<]*)<\/button>/g)].map(m => m[1]);
  assert.deepEqual(names, ['Merge', 'Don&#39;t merge', 'Comment']);
});

test('at rest the card shows only its headline, its facts and its buttons: what it shows and what Approve does are behind More', () => {
  const words = atRest(cards.proofHtml(PROOF));
  assert.equal(words, "Checkout page, desktop and phone Proof Comment Merge Don&#39;t merge Comment More");
  assert.match(cards.proofHtml(PROOF), /class="acard-fold"[^>]*data-open="false"[\s\S]*The new checkout page/);
});

test('the box for his words is closed at rest and opens in place, never over the page', () => {
  const html = cards.proofHtml(PROOF);
  assert.match(html, /<div class="decision-note acard-edit proof-words" hidden>/);
  assert.doesNotMatch(html, /placeholder=/);
});

test('the first picture is drawn large, and every picture is on the strip under it, a clip as a video', () => {
  const html = cards.proofHtml(PROOF);
  assert.match(html, /<div class="shot is-coming" data-shot="0"><a href="[^"]*key=a1b2c3d4&amp;n=0" target="_blank" rel="noopener"><img src="http:\/\/api\.example\.test\/console\/api\/proofs\/picture\?key=a1b2c3d4&amp;n=0"/);
  assert.match(html, /data-proof-shot="1"[^>]*>\s*<video src="http:\/\/api\.example\.test\/console\/api\/proofs\/picture\?key=a1b2c3d4&amp;n=1#t=0\.1"/);
  assert.equal((html.match(/class="shot-thumb"/g) || []).length, 2);
  const one = cards.proofHtml({ ...PROOF, pictures: [{ n: 0, kind: 'clip', caption: '' }] });
  assert.doesNotMatch(one, /shot-strip/, 'one picture needs no strip');
  assert.match(one, /<video src="[^"]*n=0#t=0\.001" controls/);
});

test('one filled button; the rest are quiet words', () => {
  const html = cards.proofHtml(PROOF).replace(/<div class="decision-note[\s\S]*?<\/div>/, '');
  assert.equal((html.match(/button-primary/g) || []).length, 1);
});


test('the proof\'s key is never shown as words', () => {
  assert.ok(!atRest(cards.proofHtml(PROOF)).includes(PROOF.key));
  assert.doesNotMatch(cards.proofHtml(PROOF), />[^<]*a1b2c3d4[^<]*</);
});
