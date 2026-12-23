// One set of values (static/tokens.css): every colour, font size, corner radius, shadow and length of time the console
// draws is written there and used by name everywhere else. This reads every stylesheet and every style written in the
// page or a module, and fails on one written by hand, naming the file and line. static/vendor/ is left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../static/', import.meta.url);
const bare = css => css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
const SHEETS = readdirSync(DIR).filter(f => f.endsWith('.css') && f !== 'tokens.css').sort();
const tokens = bare(readFileSync(new URL('tokens.css', DIR), 'utf8'));

// Every declaration of a sheet with its line.
function declarations(name) {
  const text = bare(readFileSync(new URL(name, DIR), 'utf8'));
  const out = [];
  for (const m of text.matchAll(/(?<=[{;]\s*)(-{0,2}[a-z][\w-]*)\s*:\s*([^;{}]+)(?=[;}])/g)) {
    out.push({ prop: m[1], value: m[2].trim(), at: `static/${name}:${text.slice(0, m.index).split('\n').length}` });
  }
  return out;
}
const all = SHEETS.flatMap(declarations);
const fails = (bad, what) => assert.deepEqual(bad.map(d => `${d.at} ${d.prop}: ${d.value.slice(0, 90)}`), [], `${what} written outside static/tokens.css`);

test('the reader sees the declarations', () => { assert.ok(all.length > 1000, String(all.length)); });

// A mask is a shape, not a colour: black there means "show".
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(|(?:^|[\s,(])(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|navy|teal)(?=$|[\s,)])/i;
test('no colour is written by hand', () => {
  fails(all.filter(d => !/mask/.test(d.prop) && COLOUR.test(d.value.replace(/url\([^)]*\)/g, ''))), 'a colour');
});

test('no font size is written by hand', () => {
  fails(all.filter(d => (d.prop === 'font-size' && !/^(var\(--t\d+\)|0|inherit)( !important)?$/.test(d.value))
    || (d.prop === 'font' && !/^inherit/.test(d.value) && !/var\(--t\d+\)/.test(d.value))), 'a font size');
});

test('no corner radius is written by hand', () => {
  fails(all.filter(d => /^border(-\w+-\w+)?-radius$/.test(d.prop) && d.value.replace(/ !important$/, '').split(/[\s/]+/).some(v => !/^(0|inherit|var\(--r-\w+\))$/.test(v))), 'a corner radius');
});

test('no typeface is named by hand', () => {
  fails(all.filter(d => d.prop === 'font-family' && !/^(var\(--f-(sans|name|mono)\)|inherit)( !important)?$/.test(d.value)), 'a typeface');
});

test('the type is six sizes, the corners four, the lifts two', () => {
  const root = tokens.slice(tokens.indexOf(':root'), tokens.indexOf('\n}', tokens.indexOf(':root')));
  assert.deepEqual([...root.matchAll(/--t(\d+):\s*(\d+)px/g)].map(m => Number(m[2])), [11, 12, 13, 15, 18, 22]);
  assert.deepEqual([...root.matchAll(/--r-\w+:\s*(\d+)px/g)].map(m => Number(m[1])), [6, 10, 14, 999]);
  assert.equal((root.match(/--f-shadow-\d:/g) || []).length, 2);
});

test('every name used is one the token file or the same sheet family defines', () => {
  const known = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g), ...all.filter(d => d.prop.startsWith('--')).map(d => [0, d.prop])].map(m => m[1]));
  const js = readdirSync(DIR).filter(f => f.endsWith('.js')).map(f => readFileSync(new URL(f, DIR), 'utf8')).join('\n');
  const bad = all.flatMap(d => [...d.value.matchAll(/var\((--[\w-]+)(\s*,)?/g)].filter(m => !m[2] && !known.has(m[1]) && !js.includes(m[1])).map(m => ({ ...d, value: m[1] })));
  fails(bad, 'a name');
});

test('no style in the page or a module writes a colour, a size or a corner by hand', () => {
  const bad = [];
  for (const [name, text] of [['index.html', readFileSync(new URL('../index.html', import.meta.url), 'utf8')],
    ...readdirSync(DIR).filter(f => f.endsWith('.js')).map(f => [`static/${f}`, readFileSync(new URL(f, DIR), 'utf8')])]) {
    for (const m of text.matchAll(/style="([^"]*)"/g)) {
      if (/font-size\s*:\s*[\d.]|border-radius\s*:\s*[\d.]/.test(m[1]) || COLOUR.test(m[1].replace(/\$\{[^}]*\}/g, ''))) bad.push(`${name}:${text.slice(0, m.index).split('\n').length} ${m[0].slice(0, 90)}`);
    }
  }
  assert.deepEqual(bad, []);
});
