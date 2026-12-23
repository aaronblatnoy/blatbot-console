// The names in the strip fit inside it (the owner, 2026-12-21: "make sure the words fit within the sidebar").
// The drawn text is held by the calm check's K12 (e2e/check_calm.py, at least 8 pixels from each edge); this holds
// the two numbers it rests on: the strip is 96 wide and its names are 11px ("Conversations" is about 74 wide then,
// leaving about 11 on each side).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../static/${name}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const frame = read('frame.css'); const tokens = read('tokens.css');

test('the strip is at least 96 wide', () => {
  const m = tokens.match(/--f-strip\s*:\s*(\d+)px/);
  assert.ok(m && Number(m[1]) >= 96, `--f-strip is ${m && m[1]}`);
});

test("the strip's names are no larger than 11px", () => {
  const rule = [...frame.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(m => /\.side-nav a\s*$/.test(m[1].trim()));
  assert.ok(rule, 'no rule for .side-nav a');
  const token = rule[2].match(/font(?:-size)?\s*:[^;]*var\(--(t\d+)\)/);
  const size = token && tokens.match(new RegExp(`--${token[1]}\\s*:\\s*([\\d.]+)px`));
  assert.ok(size && Number(size[1]) <= 11, `the names are ${size && size[1]}px`);
});
