// More / Hide is one smooth motion (the owner, 2026-12-21: "more/hide should be a nice animation"). The fold's height
// eases the whole way from what it is to what it will be, the words fade over the same time, the button's word changes
// without the row moving, and reduced motion turns it all off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../static/decide.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const js = readFileSync(new URL('../static/approvalcard.js', import.meta.url), 'utf8');
const rule = sel => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(',').map(s => s.trim()).includes(sel)).map(m => m[2]).join(';');

test('the fold eases its height, with the words fading over the same time', () => {
  const fold = rule('.acard-fold');
  const inner = rule('.acard-fold-inner');
  const dur = s => (s.match(/transition\s*:\s*(\w[\w-]*)\s+([\d.]+m?s|var\(--m-\w+\))\s+([^;]+)/) || []).slice(1);
  const [fp, fd, fe] = dur(fold); const [ip, id, ie] = dur(inner);
  assert.equal(fp, 'height'); assert.equal(ip, 'opacity');
  assert.equal(fd, id, 'the height and the fade take different times');
  assert.equal(fe.trim(), ie.trim(), 'the height and the fade ease differently');
  assert.doesNotMatch(fold, /grid-template-rows/, 'the fold still animates grid rows (it lurched in Safari)');
  assert.doesNotMatch(css, /\.acard-fold\[data-open="true"\][^{]*\.acard-fold-inner\s*\{[^}]*animation/, 'a second animation still runs on the opened words');
});

test('toggleFold runs the height from where it is to where it goes, and settles at its own height', () => {
  const fn = js.slice(js.indexOf('function toggleFold'), js.indexOf('// A proof waiting on him'));
  assert.match(fn, /getBoundingClientRect\(\)\.height/);
  assert.match(fn, /style\.height = `\$\{from\}px`/);
  assert.match(fn, /style\.height = `\$\{to\}px`/);
  assert.match(fn, /transitionend/);
  assert.match(fn, /prefers-reduced-motion: reduce/);
});

test('More and Hide take the same room, so the row does not shift', () => {
  assert.match(css, /\.acard-more::before\s*\{\s*content:\s*"More"/);
  assert.match(css, /\.acard-more::after\s*\{\s*content:\s*"Hide"/);
  assert.equal((js.match(/data-card-more[^>]*><span>More<\/span><\/button>/g) || []).length, 1, 'every item draws More through one function, in its own span');
});

test('reduced motion turns the fold and its fade off', () => {
  const reduce = css.slice(css.indexOf('prefers-reduced-motion'));
  assert.match(reduce, /\.acard-fold, \.acard-fold-inner[^{]*\{\s*transition:\s*none/);
});
