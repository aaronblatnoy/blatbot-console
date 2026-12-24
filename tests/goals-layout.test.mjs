// Goals (the owner, 2026-12-21): "i hate the horizatonal scolling in goals. find a way to hit it.", "i don't like how
// these are cut off either", "there is too many icons per card. i don't know what literally any of them do. this is
// slop ui design." These hold the rules that answer him: nothing on Goals scrolls sideways; a goal is drawn as what is
// left of it wherever its columns fit, else as rows with lanes (tests/goals-network.test.mjs holds the drawing itself);
// a card's header and a step carry only what they are allowed to, and every control is named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const CSS = readFileSync(new URL('../static/goals.css', import.meta.url), 'utf8');
const JS = readFileSync(new URL('../static/goals.js', import.meta.url), 'utf8');
const rules = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2] }));

test('nothing on Goals can scroll sideways: no rule in goals.css lets anything scroll on x', () => {
  const found = [];
  for (const { selector, body } of rules(CSS)) {
    if (/overflow-x\s*:\s*(auto|scroll|overlay)/.test(body)) found.push(`${selector} { ${body.trim()} }`);
    const short = body.match(/(?:^|;)\s*overflow\s*:\s*([a-z]+)(?:\s+([a-z]+))?/);
    if (short && /auto|scroll|overlay/.test(short[1]) && !(short[2] && !/auto|scroll|overlay/.test(short[1]))) found.push(`${selector} { ${body.trim()} }`);
    if (/scroll-snap-type\s*:\s*x/.test(body)) found.push(`${selector} { ${body.trim()} }`);
  }
  assert.deepEqual(found, [], `these rules let something on Goals scroll sideways:\n${found.join('\n')}`);
});

test('the panning area, its edge buttons and fades, and the view switch are gone', () => {
  for (const gone of ['goal-net-scroll', 'gn-pan', 'data-pan', 'scrollLeft', 'scrollBy', 'goal-view-btn', 'data-card-view', 'blatbot.goals.view', 'mask-image']) {
    assert.ok(!JS.includes(gone) && !CSS.includes(gone), `still there: ${gone}`);
  }
});

test('a step in the drawing: its mark, its whole name, its one value and at most one named control', () => {
  const net = (JS.match(/function networkHTML\([\s\S]*?\n  \}/) || [''])[0];
  assert.ok(net, 'networkHTML found');
  const box = net.slice(net.indexOf('class="gn-in"'), net.indexOf("</div>\n        </div>"));
  for (const want of ['${m.box}', '${esc(m.words)}', '${esc(value)}', '${m.control}']) assert.ok(box.includes(want), `a box lacks ${want}`);
  assert.equal((box.match(/\$\{icon\(/g) || []).length, 0, 'a box has an icon beside its mark');
  // its name is whole: never clamped, never cut
  assert.ok(!/line-clamp/.test(CSS), 'a name is clamped');
});

test('what waits on him is on the step it is about: one named action there, the question with its answers in the panel', () => {
  const ctl = (JS.match(/function stepControl\([\s\S]*?\n  \}/) || [''])[0];
  assert.ok(ctl.includes("'Answer' : 'Review'"), 'a step waiting on him has no named action');
  const open = (JS.match(/function stepOpen\([\s\S]*?\n  \}/) || [''])[0];
  assert.ok(open.includes('askRows(goal, ask)') && open.indexOf('${his}') < open.indexOf('<b>Status</b>'), 'the question does not lead the opened step');
});

test('a card header holds only the mark, the name, a stamp when not simply active, the meter, Run and the chevron', () => {
  const header = (JS.match(/<header class="title-bar"><span class="tb-icon tone-running">[\s\S]*?<\/header>/) || [''])[0];
  assert.ok(header, 'card header found');
  for (const gone of ['finishMark', 'headMark', 'viewBtn', 'talkBtn', 'statusBtn', "icon('timers')", "icon('bubble')", "icon('graph')"]) {
    assert.ok(!header.includes(gone), `header still has ${gone}`);
  }
  for (const kept of ['${title}', '${mark}', '${meter(goal)}', '${work}', 'goal-more']) assert.ok(header.includes(kept), `header lacks ${kept}`);
  assert.ok(!/function finishMark|goal-talk-btn|goal-statuses|function runMark/.test(JS), 'a removed header mark is still drawn');
  // its status only when the goal is not simply under way, as a plain word coloured by tone: never a stamp or a pill
  assert.match(JS, /if \(goal\.status !== 'active'\) mark = /);
  assert.ok(!/prep-stamp/.test(JS) && !/prep-stamp|goal-stamp/.test(CSS), 'a stamp is still drawn on Goals');
  assert.match(JS, /const stamp = status => `<span class="st" data-tone=/);
  assert.match(CSS, /\.goal-st \{ flex: none; width: 84px;/);
});

test('a step row at rest: its mark, its name, its duration and slack, and one named control; nothing else', () => {
  const row = (JS.match(/function stepRow\([\s\S]*?\n  \}/) || [''])[0];
  assert.ok(row, 'stepRow found');
  for (const gone of ['goal-who', 'goal-skip', 'gn-shape', 'gn-link', "icon('edit')", 'data-link-from', 'runMark']) assert.ok(!row.includes(gone), `row still has ${gone}`);
  assert.ok(!/goal-who|whoOf\(|data-link-from|gn-link|draggable|pointerdown/.test(JS), 'who-does-it marks or dragging are still on Goals');
  // the one control is named in words
  const ctl = (JS.match(/function stepControl\([\s\S]*?\n  \}/) || [''])[0];
  for (const word of ['<span>Run</span>', '<span>Stop</span>', '<span>Retry</span>']) assert.ok(ctl.includes(word), `control lacks ${word}`);
  assert.ok(!ctl.includes('data-action="skip"') && !ctl.includes('>Skip<'), 'Skip is at rest');
});

test('an opened step, in the panel, holds its name, Duration, Waits on with Add, Skip and Remove, as named controls', () => {
  const open = (JS.match(/function stepOpen\([\s\S]*?\n  \}/) || [''])[0];
  for (const want of ['data-step-name', '<b>Duration</b>', '<b>Waits on</b>', '<span>Add</span>', '>Skip<', "'Remove'", 'data-unlink', 'Last run', '<b>Goal</b>', '<b>Status</b>', 'data-goal-close']) {
    assert.ok(open.includes(want), `opened step lacks ${want}`);
  }
  assert.match(JS, /function openStep\(key\) \{[\s\S]*?openPanel\(id, sid\)/);
  assert.match(CSS, /\.gs-fold \{[^}]*grid-template-rows: 0fr[^}]*transition/);
  assert.match(CSS, /\.gs-fold\.is-open \{ grid-template-rows: 1fr; \}/);
});

test('the last row is a named Add step; the conversation moved into the opened goal as Messages', () => {
  assert.match(JS, /<span>Add step<\/span>/);
  assert.ok(!/class="goal-box is-plus"/.test(JS), 'the bare plus is still there');
  const panel = (JS.match(/function panelHTML\([\s\S]*?\n  \}/) || [''])[0];
  assert.ok(panel.indexOf('talkBlock(goal)') > 0 && panel.indexOf('talkBlock(goal)') < panel.indexOf('prep-quote'), 'Messages sits above what the panel showed');
  assert.match(JS, /<h3>Messages<\/h3>/);
  assert.match(JS, /class="goal-send">Send<\/button>/);
  assert.ok(!/#\$\{l\.request_id\}/.test(panel), 'the panel still shows a raw request id');
});

test('the opened goal shows a label and value only when there is a value, and never repeats the steps', () => {
  const panel = (JS.match(/function panelHTML\([\s\S]*?\n  \}/) || [''])[0];
  assert.ok(panel, 'panelHTML found');
  assert.ok(!/<h3>Checklist<\/h3>|data-goal-item/.test(panel), 'the steps are repeated in the panel');
  assert.ok(!/'–'|>–</.test(panel.replace(/m\.target == null \? '–'/, '')), 'a dash stands in for a value in the panel');
  for (const name of ['Metric', 'Now', 'Target', 'Due', 'How often', 'Check', 'Next check']) {
    assert.match(panel, new RegExp(`\\? kv\\('${name}'`), `${name} is drawn without a value`);
  }
  assert.match(panel, /kv\('Status', statusControl\)/);
});
